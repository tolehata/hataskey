/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): 絵文字の審査の見せ方（状態・種類・結果の名前とアイコン、画面のタブ）。正本はキャンバス HataFeedEmojiAdminPC / Mobile。

import type * as Misskey from 'cherrypick-js';
import type { HataFeedEmojiChangeRequest, HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { i18n } from '@/i18n.js';
const reviewDataCopy = () => i18n.ts._hata._hatafeed._emojiReviewData;

export type EmojiReviewKind = 'add' | 'chg' | 'log';
export type EmojiReviewStatus = HataFeedEmojiRequest['status'];
export type EmojiReviewFilter = 'pending' | 'held' | 'approved' | 'rejected' | 'all';
export type EmojiReviewResult = 'approved' | 'held' | 'rejected';
export type EmojiReviewLogKind = 'add' | 'updateImage' | 'withdraw';

export const EMOJI_REVIEW_KINDS: readonly { id: EmojiReviewKind; label: string; icon: HataFeedIconName }[] = [
	{ id: 'add', get label() { return reviewDataCopy().newEmoji; }, icon: 'sparkles' },
	{ id: 'chg', get label() { return reviewDataCopy().changes; }, icon: 'refresh' },
	{ id: 'log', get label() { return reviewDataCopy().log; }, icon: 'history' },
];

export const EMOJI_REVIEW_FILTERS: readonly { id: EmojiReviewFilter; label: string; icon: HataFeedIconName }[] = [
	{ id: 'pending', get label() { return reviewDataCopy().pending; }, icon: 'clock' },
	{ id: 'held', get label() { return reviewDataCopy().held; }, icon: 'pause' },
	{ id: 'approved', get label() { return reviewDataCopy().approved; }, icon: 'done' },
	{ id: 'rejected', get label() { return reviewDataCopy().rejected; }, icon: 'ban' },
	{ id: 'all', get label() { return reviewDataCopy().all; }, icon: 'list' },
];

export const EMOJI_REVIEW_STATUS: Record<EmojiReviewStatus, { label: string; icon: HataFeedIconName }> = {
	pending: { get label() { return reviewDataCopy().pending; }, icon: 'clock' },
	held: { get label() { return reviewDataCopy().held; }, icon: 'pause' },
	approved: { get label() { return reviewDataCopy().approved; }, icon: 'done' },
	rejected: { get label() { return reviewDataCopy().rejected; }, icon: 'ban' },
	cancelled: { get label() { return reviewDataCopy().cancelled; }, icon: 'minus' },
};

export const EMOJI_REVIEW_RESULTS: readonly { id: EmojiReviewResult | 'all'; label: string; icon: HataFeedIconName }[] = [
	{ id: 'all', get label() { return reviewDataCopy().all; }, icon: 'list' },
	{ id: 'approved', get label() { return reviewDataCopy().approve; }, icon: 'done' },
	{ id: 'held', get label() { return reviewDataCopy().hold; }, icon: 'pause' },
	{ id: 'rejected', get label() { return reviewDataCopy().rejected; }, icon: 'ban' },
];

export const EMOJI_REVIEW_RESULT: Record<EmojiReviewResult, { label: string; icon: HataFeedIconName }> = {
	approved: { get label() { return reviewDataCopy().approve; }, icon: 'done' },
	held: { get label() { return reviewDataCopy().hold; }, icon: 'pause' },
	rejected: { get label() { return reviewDataCopy().rejected; }, icon: 'ban' },
};

/** 見終わったときの集計の並び */
export const EMOJI_REVIEW_TALLY: readonly { id: EmojiReviewResult; label: string; icon: HataFeedIconName }[] = (['approved', 'held', 'rejected'] as const).map(id => ({ id, get label() { return EMOJI_REVIEW_RESULT[id].label; }, icon: EMOJI_REVIEW_RESULT[id].icon }));

export const EMOJI_REVIEW_LOG_KIND:Record<EmojiReviewLogKind, { label: string; icon: HataFeedIconName }> = {
	add: { get label() { return reviewDataCopy().newEmoji; }, icon: 'sparkles' },
	updateImage: { get label() { return reviewDataCopy().updateImage; }, icon: 'refresh' },
	withdraw: { get label() { return reviewDataCopy().withdraw; }, icon: 'trash' },
};

export type EmojiReviewLogPeriod = 'week' | 'month' | 'all';
export const EMOJI_REVIEW_PERIODS: readonly { id: EmojiReviewLogPeriod; label: string }[] = [
	{ id: 'week', get label() { return reviewDataCopy().week; } }, { id: 'month', get label() { return reviewDataCopy().month; } }, { id: 'all', get label() { return reviewDataCopy().allTime; } },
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
	if (row.kind === 'withdraw') return reviewDataCopy().notApplicableWithdraw;
	const license = row.license?.trim() ?? '';
	if (row.remoteHost) return license ? `${row.remoteHost}（${license}）` : row.remoteHost;
	return license || reviewDataCopy().noSource;
}

export function emojiReviewEventLabel(status: EmojiReviewLogRow['events'][number]['status']): string { return status === 'pending' ? reviewDataCopy().requested : EMOJI_REVIEW_RESULT[status].label; }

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
	return kind === 'updateImage' ? [reviewDataCopy().updateLine1, reviewDataCopy().updateLine2] : [reviewDataCopy().withdrawLine1, reviewDataCopy().withdrawLine2];
}
