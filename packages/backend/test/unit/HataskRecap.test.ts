/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	HataskRecapSettingsError,
	buildHataskRecapFeatures,
	foldHataskRecapNotes,
	hataskRecapCustomEmojiName,
	hataskRecapDateKey,
	hataskRecapLoginStats,
	hataskRecapRange,
	hataskRecapRegistryStats,
	hataskRecapTopReactions,
	hataskRecapZonedMidnight,
	isHataskRecapActive,
	normalizeHataskRecapSettings,
	validateHataskRecapSettings,
} from '@/misc/hatask-recap.js';

const iso = (d: Date) => d.toISOString();
describe('範囲と時間帯', () => {
	test('Asia/Tokyo の 1/1 0:00 から、作った時刻まで', () => {
		const r = hataskRecapRange(2026, new Date('2026-12-20T03:00:00Z'));
		expect(iso(r.start)).toBe('2025-12-31T15:00:00.000Z');
		expect(iso(r.end)).toBe('2026-12-20T03:00:00.000Z');
	});
	test('年が明けてから作っても、翌年の 1/1 0:00 で止まる', () => {
		expect(iso(hataskRecapRange(2026, new Date('2027-01-10T00:00:00Z')).end)).toBe('2026-12-31T15:00:00.000Z');
	});
	test('次の年も、うるう年も同じ決まり', () => {
		const r = hataskRecapRange(2028, new Date('2029-01-05T00:00:00Z'));
		expect(iso(r.start)).toBe('2027-12-31T15:00:00.000Z');
		expect(iso(r.end)).toBe('2028-12-31T15:00:00.000Z');
		expect(hataskRecapLoginStats([], r, new Date('2025-06-01T00:00:00Z')).countedDays).toBe(366);
	});
	test('日付の鍵と 0:00', () => {
		expect(hataskRecapDateKey(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
		expect(hataskRecapDateKey(new Date('2026-12-31T14:59:59Z'))).toBe('2026-12-31');
		expect(iso(hataskRecapZonedMidnight('2026-01-01'))).toBe('2025-12-31T15:00:00.000Z');
		expect(iso(hataskRecapZonedMidnight('2026-01-01', 'UTC'))).toBe('2026-01-01T00:00:00.000Z');
	});
});
describe('使える期間', () => {
	const s = { startsAt: '2026-12-15T00:00:00.000Z', endsAt: '2027-01-16T00:00:00.000Z', year: 2026 };
	test('始まりは含み、終わりは含まない', () => {
		expect(isHataskRecapActive(s, new Date(s.startsAt))).toBe(true);
		expect(isHataskRecapActive(s, new Date(s.endsAt))).toBe(false);
		expect(isHataskRecapActive(null, new Date(s.startsAt))).toBe(false);
	});
	test('設定の確かめ', () => {
		expect(validateHataskRecapSettings({ startsAt: null, endsAt: null, year: null })).toBeNull();
		expect(validateHataskRecapSettings({ startsAt: '2026-12-15T09:00:00+09:00', endsAt: '2027-01-16T00:00:00Z', year: 2026 }))
			.toEqual({ startsAt: '2026-12-15T00:00:00.000Z', endsAt: '2027-01-16T00:00:00.000Z', year: 2026 });
		// 年明けに前の年の期間を開くのはよい
		expect(validateHataskRecapSettings({ startsAt: '2027-01-02T00:00:00Z', endsAt: '2027-01-20T00:00:00Z', year: 2026 })?.year).toBe(2026);
		// 対象の年の 1/1 0:00（Asia/Tokyo）ちょうどに始めるのはよい
		expect(validateHataskRecapSettings({ startsAt: '2026-12-31T15:00:00Z', endsAt: '2027-02-01T00:00:00Z', year: 2027 })?.year).toBe(2027);
		for (const bad of [
			{ startsAt: '2026-12-31T14:59:59Z', endsAt: '2027-02-01T00:00:00Z', year: 2027 }, // まだ来ていない年
			{ startsAt: s.startsAt, endsAt: s.endsAt, year: 2101 },
			{ startsAt: s.startsAt, endsAt: null, year: 2026 },
			{ startsAt: s.endsAt, endsAt: s.startsAt, year: 2026 },
			{ startsAt: s.startsAt, endsAt: s.startsAt, year: 2026 },
			{ startsAt: 'not a date', endsAt: s.endsAt, year: 2026 },
			{ startsAt: s.startsAt, endsAt: s.endsAt, year: 1999 },
			{ startsAt: s.startsAt, endsAt: s.endsAt, year: 2026.5 },
		]) expect(() => validateHataskRecapSettings(bad)).toThrow(HataskRecapSettingsError);
	});
	test('保存された値が壊れていたら null', () => {
		expect(normalizeHataskRecapSettings({ startsAt: 'x', endsAt: s.endsAt, year: 2026 })).toBeNull();
		expect(normalizeHataskRecapSettings(null)).toBeNull();
		expect(normalizeHataskRecapSettings(s)).toEqual(s);
	});
});
test('ノートの束を月・時・週末にまとめる', () => {
	const n = foldHataskRecapNotes([
		{ month: 1, hour: 23, isoDow: 6, notes: 3, renotes: 1, replies: 2 },
		{ month: 12, hour: 0, isoDow: 3, notes: 2, renotes: 0, replies: 0 },
		{ month: 1, hour: 23, isoDow: 7, notes: 1, renotes: 0, replies: 1 },
	]);
	expect(n).toMatchObject({ total: 6, renotes: 1, replies: 3, weekend: 4 });
	expect(n.months[0]).toBe(4); expect(n.months[11]).toBe(2); expect(n.months).toHaveLength(12);
	expect(n.hours[23]).toBe(4); expect(n.hours[0]).toBe(2); expect(n.hours).toHaveLength(24);
});
describe('ログイン', () => {
	const range = hataskRecapRange(2026, new Date('2026-12-20T03:00:00Z'));
	const dates = ['2025/12/31', '2026/1/1', '2026/1/2', '2026/1/3', '2026/1/3', '2026/1/5', '2026/12/20', '2027/1/1', 'garbage'];
	test('範囲の中の日だけを数え、最長の連続を出す', () => {
		expect(hataskRecapLoginStats(dates, range, new Date('2025-06-01T00:00:00Z'))).toEqual({ days: 5, longestStreak: 3, countedDays: 354 });
	});
	test('今年登録した人は、登録した日から数える', () => {
		expect(hataskRecapLoginStats([], range, new Date('2026-12-01T00:00:00Z'))).toEqual({ days: 0, longestStreak: 0, countedDays: 20 });
	});
	test('登録した日より前の日付は数えず、ログインの日が数える日数を越えない', () => {
		// 日本時間 3/1 5:00 の登録は UTC の 2/28 20:00。サーバーはその日のログインを UTC の日付（2/28）で残す
		const march = hataskRecapRange(2026, new Date('2026-03-02T03:00:00Z'));
		expect(hataskRecapLoginStats(['2026/2/28', '2026/3/1', '2026/3/2'], march, new Date('2026-02-28T20:00:00Z'))).toEqual({ days: 2, longestStreak: 2, countedDays: 2 });
	});
});
test('registry の ToDo・予定・気分・食事', () => {
	const range = hataskRecapRange(2026, new Date('2026-12-20T03:00:00Z'));
	const stats = hataskRecapRegistryStats([
		{ key: 'todos', value: [
			{ id: 'a', done: true, doneAt: '2026-03-01T00:00:00.000Z', createdAt: Date.parse('2026-02-28T16:00:00Z') },
			{ id: 'b', done: true, doneAt: '2025-12-31T14:00:00.000Z' },
			{ id: 'c', done: false, doneAt: '2026-04-01T00:00:00.000Z' },
			{ id: 'd', done: true },
			null, 'x',
			{ id: 'e', done: true, doneAt: '2026-05-01T00:00:00.000Z', createdAt: '2026-05-01T00:00:00.000Z' },
		] },
		{ key: 'events', value: [{ createdAt: '2026-07-07T03:00:00.000Z' }, { createdAt: Date.parse('2026-01-01T00:00:00Z') }, { createdAt: 'bad' }] },
		{ key: 'moods', value: [{ date: '2026-02-03', note: 'ないしょ' }, { date: '2025-12-31' }, { date: '2026-12-25' }] },
		{ key: 'meals', value: 'broken' },
	], range);
	expect(stats.todosDone).toBe(2);
	expect([...stats.days.todo].sort()).toEqual(['2026-03-01', '2026-05-01']);
	expect([...stats.days.cal].sort()).toEqual(['2026-01-01', '2026-07-07']);
	expect(stats.days.mood).toEqual(['2026-02-03']);
	expect(stats.days.meal).toEqual([]);
});
test('同じ鍵の行がいくつもあれば、予定帳の画面と同じく id ごとに新しい行の値で混ぜる', () => {
	const range = hataskRecapRange(2026, new Date('2026-12-20T03:00:00Z'));
	// 行は古い順に渡す
	const stats = hataskRecapRegistryStats([
		{ key: 'todos', value: [
			{ id: 'a', done: true, doneAt: '2026-03-01T00:00:00.000Z' },
			{ id: 'b', done: true, doneAt: '2026-04-01T00:00:00.000Z' },
			{ done: true, doneAt: '2026-06-01T00:00:00.000Z' },
		] },
		{ key: 'todos', value: [
			{ id: 'a', done: false },
			{ done: true, doneAt: '2026-06-01T00:00:00.000Z' },
		] },
	], range);
	// a は新しい行で未完了に戻った。b は古い行にだけあるが画面には出ている。id の無い同じ項目は 1 つ
	expect(stats.todosDone).toBe(2);
	expect(stats.days.todo).toEqual(['2026-04-01', '2026-06-01']);
});
describe('リアクションの順位', () => {
	const local = new Set(['hata']);
	test('カスタム絵文字の名前', () => {
		expect(hataskRecapCustomEmojiName(':hata:')).toBe('hata');
		expect(hataskRecapCustomEmojiName(':hata@.:')).toBe('hata');
		expect(hataskRecapCustomEmojiName(':hata@remote.example:')).toBeNull();
		expect(hataskRecapCustomEmojiName('👍')).toBeNull();
	});
	test('リモートと消した絵文字を外し、:name@.: を :name: に足す', () => {
		expect(hataskRecapTopReactions([
			{ reaction: ':hata@remote.example:', count: 50 }, { reaction: '👍', count: 40 }, { reaction: ':gone:', count: 30 },
			{ reaction: ':hata:', count: 20 }, { reaction: ':hata@.:', count: 20 }, { reaction: '🎉', count: 10 }, { reaction: '😂', count: 5 },
		], local, 3)).toEqual([{ reaction: ':hata:', count: 40 }, { reaction: '👍', count: 40 }, { reaction: '🎉', count: 10 }]);
	});
});
test('使った機能は日数の多い順、同じならキーの順', () => {
	expect(buildHataskRecapFeatures({ todo: ['a', 'b', 'b'], mood: ['a'], hatady: [], cal: ['x', 'y'] }))
		.toEqual([{ key: 'todo', days: 2 }, { key: 'cal', days: 2 }, { key: 'mood', days: 1 }]);
});
