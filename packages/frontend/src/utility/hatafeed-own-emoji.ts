/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): 自分の絵文字申請の状態の見せ方と、状態ごとにできる操作。正本はキャンバス HataFeedMobile の HF_ELABEL・HF_EICON・emojiPill・waiting・oActs。

import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { activeEmojiChange, emojiRequestDisplayStatus } from '@/utility/hatafeed.js';
import { formatEmojiDay, formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';

export type OwnEmojiTone = 'active' | 'held' | 'done' | 'off';
export type OwnEmojiState = { label: string; icon: HataFeedIconName; tone: OwnEmojiTone };

export function ownEmojiState(request: HataFeedEmojiRequest): OwnEmojiState {
	const change = activeEmojiChange(request);
	if (change) return { label: `${change.kind === 'withdraw' ? '取り下げ' : '更新'}を${change.status === 'held' ? '保留中' : '確認中'}`, icon: 'refresh', tone: 'active' };
	switch (emojiRequestDisplayStatus(request)) {
		case 'pending': return { label: '確認待ち', icon: 'clock', tone: 'active' };
		case 'held': return { label: '保留中', icon: 'pause', tone: 'held' };
		case 'approved': return { label: '登録済み', icon: 'done', tone: 'done' };
		case 'rejected': return { label: 'リジェクト', icon: 'ban', tone: 'off' };
		case 'removed': return { label: '取り下げ済み', icon: 'minus', tone: 'off' };
		case 'missing': return { label: '見つかりません', icon: 'help', tone: 'off' };
		default: return { label: '取り消し済み', icon: 'minus', tone: 'off' };
	}
}

export type OwnEmojiFilter = 'all' | 'waiting' | 'registered';

export const OWN_EMOJI_FILTERS: readonly { id: OwnEmojiFilter; label: string; icon: HataFeedIconName }[] = [
	{ id: 'all', label: 'すべて', icon: 'list' },
	{ id: 'waiting', label: '確認待ち', icon: 'clock' },
	{ id: 'registered', label: '登録済み', icon: 'done' },
];

export function matchesOwnEmoji(request: HataFeedEmojiRequest, filter: OwnEmojiFilter): boolean {
	if (filter === 'all') return true;
	if (filter === 'waiting') return request.status === 'pending' || request.status === 'held' || activeEmojiChange(request) != null;
	return emojiRequestDisplayStatus(request) === 'approved';
}

export type OwnEmojiAction = { id: 'updateImage' | 'withdraw' | 'cancel' | 'resubmit' | 'history'; label: string; icon: HataFeedIconName; danger: boolean };

/** 状態ごとにできること。修正して再申請は、申請枠を使わない（1件につき1回） */
export function ownEmojiActions(request: HataFeedEmojiRequest): OwnEmojiAction[] {
	const actions: OwnEmojiAction[] = [];
	if (emojiRequestDisplayStatus(request) === 'approved' && !activeEmojiChange(request)) {
		actions.push({ id: 'updateImage', label: '画像を更新', icon: 'photo', danger: false });
		actions.push({ id: 'withdraw', label: '取り下げを申請', icon: 'trash', danger: true });
	}
	if (request.status === 'pending' || request.status === 'held') actions.push({ id: 'cancel', label: '申請を取り消す', icon: 'xCircle', danger: true });
	if (request.canResubmit) actions.push({ id: 'resubmit', label: '修正して再申請', icon: 'refresh', danger: false });
	if (request.latestChange) actions.push({ id: 'history', label: '変更の履歴', icon: 'history', danger: false });
	return actions;
}

export type OwnEmojiProgress = { label: string; icon: HataFeedIconName; at: string | null; state: 'done' | 'now' | 'later' | 'off' };

/** 申請 → 確認 → 登録 の3段（キャンバス HataFeedEmojiPC の steps） */
export function ownEmojiProgress(request: HataFeedEmojiRequest): OwnEmojiProgress[] {
	const status = request.status;
	const second: OwnEmojiProgress = status === 'pending' ? { label: '確認中', icon: 'clock', at: null, state: 'now' }
		: status === 'held' ? { label: '保留', icon: 'pause', at: request.resolvedAt, state: 'now' }
		: status === 'cancelled' ? { label: '取り消し', icon: 'minus', at: request.cancelledAt ?? null, state: 'off' }
		: { label: '確認', icon: 'eye', at: request.resolvedAt, state: 'done' };
	const third: OwnEmojiProgress = status === 'rejected' ? { label: 'リジェクト', icon: 'ban', at: request.resolvedAt, state: 'off' }
		: { label: '登録', icon: 'done', at: status === 'approved' ? request.resolvedAt : null, state: status === 'approved' ? 'done' : 'later' };
	return [{ label: '申請', icon: 'send', at: request.createdAt, state: 'done' }, second, third];
}

type EmojiTerms = Pick<HataFeedEmojiRequest, 'termsRequired' | 'termsAcceptedAt'>;

/** 利用規約の同意。「同意済み 11/10」。審査では時刻まで出す（time） */
export function emojiTermsText(request: EmojiTerms, time = false): string {
	if (request.termsRequired && request.termsAcceptedAt) return `同意済み ${time ? formatEmojiTime(request.termsAcceptedAt) : formatEmojiDay(request.termsAcceptedAt)}`;
	return request.termsRequired === false ? '申請時は規約URLが未設定' : '同意の記録なし';
}
