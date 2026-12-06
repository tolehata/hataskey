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
import { acquireNotificationToastSuppression } from '@/utility/notification-toast-suppression.js';
import { refreshNotificationUnreadState } from '@/utility/notification-unread-sync.js';

/** 一覧で取る件数 */
const LIST_LIMIT = 30;

/** 通知を押したときのつながる先 */
export type VNotifyTarget =
	| { kind: 'note'; noteId: string }
	| { kind: 'user'; userId: string }
	| { kind: 'hatask'; pageKind: string }
	| { kind: 'route'; path: string };

/** 通知の分け方（categoryOf の返り値） */
export type VNotifyCategory = 'direct' | 'mention' | 'standard' | 'hatady' | 'hatask' | 'hataFeed';

export type VNotifyFeed = {
	/** 届いた通知（main チャンネルの notification をそのまま） */
	incoming: VEmitter<{ notification: { notification: Misskey.entities.Notification } }>;
	/** 未読の数 */
	unread: Readonly<ComputedRef<number>>;
	/** タブ（all・mention・direct・standard・hatady・hatask・hataFeed）の通知。知らないタブは all */
	list(tab: string): Promise<Misskey.entities.Notification[]>;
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
			case 'login': return { kind: 'route', path: '/settings/security' };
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
