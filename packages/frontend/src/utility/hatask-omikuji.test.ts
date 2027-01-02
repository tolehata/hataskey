/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from 'js-yaml';
import { describe, expect, test } from 'vitest';
import { getHataskFlowerImageSource } from './hatask-flower-image.js';
import { omikujiKanjiNumber } from './hatask-omikuji-flag.js';
import { drawOmikuji, OMIKUJI_LUCKS, OMIKUJI_SHARE, omikujiDayKey, omikujiFlower, omikujiMonth, omikujiSlip, packOmikujiDays, readOmikujiDays } from './hatask-omikuji.js';

const numbers = Array.from({ length: 100 }, (_, index) => index + 1);

describe('おみくじの中身', () => {
	test('100 枚の内訳が決めた割合になり、同じ番号からは同じ結果が出る', () => {
		const slips = numbers.map(omikujiSlip);
		for (const luck of OMIKUJI_LUCKS) expect(slips.filter(slip => slip.luck === luck)).toHaveLength(OMIKUJI_SHARE[luck]);
		expect(Object.values(OMIKUJI_SHARE).reduce((sum, share) => sum + share, 0)).toBe(100);
		expect(slips).toEqual(numbers.map(omikujiSlip));
		for (const no of [0, 101, 1.5, Number.NaN]) expect(() => omikujiSlip(no)).toThrow(RangeError);
	});

	test('どの番号にも、4 つの言語の文がそろっている', () => {
		for (const language of ['ja-JP', 'en-US', 'zh-CN', 'zh-TW']) {
			const copy = (load(readFileSync(resolve(process.cwd(), `../../locales/${language}.yml`), 'utf8')) as { _hata: { _hatask: { _omikuji: Record<string, Record<string, string>> } } })._hata._hatask._omikuji;
			const seen = new Set<string>();
			for (const slip of numbers.map(omikujiSlip)) {
				const texts = [copy._luck[slip.luck], copy._title[`${slip.luck}${slip.reading}`], copy._text[`${slip.luck}${slip.reading}`], copy._wish[`${slip.tone}${slip.wish}`], copy._work[`${slip.tone}${slip.work}`], copy._person[`${slip.tone}${slip.person}`], copy._health[`${slip.tone}${slip.health}`], copy._task[`task${slip.task}`]];
				for (const text of texts) { expect(text, `${language} ${slip.no}`).toBeTruthy(); seen.add(text); }
			}
			// 用意した文は、どれもいずれかの番号で出る
			for (const group of ['_title', '_text', '_wish', '_work', '_person', '_health', '_task']) for (const text of Object.values(copy[group])) expect(seen, `${language} ${group} ${text}`).toContain(text);
		}
	});

	test('番号は 1〜100 をかたよりなく引き、余る値は引き直す', () => {
		expect(new Set(Array.from({ length: 200 }, (_, value) => drawOmikuji(() => value))).size).toBe(100);
		const values = [255, 200, 41];
		expect(drawOmikuji(() => values.shift()!)).toBe(42);
		for (let i = 0; i < 50; i++) expect(numbers).toContain(drawOmikuji());
	});

	test('花は季節に合い、絵と花言葉が必ずある', () => {
		for (const day of ['2027-01-02', '2027-04-10', '2027-07-20', '2027-10-31']) for (const no of numbers) {
			const flower = omikujiFlower(no, day);
			expect(flower.hanakotoba, flower.name).not.toBe('');
			expect(getHataskFlowerImageSource(flower, 'small')).toContain(`/${flower.speciesId}.webp`);
		}
		expect(omikujiFlower(7, '2027-01-02').speciesId).toMatch(/^wi/);
		expect(omikujiFlower(7, '2027-07-20').speciesId).toMatch(/^su/);
	});

	test('旗の番号は漢数字で染める', () => {
		expect([1, 10, 12, 20, 45, 100].map(omikujiKanjiNumber)).toEqual(['第一番', '第十番', '第十二番', '第二十番', '第四十五番', '第百番']);
	});
});

describe('おみくじの記録と暦', () => {
	test('正しい記録だけを読み、知らない形は消さずに失敗にする', () => {
		expect(readOmikujiDays(null)).toEqual({});
		const days = { '2027-01-01': { no: 8 }, '2027-01-02': { no: 50, tied: true as const, todo: true as const } };
		expect(readOmikujiDays(packOmikujiDays(days))).toEqual(days);
		expect(readOmikujiDays({ v: 1, days: { '2027-01-01': { no: 0 }, bad: { no: 3 }, '2027-01-03': null, '2027-01-04': { no: 3, tied: 'yes', extra: 1 } } })).toEqual({ '2027-01-04': { no: 3 } });
		for (const value of [{ v: 2, days: {} }, [], 'x', { v: 1, days: [] }]) expect(() => readOmikujiDays(value)).toThrow();
	});

	test('暦は週の始まりに合わせて並び、月の日をすべて含む', () => {
		const sunday = omikujiMonth(2027, 0, 'sun'), monday = omikujiMonth(2027, 0, 'mon');
		// 2027-01-01 は金曜日
		expect(sunday[0].findIndex(cell => cell?.date === 1)).toBe(5);
		expect(monday[0].findIndex(cell => cell?.date === 1)).toBe(4);
		for (const month of [sunday, monday]) {
			expect(month.every(week => week.length === 7)).toBe(true);
			expect(month.flat().filter(Boolean)).toHaveLength(31);
		}
		expect(sunday.flat().filter(Boolean).at(-1)).toEqual({ day: '2027-01-31', date: 31 });
		expect(omikujiDayKey(new Date(2027, 1, 3))).toBe('2027-02-03');
	});
});
