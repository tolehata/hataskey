/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test } from 'vitest';
import { hataJstDayNumber, hataTodayBackdrop, hataTodayDateLabel, hataTodayGreeting, safeHataTodayHref, splitJapaneseLines } from './hata-today-window.js';

const at = (hour: number) => new Date(2026, 10, 15, hour, 1);

describe('today window copy', () => {
	test('greets by time of day and breaks after 、', () => {
		expect(hataTodayGreeting(at(7), '旗茶')).toEqual(['おはようございます、', '旗茶さん']);
		expect(hataTodayGreeting(at(14), '旗茶')).toEqual(['こんにちは、', '旗茶さん']);
		expect(hataTodayGreeting(at(23), '旗茶')).toEqual(['こんばんは、', '旗茶さん']);
		expect(hataTodayGreeting(at(4), null)).toEqual(['こんばんは']);
		expect(hataTodayGreeting(at(11), '  ')).toEqual(['こんにちは']);
	});

	test('date label has the date, weekday and time', () => {
		expect(hataTodayDateLabel(at(14))).toBe('11月15日 日曜日 ・ 14:01');
		expect(hataTodayDateLabel(at(14), false)).toBe('11月15日 日曜日');
	});

	test('splits lines after 、 and 。', () => {
		expect(splitJapaneseLines('今月の新しい絵文字、12個とどきました。')).toEqual(['今月の新しい絵文字、', '12個とどきました。']);
		expect(splitJapaneseLines('Hello')).toEqual(['Hello']);
	});
});

describe('slide links', () => {
	test('allows app paths and http(s) only', () => {
		expect(safeHataTodayHref('/hatask?tab=today')).toBe('/hatask?tab=today');
		expect(safeHataTodayHref('https://example.com/a')).toBe('https://example.com/a');
		expect(safeHataTodayHref('javascript:alert(1)')).toBeUndefined();
		expect(safeHataTodayHref(' JavaScript:alert(1)')).toBeUndefined();
		expect(safeHataTodayHref('data:text/html,<b>x</b>')).toBeUndefined();
		expect(safeHataTodayHref('//evil.example/')).toBeUndefined();
		expect(safeHataTodayHref('/\\evil.example')).toBeUndefined();
		expect(safeHataTodayHref(42)).toBeUndefined();
	});
});

// 旗鯖fork(2026-11-27 利用者の指示): 日付カードの背景は、草原と季節の木を日替わりで。草原は明るいテーマのときだけ。
describe('today window backdrop', () => {
	const jst = (iso: string) => new Date(`${iso}+09:00`);
	const days = (count: number) => Array.from({ length: count }, (_, i) => new Date(Date.UTC(2026, 0, 1, 3) + i * 86_400_000));

	test('the day is counted in Japan time, whatever the device clock says', () => {
		expect(hataJstDayNumber(jst('2026-11-27T00:00:00'))).toBe(hataJstDayNumber(jst('2026-11-27T23:59:59.999')));
		expect(hataJstDayNumber(jst('2026-11-28T00:00:00'))).toBe(hataJstDayNumber(jst('2026-11-27T12:00:00')) + 1);
		// 同じ瞬間なら、UTC で前の日でも同じ日
		expect(hataJstDayNumber(new Date('2026-11-26T15:30:00Z'))).toBe(hataJstDayNumber(jst('2026-11-27T00:30:00')));
	});

	test('dark themes always show the seasonal tree', () => {
		expect(days(60).map(day => hataTodayBackdrop(day, false))).toEqual(Array(60).fill('tree'));
	});

	test('light themes mix the meadow and the tree, one choice for the whole day', () => {
		const year = days(365).map(day => hataTodayBackdrop(day, true));
		const meadows = year.filter(kind => kind === 'meadow').length;
		expect(meadows).toBeGreaterThan(140);
		expect(meadows).toBeLessThan(225);
		// ただの交互ではない（同じ背景が続く日がある）
		expect(year.some((kind, i) => i > 0 && kind === year[i - 1])).toBe(true);
		expect(year.some((kind, i) => i > 0 && kind !== year[i - 1])).toBe(true);
		for (const day of days(30)) {
			const morning = new Date(Math.floor((day.getTime() + 9 * 3_600_000) / 86_400_000) * 86_400_000 - 9 * 3_600_000);
			const night = new Date(morning.getTime() + 86_399_999);
			expect(hataTodayBackdrop(night, true)).toBe(hataTodayBackdrop(morning, true));
		}
	});

	// 旗鯖fork(2026-12-13): 季節テーマ（クリスマス・お正月）のときは、草原・木のかわりにその季節の景色
	test('season wins over the daily backdrop', () => {
		expect(hataTodayBackdrop(days(1)[0], true, 'holly')).toBe('holly');
		expect(hataTodayBackdrop(days(1)[0], false, 'shogatsu')).toBe('shogatsu');
		for (const day of days(30)) {
			for (const light of [true, false]) expect(hataTodayBackdrop(day, light, null)).toBe(hataTodayBackdrop(day, light));
		}
	});
});
