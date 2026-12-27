/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const storage = vi.hoisted(() => new Map<string, string>());
const setItem = vi.hoisted(() => vi.fn((key: string, value: string) => { storage.set(key, value); }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem } }));

import { purgeExpiredPostFormDrafts } from './post-form-drafts.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-26T00:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString();
const save = (drafts: unknown) => storage.set('drafts', JSON.stringify(drafts));
const stored = () => JSON.parse(storage.get('drafts')!);

beforeEach(() => { storage.clear(); setItem.mockClear(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('投稿フォームの古い書きかけ', () => {
	test('最後の入力から 90 日を過ぎた分だけを消す', () => {
		save({
			'note:me': { updatedAt: daysAgo(0), data: { text: '今日' } },
			'reply:a': { updatedAt: daysAgo(90), data: { text: 'ちょうど 90 日' } },
			'reply:b': { updatedAt: daysAgo(91), data: { text: '91 日' } },
			'note:other': { updatedAt: daysAgo(400), data: { text: '別のアカウント' } },
		});
		purgeExpiredPostFormDrafts(NOW);
		expect(Object.keys(stored())).toEqual(['note:me', 'reply:a']);
	});

	test('日付の無い古い形はすぐには消さず、見つけた時から 90 日を数える', () => {
		save({ 'note:me': { data: { text: '日付なし' } }, 'reply:a': { updatedAt: 'broken', data: { text: '読めない日付' } } });
		purgeExpiredPostFormDrafts(NOW);
		expect(stored()).toEqual({
			'note:me': { updatedAt: daysAgo(0), data: { text: '日付なし' } },
			'reply:a': { updatedAt: daysAgo(0), data: { text: '読めない日付' } },
		});
		purgeExpiredPostFormDrafts(NOW + 89 * DAY);
		expect(Object.keys(stored())).toEqual(['note:me', 'reply:a']);
		purgeExpiredPostFormDrafts(NOW + 91 * DAY);
		expect(stored()).toEqual({});
	});

	test('先の日付は時計のずれとみなし、見つけた時から数え直す', () => {
		save({ 'note:me': { updatedAt: daysAgo(-400), data: { text: '未来' } } });
		purgeExpiredPostFormDrafts(NOW);
		expect(stored()['note:me'].updatedAt).toBe(daysAgo(0));
	});

	test('消す物が無ければ書かず、読めない中身には触らない', () => {
		save({ 'note:me': { updatedAt: daysAgo(1), data: { text: '昨日' } } });
		purgeExpiredPostFormDrafts(NOW);
		purgeExpiredPostFormDrafts(NOW);
		storage.delete('drafts');
		purgeExpiredPostFormDrafts(NOW);
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		storage.set('drafts', '{broken');
		purgeExpiredPostFormDrafts(NOW);
		expect(storage.get('drafts')).toBe('{broken');
		expect(setItem).not.toHaveBeenCalled();
	});

	test.each(['MkPostForm.vue', 'MkPostFormSimple.vue'])('%s は、書きかけを戻す前に片付ける', name => {
		const source = readFileSync(`${process.cwd()}/src/components/${name}`, 'utf8');
		const purge = source.indexOf('if (!props.instant && !props.mock) purgeExpiredPostFormDrafts();');
		expect(purge).toBeGreaterThan(-1);
		expect(purge).toBeLessThan(source.indexOf('[draftKey.value];\n\t\t\tif (draft) {'));
	});
});
