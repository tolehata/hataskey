/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes の新しい通知ページ（components/hatagoes/HataNotifications.vue）の読み込みと見せ方。
// 正本はキャンバス「通知（PC）」「通知（スマホ）」。3アプリ（Hatask / Hatady / HataFeed）の通知だけを扱い、
// 既読かどうかはサーバー（hata/hatagoes/notifications/list）が未読件数と同じ判定で返す。読み込んだだけでは既読にしない。

import type { HataFeature } from '@/utility/hata-feature-icon.js';
import type { HataHomeNotice } from '@/utility/hata-home-notices.js';
import { hataHomeNotice } from '@/utility/hata-home-notices.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

export type HataNoticeBrand = 'hatask' | 'hatady' | 'hataFeed';
export type HataNoticeTab = 'all' | HataNoticeBrand;
export type HataNoticeGroup = 'today' | 'yesterday' | 'earlier';
export type HataNoticeCounts = { all: number; hatask: number; hatady: number; hataFeed: number };

export type HataNoticeRow = HataHomeNotice & { type: string; isRead: boolean; feature: HataFeature };

export const HATA_NOTICE_TABS: readonly { id: HataNoticeTab; label: string }[] = [
	{ id: 'all', label: 'All' },
	{ id: 'hatask', label: 'Hatask' },
	{ id: 'hatady', label: 'Hatady' },
	{ id: 'hataFeed', label: 'HataFeed' },
];

export const HATA_NOTICE_GROUP_LABELS: Record<HataNoticeGroup, string> = { today: 'TODAY', yesterday: 'YESTERDAY', earlier: 'EARLIER' };

/** 1回に読み込む件数。これと同じ件数が返ったら「もっと見る」を出す。 */
export const HATA_NOTICE_PAGE = 30;

const pad = (n: number): string => String(n).padStart(2, '0');
const dayKey = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** 今日・昨日・それ以前に分ける（端末の日付で）。 */
export function hataNoticeGroup(createdAt: string, now = new Date()): HataNoticeGroup {
	const at = new Date(createdAt);
	if (!Number.isFinite(at.getTime())) return 'earlier';
	if (dayKey(at) === dayKey(now)) return 'today';
	const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
	return dayKey(at) === dayKey(yesterday) ? 'yesterday' : 'earlier';
}

/** 今日は「今」「3分」「2時間」、昨日は「13:42」、それ以前は「11/12」。 */
export function hataNoticeTime(createdAt: string, now = new Date()): string {
	const at = new Date(createdAt);
	if (!Number.isFinite(at.getTime())) return '';
	const group = hataNoticeGroup(createdAt, now);
	if (group === 'today') {
		const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
		if (minutes < 1) return i18n.ts._hata._noticeTime.now;
		if (minutes < 60) return i18n.tsx._hata._noticeTime.minutes({ n: minutes });
		return i18n.tsx._hata._noticeTime.hours({ n: Math.floor(minutes / 60) });
	}
	if (group === 'yesterday') return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
	return `${at.getMonth() + 1}/${at.getDate()}`;
}

/** 人のいない通知に出すアイコン（キャンバスの hfi-* の形）。 */
export function hataNoticeFeature(brand: HataNoticeBrand, type: string): HataFeature {
	if (brand === 'hatady') return 'hatady-home';
	if (brand === 'hataFeed') return 'hatafeed-home';
	if (/^hataskFlower|^hataskFestival|^hataskZukan/.test(type)) return 'garden';
	return 'home';
}

type ListItem = { notification: Parameters<typeof hataHomeNotice>[0]; isRead: boolean };

export function hataNoticeRows(items: readonly ListItem[]): HataNoticeRow[] {
	return items.flatMap(item => {
		const row = hataHomeNotice(item.notification);
		return row ? [{ ...row, type: item.notification.type, isRead: item.isRead, feature: hataNoticeFeature(row.brand, item.notification.type) }] : [];
	});
}

export async function loadHataNotices(tab: HataNoticeTab, untilId?: string): Promise<{ rows: HataNoticeRow[]; more: boolean; lastId: string | null }> {
	const items = await misskeyApi('hata/hatagoes/notifications/list', { brand: tab, limit: HATA_NOTICE_PAGE, ...(untilId ? { untilId } : {}) });
	return { rows: hataNoticeRows(items), more: items.length >= HATA_NOTICE_PAGE, lastId: items.at(-1)?.notification.id ?? null };
}

export async function loadHataNoticeCounts(): Promise<HataNoticeCounts> {
	const result = await misskeyApi('hata/hatagoes/notifications/unread-count', {});
	return { all: result.count, hatask: result.hatask, hatady: result.hatady, hataFeed: result.hataFeed };
}

/** 選んだアプリ（All なら3アプリぜんぶ）の未読を既読にする。ふつうの通知には触らない。 */
export async function markHataNoticesRead(tab: HataNoticeTab): Promise<number> {
	return (await misskeyApi('hata/hatagoes/notifications/mark-all-as-read', { brand: tab })).count;
}

export async function markHataNoticeRead(id: string): Promise<void> {
	await misskeyApi('notifications/mark-as-read', { notificationIds: [id] });
}

/** 名前から決まる、頭文字の丸の色（キャンバスの見本の色から）。 */
const AVATAR_COLORS = ['#555E7A', '#6B4F7A', '#4F6B5A', '#7A5A4F', '#4F627A', '#7A4F62'] as const;
export function hataNoticeAvatarColor(name: string): string {
	let seed = 0;
	for (const char of name) seed = (seed * 31 + char.codePointAt(0)!) >>> 0;
	return AVATAR_COLORS[seed % AVATAR_COLORS.length];
}
