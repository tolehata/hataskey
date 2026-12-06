/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// いつも火のそばにいるハタキュ。three も DOM も使わない。
// 利用者のマスコット（mascot.js・火の手前・左の椅子）とは別に、火の手前・右のニットのプフに座る。
// 絵はハタキュの本物の絵（packages/frontend/assets/hatakyu）から、時刻と天気に合うものを選ぶ。押すと手を振る。

/** 座る場所（火の手前・右。マスコットの椅子と左右で向き合う） */
export const HATAKYU_SEAT = Object.freeze({ x: 0.6, z: 0.6 });

/** 使う絵（assets/mascot/hatakyu-<名前>.png） */
export const HATAKYU_POSES = Object.freeze(['listening-music', 'stargazing', 'umbrella-rain', 'cold-shivering', 'waving']);

/**
 * いまの絵。雨は傘、雪は震える、夜（20 時〜4 時）は星を見上げる、ほかは音楽を聴いてくつろぐ。
 * 天気は、強さが 0.35 に届いてから替える（降りはじめ・やみかけで、傘が出たり消えたりしない）
 * @param {{ hour: number, weather: { kind: string, intensity: number } }} s
 */
export function hatakyuPose({ hour, weather }) {
	const strong = weather.intensity >= 0.35;
	if (strong && (weather.kind === 'rainLight' || weather.kind === 'rainHeavy')) return 'umbrella-rain';
	if (strong && weather.kind === 'snow') return 'cold-shivering';
	if (hour >= 20 || hour < 4) return 'stargazing';
	return 'listening-music';
}
