/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本物の通知を景色へつなぐ（設計 7.15）。通知の島・一覧の板（Task 20）が使う。
//
// - 作ると標準の通知トーストを止める札を取り（UI V の間は島が出すので二重にしない）、dispose で返す。
// - 届いた通知は main チャンネルの notification をそのまま incoming で流す。
// - list(tab) は本物の通知の画面（pages/notifications.vue）と同じ API・同じ絞り込みで取る。
//   hataNotificationView は読むだけで、書かない。メンション・ダイレクトは notes/mentions のノートを通知の形に包む。
// - readState は一覧の未読の点の元（サーバーの本当の既読）。1 件ごとの既読を返す口は Hatask・Hatady・HataFeed の分
//   （hata/hatagoes/notifications/list の isRead）しかないので、標準は未読の数（全体 − 3 つの節の未読）だけを返す。
//   unreadIds がそれを一覧の行に当てる（3 つの節は isRead のとおり、標準は新しい順に数だけ）。
// - categoryOf はモックの logic/notify-filter.js の categoryOf を、本物の通知に当てたもの。
// - target は通知を押したときのつながる先。画面の文字は持たず、道筋だけを返す。

import { computed } from 'vue';
import { hatadyNotificationSubtypes, notificationTypes } from 'cherrypick-js';
import { notePage } from '@@/js/note.js';
import { createEmitter } from '../world-events.js';
import type * as Misskey from 'cherrypick-js';
import type { ComputedRef } from 'vue';
import type { VEmitter } from '../world-types.js';
import { $i } from '@/i.js';
import { useStream } from '@/stream.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { hataNotificationView } from '@/utility/hatasaba-device-prefs.js';
import { matchesNotificationView, notificationBrand } from '@/utility/notification-brand.js';
import { STANDARD_NOTIFICATION_TYPES } from '@/utility/notification-filter.js';
import { acquireNotificationToastSuppression } from '@/utility/notification-toast-suppression.js';
import { refreshNotificationUnreadState } from '@/utility/notification-unread-sync.js';

/** 一覧で取る件数 */
const LIST_LIMIT = 30;
/** 既読を読む 3 つの節の通知の件数（API の上限。一覧の 30 件にある 3 つの節の通知は、この新しい順の中に入る） */
const READ_STATE_LIMIT = 100;

/** 通知を押したときのつながる先 */
export type VNotifyTarget =
	| { kind: 'note'; noteId: string }
	| { kind: 'user'; userId: string }
	| { kind: 'hatask'; pageKind: string }
	| { kind: 'route'; path: string };

/** その時点の、サーバーの本当の既読（一覧の未読の点の元） */
export type VNotifyReadState = {
	/** Hatask・Hatady・HataFeed の通知のうち、未読のものの id（hata/hatagoes/notifications/list の isRead） */
	appUnread: ReadonlySet<string>;
	/** 標準の通知の未読の数（全体の未読 − 3 つの節の未読）。標準は 1 件ごとの既読を返す口がない */
	standardUnread: number;
};

/** 通知の分け方（categoryOf の返り値） */
export type VNotifyCategory = 'direct' | 'mention' | 'standard' | 'hatady' | 'hatask' | 'hataFeed';

export type VNotifyFeed = {
	/** 届いた通知（main チャンネルの notification をそのまま） */
	incoming: VEmitter<{ notification: { notification: Misskey.entities.Notification } }>;
	/** 未読の数 */
	unread: Readonly<ComputedRef<number>>;
	/** タブ（all・mention・direct・standard・hatady・hatask・hataFeed）の通知。知らないタブは all */
	list(tab: string): Promise<Misskey.entities.Notification[]>;
	/** 今のサーバーの既読（既読にする前に読む。読んだあとに markAllRead すると、ぜんぶ既読で返る） */
	readState(): Promise<VNotifyReadState>;
	markAllRead(): Promise<void>;
	categoryOf(n: Misskey.entities.Notification): VNotifyCategory;
	target(n: Misskey.entities.Notification): VNotifyTarget;
	dispose(): void;
};

const BRAND_TABS = ['all', 'standard', 'hatady', 'hatask', 'hataFeed'] as const;
type BrandTab = typeof BRAND_TABS[number];

/** 本物の notifications.vue が MkStreamingNotificationsTimeline へ渡す絞り込みと同じ形 */
function currentView() {
	const v = hataNotificationView.value;
	const includeTypes = v.includeTypes;
	const hatadySubtypes = v.includeHatadySubtypes;
	return {
		includeBrands: v.includeBrands,
		includeHataskApp: v.includeHataskApp,
		excludeTypes: includeTypes == null ? null : notificationTypes.filter(t => t !== 'hatady' && !includeTypes.includes(t)),
		includeHatadySubtypes: hatadySubtypes == null ? null : hatadyNotificationSubtypes.filter(t => hatadySubtypes.includes(t)),
		excludeBots: v.excludeBots,
	};
}

/** 標準の行に、未読の数で点を付けてよいタブ（ほかは標準の行がないか、投稿を包んだもので id が通知と合わない） */
const STANDARD_COUNT_TABS = ['all', 'standard'];

/** 今の絞り込みが標準の通知を隠しているか（隠れた分もサーバーの未読の数に入るので、数で点を付けられない） */
function hidesStandard(): boolean {
	const v = hataNotificationView.value;
	const types = v.includeTypes;
	return (v.includeBrands != null && !v.includeBrands.includes('standard'))
		|| (types != null && STANDARD_NOTIFICATION_TYPES.some(t => !types.includes(t)))
		|| v.excludeBots;
}

/**
 * 一覧（新しい順）のうち、state の時点で未読だった通知の id（点を付ける行）。
 * Hatask・Hatady・HataFeed は isRead のとおり（どのタブでも。state にない行には付けない）。
 * 標準は既読の目印より新しいものが未読なので、未読の数だけ新しい順に付ける。ただし、すべて・標準のタブで、
 * 絞り込みが標準の通知を隠していないときだけ（ほかのときは、読んだ行に付けないよう標準には付けない）
 */
export function unreadIds(list: readonly Misskey.entities.Notification[], state: VNotifyReadState, tab: string): string[] {
	let left = STANDARD_COUNT_TABS.includes(tab) && !hidesStandard() ? state.standardUnread : 0;
	const ids: string[] = [];
	for (const n of list) {
		if (notificationBrand(n as Loose) !== 'standard') {
			if (state.appUnread.has(n.id)) ids.push(n.id);
		} else if (left > 0) {
			ids.push(n.id);
			left--;
		}
	}
	return ids;
}

type Loose = {
	type: string;
	header?: string | null;
	customHeader?: string | null;
	link?: string | null;
	customLink?: string | null;
	fileId?: string;
	note?: Misskey.entities.Note;
	user?: Misskey.entities.UserLite | null;
};

const FLOWER_TYPES = ['hataskFlowerReady', 'hataskFlowerBloomed', 'hataskZukanUpdated', 'hataskFestivalBloomed', 'hataskDecorationUnlocked'];

/** Hatask の通知が開くリングのページ（MkNotification.vue と同じ見分け方） */
function hataskPageKind(n: Loose): string {
	const link = n.customLink ?? n.link ?? null;
	const header = n.customHeader ?? n.header ?? null;
	if (FLOWER_TYPES.includes(n.type)) return 'flowers';
	if (link?.includes('notice=todo')) return 'todo';
	if (link?.includes('notice=calendar') || (link == null && header != null && /カレンダー|イベント|スケジュール|予定/.test(header))) return 'cal';
	if (link?.includes('notice=mood') || (link == null && header != null && /きもち|感情|気分|ムード|記録/.test(header))) return 'mood';
	return 'home';
}

export function useNotifyFeed(o: { stream?: Misskey.IStream; api?: typeof misskeyApi } = {}): VNotifyFeed {
	const stream = o.stream ?? useStream();
	const api = o.api ?? misskeyApi;

	const incoming = createEmitter<{ notification: { notification: Misskey.entities.Notification } }>();
	const releaseToasts = acquireNotificationToastSuppression();
	const conn = stream.useChannel('main');
	conn.on('notification', notification => {
		incoming.emit('notification', { notification });
	});

	let disposed = false;

	const unread = computed(() => $i?.unreadNotificationsCount ?? 0);

	function categoryOf(n: Misskey.entities.Notification): VNotifyCategory {
		const brand = notificationBrand(n as Loose);
		if (brand !== 'standard') return brand;
		if (n.type === 'reply' || n.type === 'mention' || n.type === 'quote') {
			return n.note.visibility === 'specified' ? 'direct' : 'mention';
		}
		return 'standard';
	}

	function wrapNote(note: Misskey.entities.Note): Misskey.entities.Notification {
		return {
			id: note.id,
			createdAt: note.createdAt,
			type: note.reply?.userId === $i?.id ? 'reply' : 'mention',
			user: note.user,
			userId: note.userId,
			note,
		} as unknown as Misskey.entities.Notification;
	}

	async function list(tab: string): Promise<Misskey.entities.Notification[]> {
		if (tab === 'mention') {
			const notes = await api('notes/mentions', { limit: LIST_LIMIT });
			return notes.map(wrapNote);
		}
		if (tab === 'direct') {
			const notes = await api('notes/mentions', { limit: LIST_LIMIT, visibility: 'specified' });
			return notes.map(wrapNote);
		}
		const brand: BrandTab = (BRAND_TABS as readonly string[]).includes(tab) ? tab as BrandTab : 'all';
		const view = currentView();
		const items = await api('i/notifications', {
			limit: LIST_LIMIT,
			markAsRead: false,
			brand,
			includeBrands: view.includeBrands ?? undefined,
			includeHataskApp: view.includeHataskApp,
			excludeTypes: (view.excludeTypes ?? undefined) as never,
			excludeBots: view.excludeBots || undefined,
			includeHatadySubtypes: (view.includeHatadySubtypes ?? undefined) as never,
			excludeHatadySubtypes: undefined,
		});
		return items.filter(n => matchesNotificationView(n, { brand, ...view }));
	}

	async function readState(): Promise<VNotifyReadState> {
		const [total, apps, items] = await Promise.all([
			api('notifications/unread-count', {}),
			api('hata/hatagoes/notifications/unread-count', {}),
			api('hata/hatagoes/notifications/list', { brand: 'all', limit: READ_STATE_LIMIT }),
		]);
		return {
			appUnread: new Set(items.filter(x => !x.isRead).map(x => x.notification.id)),
			standardUnread: Math.max(0, total.unreadNotificationsCount - apps.count),
		};
	}

	async function markAllRead(): Promise<void> {
		const ownerId = $i?.id;
		await api('notifications/mark-all-as-read', {});
		await refreshNotificationUnreadState(ownerId);
	}

	function target(n: Misskey.entities.Notification): VNotifyTarget {
		const l = n as unknown as Loose;
		switch (l.type) {
			case 'reaction':
			case 'reply':
			case 'quote':
			case 'mention':
			case 'renote':
				if (l.note) return { kind: 'note', noteId: l.note.id };
				break;
			case 'follow':
			case 'receiveFollowRequest':
			case 'followRequestAccepted':
				if (l.user) return { kind: 'user', userId: l.user.id };
				break;
		}
		if (notificationBrand(l) === 'hatask') return { kind: 'hatask', pageKind: hataskPageKind(l) };
		switch (l.type) {
			case 'achievementEarned': return { kind: 'route', path: '/my/achievements' };
			case 'exportCompleted': if (l.fileId) return { kind: 'route', path: `/my/drive/file/${l.fileId}` }; break;
			case 'login': return { kind: 'route', path: '/settings/account/security' };
			case 'createToken': return { kind: 'route', path: '/settings/apps' };
			case 'autoRenoteStopped': return { kind: 'route', path: '/my/auto-renote' };
		}
		const link = l.customLink ?? l.link;
		if (link) return { kind: 'route', path: link };
		// 投稿を持つほかの通知（投票の終わり・予約投稿など）も、投稿のページへ
		if (l.note) return { kind: 'route', path: notePage(l.note) };
		return { kind: 'route', path: '/my/notifications' };
	}

	return {
		incoming,
		unread,
		list,
		readState,
		markAllRead,
		categoryOf,
		target,
		dispose() {
			if (disposed) return;
			disposed = true;
			conn.dispose();
			releaseToasts();
		},
	};
}
