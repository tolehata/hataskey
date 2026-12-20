/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { parseRfc3339Date } from '@/misc/parse-rfc3339-date.js';

// UI C の一時的な案内。管理者が入力した URL やスクリプトを開かないよう、遷移先は機能 ID で指定する。
export const uiCHighlightTargets = [
	'off', 'hatask.recap', 'hatabo', 'hatagoes', 'notifications', 'drive', 'followRequests',
	'explore', 'announcements', 'search', 'qr', 'lists', 'groups', 'antennas', 'favorites',
	'pages', 'play', 'gallery', 'clips', 'channels', 'chat', 'achievements', 'games', 'profile', 'settings',
	'hatask.today', 'hatask.cal', 'hatask.todo', 'hatask.mood', 'hatask.meal', 'hatask.recipe', 'hatask.garden',
	'hatask.support', 'hatask.ranking', 'hatask.apps', 'hatask.tools', 'hatask.appearance', 'hatask.whats-new',
	'hatask.emotion-analysis', 'hatask.side-studio', 'hatask.earthquake', 'hatask.mascot',
	'hatady.home', 'hatady.records', 'hatady.collection', 'hatady.profile', 'hatady.settings',
	'hatafeed.home', 'hatafeed.issues', 'hatafeed.roadmap', 'hatafeed.beta', 'hatafeed.emoji', 'hatafeed.display-settings',
] as const;

export const uiCHighlightInputSchema = {
	type: 'object',
	properties: {
		target: { type: 'string', enum: uiCHighlightTargets },
		text: { type: 'string', maxLength: 180 },
		startsAt: { type: 'string', maxLength: 35 },
		endsAt: { type: 'string', maxLength: 35 },
	},
	required: ['target', 'text'],
	additionalProperties: false,
} as const;

// 応答の OpenAPI 生成では optional を見る。入力の Ajv には JSON Schema の required だけを渡す。
export const uiCHighlightSchema = {
	...uiCHighlightInputSchema,
	properties: {
		...uiCHighlightInputSchema.properties,
		startsAt: { ...uiCHighlightInputSchema.properties.startsAt, optional: true },
		endsAt: { ...uiCHighlightInputSchema.properties.endsAt, optional: true },
	},
} as const;

type Period = { startsAt: string; endsAt: string };
export type UiCHighlight = { target: typeof uiCHighlightTargets[number]; text: string } & Partial<Period>;

// 旧設定の文はコンパネに残す。日時のない Recap だけは従来の公開期間を使う。
export function uiCHighlight(value: UiCHighlight | null, recap?: Period | null): UiCHighlight {
	const { target, text, startsAt, endsAt } = value ?? { target: 'hatask.recap', text: '' };
	if (target === 'off' || !uiCHighlightTargets.includes(target) || typeof text !== 'string') return { target: 'off', text: '' };
	const config = { target, text: text.trim() };
	const period = target === 'hatask.recap' && startsAt == null && endsAt == null ? recap : value;
	const start = period?.startsAt && parseRfc3339Date(period.startsAt);
	const end = period?.endsAt && parseRfc3339Date(period.endsAt);
	if (!start || !end || start >= end) return config;
	return { ...config, startsAt: start.toISOString(), endsAt: end.toISOString() };
}

// 予約中は次に読み直す時刻だけを返す。期間は開始を含み、終了を含まない。
export function publishedUiCHighlight(config: UiCHighlight, now = Date.now()): UiCHighlight {
	const { startsAt, endsAt } = config;
	if (!startsAt || !endsAt || now >= Date.parse(endsAt)) return { target: 'off', text: '' };
	if (now < Date.parse(startsAt)) return { target: 'off', text: '', startsAt };
	return config;
}
