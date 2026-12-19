/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import type { SettingDef } from './types.js';

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: {} }));
vi.mock('@/store.js', () => ({ store: {} }));

const { settingDefs } = await import('./catalog.js');
const { QUICK_TILES, QUICK_DEFAULT, isQuickCandidate, quickValue, quickNext } = await import('./quick.js');

const def = (key: string) => settingDefs.get(key)!;
const fake = (o: Partial<SettingDef>): SettingDef => ({ key: 'x', page: 'p', label: 'x', kind: 'switch', store: { get: () => false } as never, ...o });

describe('簡易トグルの候補', () => {
	test('every quick tile is a real candidate', () => {
		const keys = Object.keys(QUICK_TILES);
		expect(keys).toHaveLength(16);
		for (const key of keys) {
			expect(def(key), key).toBeDefined();
			expect([key, isQuickCandidate(def(key))]).toEqual([key, true]);
			expect(QUICK_TILES[key].icon).toMatch(/^ti ti-/);
			expect(QUICK_TILES[key].name().length).toBeGreaterThan(0);
		}
		expect(QUICK_DEFAULT).toEqual(['darkMode', 'soundOn', 'push', 'realtime', 'animation', 'dsMedia', 'boldFont', 'renoteConfirm']);
		expect(QUICK_DEFAULT.every(key => key in QUICK_TILES)).toBe(true);
	});

	test('candidates exclude federated, confirm, caution and non-switch', () => {
		expect(isQuickCandidate(fake({}))).toBe(true);
		expect(isQuickCandidate(fake({ federated: { patch: () => ({}) } }))).toBe(false);
		expect(isQuickCandidate(fake({ confirm: async () => true }))).toBe(false);
		expect(isQuickCandidate(fake({ caution: ['x'] }))).toBe(false);
		expect(isQuickCandidate(fake({ kind: 'segment' }))).toBe(false);
		expect(isQuickCandidate(fake({ store: null }))).toBe(false);
		expect(isQuickCandidate(fake({ kind: 'segment', quick: { on: 'a', off: 'b' } }))).toBe(true);
	});

	test('darkMode reads and flips through quick', () => {
		const dark = (value: string) => ({ ...def('darkMode'), store: { ...def('darkMode').store!, get: () => value } });
		expect(quickValue(dark('dark'))).toBe(true);
		expect(quickNext(dark('dark'))).toBe('light');
		for (const value of ['light', 'auto']) {
			expect(quickValue(dark(value))).toBe(false);
			expect(quickNext(dark(value))).toBe('dark');
		}
		const on = fake({ store: { get: () => true } as never });
		expect([quickValue(on), quickNext(on)]).toEqual([true, false]);
	});
});
