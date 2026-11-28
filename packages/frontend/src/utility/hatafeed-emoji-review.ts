/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): 絵文字の審査の見せ方（状態・種類・結果の名前とアイコン、画面のタブ）。正本はキャンバス HataFeedEmojiAdminPC / Mobile。

import type * as Misskey from 'cherrypick-js';
import type { HataFeedEmojiChangeRequest, HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';

export type EmojiReviewKind = 'add' | 'chg' | 'log';
export type EmojiReviewStatus = HataFeedEmojiRequest['status'];
export type EmojiReviewFilter = 'pending' | 'held' | 'approved' | 'rejected' | 'all';
export type EmojiReviewResult = 'approved' | 'held' | 'rejected';
export type EmojiReviewLogKind = 'add' | 'updateImage' | 'withdraw';

export const EMOJI_REVIEW_KINDS: readonly { id: EmojiReviewKind; label: string; icon: HataFeedIconName }[] = [
	{ id: 'add', label: '新しい絵文字', icon: 'sparkles' },
	{ id: 'chg', label: '更新・取り下げ', icon: 'refresh' },
	{ id: 'log', label: '審査一覧', icon: 'history' },
];

export const EMOJI_REVIEW_FILTERS: readonly { id: EmojiReviewFilter; label: string; icon: HataFeedIconName }[] = [
	{ id: 'pending', label: '未処理', icon: 'clock' },
	{ id: 'held', label: '保留中', icon: 'pause' },
	{ id: 'approved', label: '承認済み', icon: 'done' },
	{ id: 'rejected', label: 'リジェクト', icon: 'ban' },
	{ id: 'all', label: 'すべて', icon: 'list' },
];

export const EMOJI_REVIEW_STATUS: Record<EmojiReviewStatus, { label: string; icon: HataFeedIconName }> = {
	pending: { label: '未処理', icon: 'clock' },
	held: { label: '保留中', icon: 'pause' },
	approved: { label: '承認済み', icon: 'done' },
	rejected: { label: 'リジェクト', icon: 'ban' },
	cancelled: { label: '取り消し', icon: 'minus' },
};

export const EMOJI_REVIEW_RESULTS: readonly { id: EmojiReviewResult | 'all'; label: string; icon: HataFeedIconName }[] = [
	{ id: 'all', label: 'すべて', icon: 'list' },
	{ id: 'approved', label: '承認', icon: 'done' },
	{ id: 'held', label: '保留', icon: 'pause' },
	{ id: 'rejected', label: 'リジェクト', icon: 'ban' },
];

export const EMOJI_REVIEW_RESULT: Record<EmojiReviewResult, { label: string; icon: HataFeedIconName }> = {
	approved: { label: '承認', icon: 'done' },
	held: { label: '保留', icon: 'pause' },
	rejected: { label: 'リジェクト', icon: 'ban' },
};

/** 見終わったときの集計の並び */
export const EMOJI_REVIEW_TALLY: readonly { id: EmojiReviewResult; label: string; icon: HataFeedIconName }[] = (['approved', 'held', 'rejected'] as const).map(id => ({ id, ...EMOJI_REVIEW_RESULT[id] }));

export const EMOJI_REVIEW_LOG_KIND:Record<EmojiReviewLogKind, { label: string; icon: HataFeedIconName }> = {
	add: { label: '新しい絵文字', icon: 'sparkles' },
	updateImage: { label: '画像の更新', icon: 'refresh' },
	withdraw: { label: '取り下げ', icon: 'trash' },
};

export type EmojiReviewLogPeriod = 'week' | 'month' | 'all';
export const EMOJI_REVIEW_PERIODS: readonly { id: EmojiReviewLogPeriod; label: string }[] = [
	{ id: 'week', label: '今週' }, { id: 'month', label: '今月' }, { id: 'all', label: 'すべての期間' },
];

/** 審査一覧の1行（API hata/feedback/emoji-reviews） */
export type EmojiReviewLogRow = {
	id: string;
	kind: EmojiReviewLogKind;
	result: EmojiReviewResult;
	at: string;
	reviewer: Misskey.entities.UserLite | null;
	applicant: Misskey.entities.UserLite | null;
	name: string;
	reason: string | null;
	imageUrl: string | null;
	license: string | null;
	remoteHost: string | null;
	events: { status: 'pending' | EmojiReviewResult; at: string; actor: Misskey.entities.UserLite | null }[];
};

export type EmojiReviewLogResponse = {
	reviews: EmojiReviewLogRow[];
	counts: Record<EmojiReviewResult, number>;
	reviewers: Misskey.entities.UserLite[];
	queue: { add: Partial<Record<EmojiReviewStatus, number>>; change: Partial<Record<EmojiReviewStatus, number>> };
};

export function isOpenReview(status: EmojiReviewStatus): boolean { return status === 'pending' || status === 'held'; }

/** 今週（月曜はじまり。申請枠の区切りと同じ）・今月のはじめ */
export function emojiReviewSince(period: EmojiReviewLogPeriod, now = new Date()): Date | null {
	if (period === 'all') return null;
	if (period === 'month') return new Date(now.getFullYear(), now.getMonth(), 1);
	return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7);
}

/** 審査一覧の出典。他サーバーのものは「social.example（CC BY 4.0）」 */
export function emojiReviewSource(row: Pick<EmojiReviewLogRow, 'kind' | 'license' | 'remoteHost'>): string {
	if (row.kind === 'withdraw') return '取り下げのため対象外';
	const license = row.license?.trim() ?? '';
	if (row.remoteHost) return license ? `${row.remoteHost}（${license}）` : row.remoteHost;
	return license || '出典の記載なし';
}

export function emojiReviewEventLabel(status: EmojiReviewLogRow['events'][number]['status']): string { return status === 'pending' ? '申請' : EMOJI_REVIEW_RESULT[status].label; }

/** 開いてよいリンクか（http・https だけ） */
export function safeReviewUrl(value: string | null | undefined): string | null {
	if (!value) return null;
	try {
		return ['http:', 'https:'].includes(new URL(value).protocol) ? value : null;
	} catch {
		return null;
	}
}

/** 変更の申請の説明（キャンバスの cc.lines） */
export function emojiChangeLines(kind: HataFeedEmojiChangeRequest['kind']): [string, string] {
	return kind === 'updateImage' ? ['承認すると画像と利用条件が新しくなります', '名前・カテゴリ・タグはそのまま'] : ['承認すると、この絵文字は削除されます', '過去のノートやリアクションの表示も変わります'];
}
