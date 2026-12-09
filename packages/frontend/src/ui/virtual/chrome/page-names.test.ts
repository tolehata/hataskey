/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの種類と輪の項目の名前（ページを並べる画面の字）。移した logic/page-ring.js の PAGE_KINDS・pageName は日本語の直書きなので（R32）、
// 画面に出す名前は locales の _hata._uiV.kinds・pageName から引く。日本語は PAGE_KINDS・pageName と同じ。
import { afterEach, describe, expect, test } from 'vitest';
import locales from '../../../../../../locales/index.js';
import { PAGE_KINDS, pageName } from '../logic/page-ring.js';
import { kindName, pageLabel, timelineName } from './page-names.js';
import type { VRingEntry } from '../world-types.js';
import { updateI18n } from '@/i18n.js';

const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const KINDS = Object.keys(PAGE_KINDS);
const ENTRIES: VRingEntry[] = [
	{ uid: 'fire', kind: 'fire' },
	{ uid: 'study', kind: 'study' },
	{ uid: 'favorites', kind: 'favorites', cards: null },
	{ uid: 'favorites-2', kind: 'favorites', cards: ['todo'] },
	{ uid: 'timeline', kind: 'timeline', tl: 'local' },
	{ uid: 'timeline-3', kind: 'timeline', tl: 'trending' },
	{ uid: 'mood', kind: 'mood' },
	{ uid: 'hatafeed', kind: 'hatafeed' },
	{ uid: 'tmp-2', kind: 'cal', temp: true, app: null, name: null, from: 'fire' },
	{ uid: 'tmp-3', kind: 'app', temp: true, app: '/my/drive', name: 'ドライブ', from: 'home' },
];

afterEach(() => {
	updateI18n(locales['ja-JP']);
});

describe('page-names', () => {
	test('日本語の設定では、種類の名前は移した PAGE_KINDS の名前と同じ', () => {
		expect(KINDS.map(kindName)).toEqual(KINDS.map(k => PAGE_KINDS[k as keyof typeof PAGE_KINDS].name));
		// 知らない種類は空（pageName と同じ）
		expect(kindName('nope')).toBe('');
	});

	test('日本語の設定では、輪の項目の名前は移した pageName と同じ（タイムラインは種類、2 枚目からは番号。臨時のページは番号を添えない）', () => {
		expect(ENTRIES.map(pageLabel)).toEqual(ENTRIES.map(pageName));
		expect(pageLabel(ENTRIES[4])).toBe('タイムライン（ローカル）');
		expect(pageLabel(ENTRIES[3])).toBe('お気に入り 2');
	});

	test('タイムラインの名前は、本物の _timelines の字（Task 26 のタブと同じ）。tl がなければローカル', () => {
		expect(timelineName('home')).toBe('ホーム');
		expect(timelineName('trending')).toBe('トレンド');
		expect(pageLabel({ uid: 'timeline', kind: 'timeline' })).toBe('タイムライン（ローカル）');
	});

	test('英語の設定では、種類の名前も輪の項目の名前も日本語にならない', () => {
		updateI18n(locales['en-US']);
		for (const k of KINDS) {
			expect(kindName(k)).not.toBe('');
			expect(kindName(k)).not.toMatch(JAPANESE);
		}
		expect(kindName('fire')).toBe('Campfire');
		expect(pageLabel(ENTRIES[4])).toBe('Timeline (Local)');
		expect(pageLabel(ENTRIES[3])).toBe('Favorite 2');
		for (const entry of ENTRIES.slice(0, -1)) expect(pageLabel(entry)).not.toMatch(JAPANESE);
	});
});
