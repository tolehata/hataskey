/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 通知の板のタブ・フィルタの種類・日付の見出しの字（notify-labels.ts）。移した logic/notify-filter.js の日本語の表と、
// 日本語の設定では一字一句同じ。英語・中国語の設定では日本語にならない。
import { afterEach, describe, expect, test, vi } from 'vitest';
import locales from '../../../../../../locales/index.js';
import { NOTIFY_TABS, NOTIFY_TYPES, groupByDay } from '../logic/notify-filter.js';
import { notifyDayLabels, notifyTabName, notifyTime, notifyTypeName } from './notify-labels.js';
import { updateI18n } from '@/i18n.js';

const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const at = (m: number, d: number, h = 10) => new Date(2026, m - 1, d, h, 0).getTime();
const NOW = at(12, 7, 12);
const DAYS = [{ at: at(12, 7) }, { at: at(12, 6) }, { at: at(12, 3) }];

afterEach(() => {
	updateI18n(locales['ja-JP']);
});

describe('notify-labels', () => {
	test('日本語の設定では、タブとフィルタの種類の名前は移した notify-filter.js の label と同じ', () => {
		expect(NOTIFY_TABS.map(t => notifyTabName(t.id))).toEqual(NOTIFY_TABS.map(t => t.label));
		expect(NOTIFY_TYPES.map(t => notifyTypeName(t.id))).toEqual(NOTIFY_TYPES.map(t => t.label));
		// 知らない id は空
		expect(notifyTabName('nope')).toBe('');
		expect(notifyTypeName('nope')).toBe('');
	});

	test('日本語の設定では、日付の見出しは移した groupByDay の既定と同じ（今日・昨日・M月D日）', () => {
		const heads = (labels?: Parameters<typeof groupByDay>[2]) => groupByDay(DAYS, NOW, labels).map(g => g.label);
		expect(heads()).toEqual(['今日', '昨日', '12月3日']);
		expect(heads(notifyDayLabels('ja-JP'))).toEqual(heads());
	});

	test.each(['en-US', 'zh-CN', 'zh-TW'] as const)('%s の設定では、タブ・種類・今日と昨日の見出しに日本語の字（かな）が出ない', lang => {
		updateI18n(locales[lang]);
		const names = [...NOTIFY_TABS.map(t => notifyTabName(t.id)), ...NOTIFY_TYPES.map(t => notifyTypeName(t.id))];
		for (const name of names) {
			expect(name).not.toBe('');
			expect(name).not.toMatch(KANA);
			// 英語には漢字も出ない（中国語は漢字で書く）
			if (lang === 'en-US') expect(name).not.toMatch(JAPANESE);
		}
		const labels = notifyDayLabels(lang);
		expect([labels.today, labels.yesterday]).not.toEqual(['今日', '昨日']);
		for (const label of [labels.today, labels.yesterday]) expect(label).not.toMatch(KANA);
	});

	test('英語の設定では、タブ・種類・日付の見出しが英語で、月日は Intl の英語の書き方（December 3）', () => {
		updateI18n(locales['en-US']);
		expect(NOTIFY_TABS.map(t => notifyTabName(t.id))).toEqual(['All', 'Mentions', 'Direct notes', 'Standard', 'Hatady', 'Hatask', 'HataFeed']);
		expect(notifyTypeName('reaction')).toBe('Reactions');
		expect(notifyTypeName('hatask')).toBe('Hatask events and to-dos');
		expect(groupByDay(DAYS, NOW, notifyDayLabels('en-US')).map(g => g.label)).toEqual(['Today', 'Yesterday', 'December 3']);
	});

	test('中国語の設定では、月日は「12月3日」（Intl の中国語の書き方）', () => {
		updateI18n(locales['zh-CN']);
		expect(groupByDay(DAYS, NOW, notifyDayLabels('zh-CN')).map(g => g.label)).toEqual(['今天', '昨天', '12月3日']);
	});

	test('Intl が知らない言語（kab-KAB など）でも投げず、en-US の書き方に逃がす。同じ言語の書式は使い回す', () => {
		expect(() => notifyDayLabels('kab-KAB')).not.toThrow();
		expect(groupByDay(DAYS, NOW, notifyDayLabels('kab-KAB')).map(g => g.label)[2]).toBe('December 3');
		const spy = vi.spyOn(Intl, 'DateTimeFormat');
		notifyDayLabels('fr-FR');
		notifyDayLabels('fr-FR');
		expect(spy).toHaveBeenCalledTimes(1);
		spy.mockRestore();
	});

	test('鐘の行の時刻も表示の言語で（英語は 10:05 AM、日本語は 10:05）。Intl が知らない言語は en-US に逃がし、書式は使い回す（C-M2）', () => {
		const at = new Date(2026, 11, 3, 10, 5).getTime();
		expect(notifyTime(at, 'en-US')).toMatch(/^10:05\sAM$/u);
		expect(notifyTime(at, 'ja-JP')).toBe('10:05');
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(() => notifyTime(at, 'kab-KAB')).not.toThrow();
		expect(notifyTime(at, 'kab-KAB')).toBe(notifyTime(at, 'en-US'));
		warn.mockRestore();
		const spy = vi.spyOn(Intl, 'DateTimeFormat');
		notifyTime(at, 'de-DE');
		notifyTime(at, 'de-DE');
		expect(spy).toHaveBeenCalledTimes(1);
		spy.mockRestore();
	});
});
