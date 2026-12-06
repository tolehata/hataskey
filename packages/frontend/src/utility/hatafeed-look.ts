/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataFeed の新しいデザインの、状態・カテゴリの見せ方。正本はキャンバス HataFeedPC の HF_STAGE・HF_SICON・HF_CAT_ICON・tone・inStatus。
// 文言は今の HataFeed（utility/hatafeed.ts の statusLabel・categoryLabel）をそのまま使う。

import type { HataFeedCategory, HataFeedStatus } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { i18n } from '@/i18n.js';
const lookDataCopy = () => i18n.ts._hata._hatafeed._lookData;

/** 進捗の段（受付→対応予定→対応中→解決）。0 は進捗に乗らない（見送り・用途不明・受付終了）。 */
export const HATAFEED_STAGE: Record<HataFeedStatus, number> = {
	open: 1, planned: 2, inProgress: 3, nextFixConfirmed: 3, nextFixPlanned: 3, monitoring: 3, resolved: 4, wontfix: 0, unknown: 0, closed: 0,
};

/** 進捗の段の見出し（キャンバスの HF_STEPS）。 */
export const HATAFEED_STEPS: readonly { label: string; icon: HataFeedIconName }[] = [
	{ get label() { return lookDataCopy().accepted; }, icon: 'inbox' },
	{ get label() { return lookDataCopy().planned; }, icon: 'planned' },
	{ get label() { return lookDataCopy().progress; }, icon: 'progress' },
	{ get label() { return lookDataCopy().resolvedStage; }, icon: 'done' },
];

export const HATAFEED_STATUS_ICON: Record<HataFeedStatus, HataFeedIconName> = {
	open: 'open', planned: 'planned', inProgress: 'progress', nextFixConfirmed: 'next', nextFixPlanned: 'next', monitoring: 'monitoring', resolved: 'done', wontfix: 'minus', unknown: 'help', closed: 'lock',
};

export const HATAFEED_CATEGORY_ICON: Record<HataFeedCategory, HataFeedIconName> = {
	bug: 'bug', improvement: 'map', unresolved: 'help', featureRequest: 'bulb', adoptionRequest: 'download', security: 'lock', betaFeature: 'flask', other: 'dots',
};

/** 状態のピルの調子。active＝受付中から対応中まで、done＝解決済み、off＝見送り・用途不明・受付終了。 */
export type HataFeedTone = 'active' | 'done' | 'off';

export function hataFeedTone(status: HataFeedStatus): HataFeedTone {
	const stage = HATAFEED_STAGE[status];
	return stage >= 1 && stage < 4 ? 'active' : stage === 4 ? 'done' : 'off';
}

/** 状態の絞り込みのカプセル。「対応中」は 対応中・次回修正・修正監視中 をまとめる（キャンバスの inStatus）。 */
export type HataFeedStatusTab = 'all' | 'open' | 'planned' | 'inProgress' | 'resolved';

export const HATAFEED_STATUS_TABS: readonly { id: HataFeedStatusTab; label: string; icon: HataFeedIconName; statuses: readonly HataFeedStatus[] }[] = [
	{ id: 'all', get label() { return lookDataCopy().all; }, icon: 'list', statuses: [] },
	{ id: 'open', get label() { return lookDataCopy().open; }, icon: 'open', statuses: ['open'] },
	{ id: 'planned', get label() { return lookDataCopy().planned; }, icon: 'planned', statuses: ['planned'] },
	{ id: 'inProgress', get label() { return lookDataCopy().progress; }, icon: 'progress', statuses: ['inProgress', 'nextFixConfirmed', 'nextFixPlanned', 'monitoring'] },
	{ id: 'resolved', get label() { return lookDataCopy().resolved; }, icon: 'done', statuses: ['resolved'] },
];
