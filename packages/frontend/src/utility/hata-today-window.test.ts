/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test } from 'vitest';
import { hataTodayDateLabel, hataTodayGreeting, safeHataTodayHref, splitJapaneseLines } from './hata-today-window.js';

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
