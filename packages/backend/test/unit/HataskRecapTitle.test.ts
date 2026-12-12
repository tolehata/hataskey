/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { selectHataskRecapTitle } from '@/misc/hatask-recap-title.js';
import type { HataskRecapTitleInput } from '@/misc/hatask-recap-title.js';
import type { HataskRecapNotes } from '@/misc/hatask-recap.js';

const zeroNotes: HataskRecapNotes = { total: 0, renotes: 0, replies: 0, months: Array(12).fill(0), hours: Array(24).fill(0), weekend: 0 };
const zero: HataskRecapTitleInput = {
	utageSucceeded: 0, flowersHarvested: 0, booksFinished: 0, hatadyMinutes: 0, todosDone: 0, emojiApproved: 0, issuesSent: 0,
	featuresUsed: 0, loginDays: 0, countedDays: 0, reactionsGiven: 0, reactionsReceived: 0, notes: zeroNotes, registeredThisYear: false,
};
const notes = (o: Partial<HataskRecapNotes>) => ({ ...zeroNotes, ...o });
const hours = (peak: number, n = 40) => Array.from({ length: 24 }, (_, h) => (h === peak ? n : 0));
test('何もない人は mypace、今年来た人は newcomer', () => {
	expect(selectHataskRecapTitle(zero)).toEqual({ id: 'mypace', value: null });
	expect(selectHataskRecapTitle({ ...zero, registeredThisYear: true })).toEqual({ id: 'newcomer', value: null });
});
test('基準をいちばん大きく超えたものを選び、同じなら表の上', () => {
	expect(selectHataskRecapTitle({ ...zero, utageSucceeded: 10, flowersHarvested: 40 })).toEqual({ id: 'utage', value: 10 });
	expect(selectHataskRecapTitle({ ...zero, utageSucceeded: 10, flowersHarvested: 60 })).toEqual({ id: 'flower', value: 60 });
});
test('がんばりと交流の 13 種のそれぞれ', () => {
	expect(selectHataskRecapTitle({ ...zero, booksFinished: 5 }).id).toBe('bookworm');
	expect(selectHataskRecapTitle({ ...zero, hatadyMinutes: 6000 })).toEqual({ id: 'study', value: 100 });
	expect(selectHataskRecapTitle({ ...zero, todosDone: 100 }).id).toBe('todo');
	expect(selectHataskRecapTitle({ ...zero, emojiApproved: 3 }).id).toBe('emoji');
	expect(selectHataskRecapTitle({ ...zero, issuesSent: 5 }).id).toBe('issue');
	expect(selectHataskRecapTitle({ ...zero, featuresUsed: 6 })).toEqual({ id: 'explorer', value: 6 });
	expect(selectHataskRecapTitle({ ...zero, loginDays: 27, countedDays: 30 })).toEqual({ id: 'attendance', value: 27 });
	expect(selectHataskRecapTitle({ ...zero, reactionsGiven: 1000 }).id).toBe('reactor');
	expect(selectHataskRecapTitle({ ...zero, reactionsReceived: 1000 }).id).toBe('popular');
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 50, replies: 20 }) })).toEqual({ id: 'talker', value: 20 });
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 20, renotes: 100 }) })).toEqual({ id: 'spreader', value: 100 });
	expect(selectHataskRecapTitle({ ...zero, utageSucceeded: 5 }).id).toBe('utage');
	expect(selectHataskRecapTitle({ ...zero, flowersHarvested: 20 }).id).toBe('flower');
});
test('基準にわずかに届かないものは選ばない', () => {
	expect(selectHataskRecapTitle({ ...zero, loginDays: 29, countedDays: 29 }).id).toBe('mypace'); // 数える日が 30 未満
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 49, replies: 49, hours: hours(12, 49) }) })).toEqual({ id: 'daytime', value: 12 }); // ノート 49 は talker にならず、②へ進む
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 100, renotes: 100, hours: hours(12, 100) }) })).toEqual({ id: 'daytime', value: 12 }); // リノートがノートより多くない
});
test('書き方：週末を先に、次にいちばん書いた時間', () => {
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 40, weekend: 20, hours: hours(23) }) })).toEqual({ id: 'weekend', value: 50 });
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 40, weekend: 19, hours: hours(23) }) })).toEqual({ id: 'night', value: 23 });
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 40, hours: hours(4) }) })).toEqual({ id: 'night', value: 4 });
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 40, hours: hours(5) }) })).toEqual({ id: 'morning', value: 5 });
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 40, hours: hours(16) }) })).toEqual({ id: 'daytime', value: 16 });
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 40, hours: hours(21) }) })).toEqual({ id: 'evening', value: 21 });
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 29, hours: hours(23, 29) }) }).id).toBe('mypace'); // 30 件未満は書き方を見ない
});
test('時間が同じ数なら小さい時', () => {
	const h = Array(24).fill(0); h[6] = 20; h[23] = 20;
	expect(selectHataskRecapTitle({ ...zero, notes: notes({ total: 40, hours: h }) })).toEqual({ id: 'morning', value: 6 });
});
