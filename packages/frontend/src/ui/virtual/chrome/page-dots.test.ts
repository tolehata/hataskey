/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test } from 'vitest';
import locales from '../../../../../../locales/index.js';
import { dotIcons, dotNames, tempIcon } from './page-dots.js';
import type { VRingEntry } from '../world-types.js';
import { updateI18n } from '@/i18n.js';

const ring: VRingEntry[] = [
	{ uid: 'fire', kind: 'fire' },
	{ uid: 'favorites-1', kind: 'favorites' },
	{ uid: 'home', kind: 'home' },
	{ uid: 'tmp-1', kind: 'app', app: 'earthquake', name: '地震情報', temp: true, from: 'home' },
];

describe('ページの点の名前と絵', () => {
	test('名前は dotOrder の順（左端は最後のページ）', () => {
		expect(dotNames(ring)).toEqual(['地震情報', '焚き火', 'お気に入り 1', 'ホーム']);
	});

	test('焚き火の点と臨時のページの点だけが絵になる', () => {
		expect(dotIcons(ring, 1)).toEqual({ 0: 'activity', 1: 'campfire' });
	});

	test('2F は先頭の点が書斎の絵（books）', () => {
		const upper: VRingEntry[] = [{ uid: 'study', kind: 'study' }, { uid: 'home', kind: 'home' }];
		expect(dotNames(upper)).toEqual(['ホーム', '書斎']);
		expect(dotIcons(upper, 2)).toEqual({ 1: 'books' });
	});

	test('3F は先頭の点だけ空中庭園に替え、臨時ページの名前と絵は保つ', () => {
		expect(dotNames(ring, 3)).toEqual(['地震情報', '空中庭園', 'お気に入り 1', 'ホーム']);
		expect(dotIcons(ring, 3)).toEqual({ 0: 'activity', 1: 'plant-2' });
	});

	test('写しのある臨時のページは種類の絵、知らないアプリは app-window', () => {
		expect(tempIcon({ uid: 'tmp-2', kind: 'cal', temp: true })).toBe('calendar');
		expect(tempIcon({ uid: 'tmp-3', kind: 'app', app: 'unknown', temp: true })).toBe('app-window');
		expect(tempIcon({ uid: 'tmp-4', kind: 'nothing', temp: true })).toBe('file');
	});

	test('輪が 1 枚だけなら点は 1 つ（焚き火の絵）', () => {
		expect(dotNames([ring[0]])).toEqual(['焚き火']);
		expect(dotIcons([ring[0]], 1)).toEqual({ 0: 'campfire' });
	});

	test('輪が空（景色から届く前）なら、点も絵もない', () => {
		expect(dotNames([])).toEqual([]);
		expect(dotIcons([], 1)).toEqual({});
	});

	describe('英語の設定', () => {
		afterEach(() => { updateI18n(locales['ja-JP']); });

		test('種類の名前は locales から引き、日本語にならない（臨時のページは本物のボタンの名前のまま）', () => {
			updateI18n(locales['en-US']);
			expect(dotNames([...ring, { uid: 'timeline', kind: 'timeline', tl: 'local' }])).toEqual(['Timeline (Local)', 'Campfire', 'Favorite 1', 'Home', '地震情報']);
		});
	});
});
