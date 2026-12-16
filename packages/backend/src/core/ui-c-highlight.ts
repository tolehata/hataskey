/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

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

export const uiCHighlightSchema = {
	type: 'object',
	properties: {
		target: { type: 'string', enum: uiCHighlightTargets },
		text: { type: 'string', maxLength: 180 },
	},
	required: ['target', 'text'],
	additionalProperties: false,
} as const;

export type UiCHighlight = { target: typeof uiCHighlightTargets[number]; text: string };

// 未設定なら従来どおり Recap の公開期間に案内する。空の文は受け手の言語で補う。
export function uiCHighlight(value: UiCHighlight | null): UiCHighlight {
	if (!value) return { target: 'hatask.recap', text: '' };
	if (!uiCHighlightTargets.includes(value.target) || typeof value.text !== 'string') return { target: 'off', text: '' };
	return { target: value.target, text: value.text.trim() };
}
