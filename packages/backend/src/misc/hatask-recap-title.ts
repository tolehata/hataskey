/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataskRecapNotes, HataskRecapTitle, HataskRecapTitleId } from '@/misc/hatask-recap.js';

export type HataskRecapTitleInput = {
	utageSucceeded: number; flowersHarvested: number; booksFinished: number; hatadyMinutes: number; todosDone: number;
	emojiApproved: number; issuesSent: number; featuresUsed: number; loginDays: number; countedDays: number;
	reactionsGiven: number; reactionsReceived: number; notes: HataskRecapNotes; registeredThisYear: boolean;
};

type TitleRule = {
	id: HataskRecapTitleId;
	eligible: (i: HataskRecapTitleInput) => boolean;
	score: (i: HataskRecapTitleInput) => number;
	value: (i: HataskRecapTitleInput) => number;
};

// ① がんばりと交流。条件に届いたもののうち、点（値 ÷ 基準）がいちばん大きいもの。同じ点なら表の上。
// 0 で割る所は、eligible で先に弾く。
const RULES: TitleRule[] = [
	{ id: 'utage', eligible: i => i.utageSucceeded >= 5, score: i => i.utageSucceeded / 5, value: i => i.utageSucceeded },
	{ id: 'flower', eligible: i => i.flowersHarvested >= 20, score: i => i.flowersHarvested / 20, value: i => i.flowersHarvested },
	{ id: 'bookworm', eligible: i => i.booksFinished >= 5, score: i => i.booksFinished / 5, value: i => i.booksFinished },
	{ id: 'study', eligible: i => i.hatadyMinutes >= 6000, score: i => i.hatadyMinutes / 6000, value: i => Math.floor(i.hatadyMinutes / 60) },
	{ id: 'todo', eligible: i => i.todosDone >= 100, score: i => i.todosDone / 100, value: i => i.todosDone },
	{ id: 'emoji', eligible: i => i.emojiApproved >= 3, score: i => i.emojiApproved / 3, value: i => i.emojiApproved },
	{ id: 'issue', eligible: i => i.issuesSent >= 5, score: i => i.issuesSent / 5, value: i => i.issuesSent },
	{ id: 'explorer', eligible: i => i.featuresUsed >= 6, score: i => i.featuresUsed / 6, value: i => i.featuresUsed },
	{
		id: 'attendance',
		eligible: i => i.countedDays >= 30 && i.loginDays / i.countedDays >= 0.9,
		score: i => (i.loginDays / i.countedDays) / 0.9,
		value: i => i.loginDays,
	},
	{ id: 'reactor', eligible: i => i.reactionsGiven >= 1000, score: i => i.reactionsGiven / 1000, value: i => i.reactionsGiven },
	{ id: 'popular', eligible: i => i.reactionsReceived >= 1000, score: i => i.reactionsReceived / 1000, value: i => i.reactionsReceived },
	{
		id: 'talker',
		eligible: i => i.notes.total >= 50 && i.notes.replies >= 0.4 * i.notes.total,
		score: i => (i.notes.replies / i.notes.total) / 0.4,
		value: i => i.notes.replies,
	},
	{
		id: 'spreader',
		eligible: i => i.notes.renotes >= 100 && i.notes.renotes > i.notes.total,
		score: i => i.notes.renotes / Math.max(i.notes.total, 100),
		value: i => i.notes.renotes,
	},
];

function hourTitle(hour: number): HataskRecapTitleId {
	if (hour >= 5 && hour <= 8) return 'morning';
	if (hour >= 9 && hour <= 16) return 'daytime';
	if (hour >= 17 && hour <= 21) return 'evening';
	// 22・23・0〜4 時台
	return 'night';
}

/** 1 人に 1 つの称号。乱数は使わず、同じ数字なら同じ称号になる。 */
export function selectHataskRecapTitle(input: HataskRecapTitleInput): HataskRecapTitle {
	let best: { rule: TitleRule; score: number } | null = null;
	for (const rule of RULES) {
		if (!rule.eligible(input)) continue;
		const score = rule.score(input);
		if (best === null || score > best.score) best = { rule, score };
	}
	if (best) return { id: best.rule.id, value: best.rule.value(input) };

	// ② 書き方。その年のノートが 30 以上のときだけ。週末を先に、次にいちばん書いた時間（同じなら小さい時）。
	const notes = input.notes;
	if (notes.total >= 30) {
		if (notes.weekend / notes.total >= 0.5) return { id: 'weekend', value: Math.round(notes.weekend / notes.total * 100) };
		let peak = 0;
		for (let h = 1; h < 24; h++) {
			if ((notes.hours[h] ?? 0) > (notes.hours[peak] ?? 0)) peak = h;
		}
		return { id: hourTitle(peak), value: peak };
	}

	// ③ どれにも当たらない
	return { id: input.registeredThisYear ? 'newcomer' : 'mypace', value: null };
}
