/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes 新ホームの「Notifications」カード。3アプリ（Hatask / Hatady / HataFeed）の通知だけを
// 数件、1行の要約にして見せる。開くと既存の HataGoes 通知ページか、通知の行き先へ移動する。

import type * as Misskey from 'cherrypick-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { notificationBrand } from '@/utility/notification-brand.js';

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
	follow: 'がフォロー',
	comment: 'がコメント',
	mediaComment: 'がコメント',
	mediaReply: 'が返信',
	reaction: 'がリアクション',
	mediaReaction: 'がリアクション',
};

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
		const fallback = n.subtype === 'milestone' ? '連続記録が更新されました。' : n.subtype === 'goalDone' ? '目標を達成しました。' : '新しいお知らせがあります。';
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
	const header = (n.header ?? '').trim();
	const name = header || BRAND_LABEL[brand];
	return {
		...base,
		name,
		what: '',
		snippet: (n.body ?? '').trim(),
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
	if (minutes < 1) return '今';
	if (minutes < 60) return `${minutes}分`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}時間`;
	return `${Math.floor(hours / 24)}日`;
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
