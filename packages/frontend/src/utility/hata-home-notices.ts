/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes 新ホームの「Notifications」カード。3アプリ（Hatask / Hatady / HataFeed）の通知だけを
// 数件、1行の要約にして見せる。開くと既存の HataGoes 通知ページか、通知の行き先へ移動する。

import type * as Misskey from 'cherrypick-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { notificationBrand } from '@/utility/notification-brand.js';
import { hataFeedNotificationDisplayBody } from '@/utility/hatafeed-bell-group.js';
import { i18n } from '@/i18n.js';
const homeNoticeCopy = i18n.ts._hata._hatask._homeNotices;
const homeNoticeCopyX = i18n.tsx._hata._hatask._homeNotices;

export type HataHomeNotice = {
	id: string;
	brand: 'hatask' | 'hatady' | 'hataFeed';
	/** 太字で出す名前（人の名前か、アプリ・見出し） */
	name: string;
	/** 名前のあとに続く短い動作（「がリアクション」など）。無いときは空 */
	what: string;
	/** 2行目の抜粋 */
	snippet: string;
	createdAt: string;
	avatarUrl: string | null;
	initial: string;
	/** アプリ内の行き先。無いときは通知ページを開く */
	path: string | null;
};

const BRAND_LABEL = { hatask: 'Hatask', hatady: 'Hatady', hataFeed: 'HataFeed' } as const;

const HATADY_WHAT: Record<string, string> = {
	follow: homeNoticeCopy.followed,
	comment: homeNoticeCopy.commented,
	mediaComment: homeNoticeCopy.commented,
	mediaReply: homeNoticeCopy.replied,
	reaction: homeNoticeCopy.reacted,
	mediaReaction: homeNoticeCopy.reacted,
};

// サーバーは Hatask のお花の通知を日本語の見出し・本文で送る。通知ページ（MkNotification）と同じく、種類から表示する言語の文を出す。
const FLOWER_BODY_KEYS = {
	hataskFlowerReady: 'flowerReady',
	hataskFlowerBloomed: 'flowerBloomed',
	hataskZukanUpdated: 'zukanUpdated',
	hataskFestivalBloomed: 'festivalBloomed',
} as const;

function flowerNoticeCopy(type: string): { name: string; snippet: string } | null {
	if (!Object.hasOwn(FLOWER_BODY_KEYS, type)) return null;
	const flowerType = type as keyof typeof FLOWER_BODY_KEYS;
	return {
		name: i18n.ts._notification._types[flowerType],
		snippet: i18n.ts._hata._customNotifications[FLOWER_BODY_KEYS[flowerType]],
	};
}

function appPath(value: unknown): string | null {
	return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : null;
}

function imageUrl(value: unknown): string | null {
	return typeof value === 'string' && (/^https:\/\//i.test(value) || appPath(value) != null) ? value : null;
}

function firstChar(text: string): string {
	return Array.from(text.trim())[0] ?? '・';
}

/** 1件の通知を、カードの1行に要約する。3アプリ以外の通知は null。 */
export function hataHomeNotice(notification: Misskey.entities.Notification): HataHomeNotice | null {
	const brand = notificationBrand(notification);
	if (brand === 'standard') return null;
	const n = notification as Misskey.entities.Notification & { user?: Misskey.entities.UserLite; header?: string | null; body?: string; icon?: string | null; link?: string | null; subtype?: string; title?: string };
	const base = { id: n.id, brand, createdAt: n.createdAt };
	if (n.type === 'hatady') {
		const user = n.user ?? null;
		const userName = user ? (user.name?.trim() ? user.name : user.username) : '';
		const what = HATADY_WHAT[n.subtype] as string | undefined;
		const title = n.title?.trim();
		const name = user && what ? userName : BRAND_LABEL.hatady;
		const fallback = n.subtype === 'milestone' ? homeNoticeCopy.streakUpdated : n.subtype === 'goalDone' ? homeNoticeCopy.goalDone : homeNoticeCopy.newNotice;
		return {
			...base,
			name,
			what: user && what ? what : '',
			snippet: title ? title : user && what ? '' : fallback,
			avatarUrl: user && what ? user.avatarUrl : null,
			initial: firstChar(name),
			path: `/hatady?notificationId=${encodeURIComponent(n.id)}`,
		};
	}
	const flower = flowerNoticeCopy(n.type);
	const header = (n.header ?? '').trim();
	const name = flower?.name ?? (header || BRAND_LABEL[brand]);
	const body = (n.body ?? '').trim();
	const isHataFeed = n.type === 'hataFeed' || (n.type === 'app' && header === 'HataFeed');
	return {
		...base,
		name,
		what: '',
		snippet: flower?.snippet ?? (isHataFeed && body ? hataFeedNotificationDisplayBody(body) : body),
		avatarUrl: imageUrl(n.icon),
		initial: firstChar(name),
		path: appPath(n.link),
	};
}

/** 「今」「3分」「1時間」「2日」。未来や壊れた日時は「今」。 */
export function hataNoticeAge(createdAt: string, now = new Date()): string {
	const at = Date.parse(createdAt);
	if (!Number.isFinite(at)) return '';
	const minutes = Math.floor((now.getTime() - at) / 60_000);
	if (minutes < 1) return homeNoticeCopy.now;
	if (minutes < 60) return homeNoticeCopyX.minutes({ minutes });
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return homeNoticeCopyX.hours({ hours });
	return homeNoticeCopyX.days({ p: Math.floor(hours / 24) });
}

export async function loadHataHomeNotices(limit = 3): Promise<HataHomeNotice[]> {
	const rows = await misskeyApi('i/notifications', {
		limit: Math.min(20, limit * 3),
		markAsRead: false,
		includeBrands: ['hatask', 'hatady', 'hataFeed'],
		includeHataskApp: true,
	});
	return rows.map(hataHomeNotice).filter((row): row is HataHomeNotice => row != null).slice(0, limit);
}

export async function loadHataHomeUnread(): Promise<number> {
	const result = await misskeyApi('hata/hatagoes/notifications/unread-count', {});
	return result.count;
}
