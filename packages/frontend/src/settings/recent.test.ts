/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';

const saved = { settingsQuickToggles: ref<string[] | null>(['darkMode']), settingsRecent: ref<string[]>([]) };
const hidden = new Set<string>();
vi.mock('@/store.js', () => ({ store: { r: saved, set: (key: keyof typeof saved, value: never) => { saved[key].value = value; } } }));
vi.mock('./catalog.js', () => {
	const keys = ['darkMode', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'themeMoved'];
	return {
		settingDefs: new Map(keys.map(key => [key, { key, kind: 'switch', store: { get: () => false } }])),
		isSettingShown: (def: { key: string }) => !hidden.has(def.key),
	};
});

const { recentKeys, recordRecent, clearRecent } = await import('./recent.js');

beforeEach(() => {
	saved.settingsRecent.value = [];
	hidden.clear();
});

describe('最近使用した設定', () => {
	test('newest first, no duplicates, eight at most', () => {
		for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'b']) recordRecent(key);
		expect(recentKeys()).toEqual(['b', 'i', 'h', 'g', 'f', 'e', 'd', 'c']);
	});

	test('quick and theme-move keys are not recorded', () => {
		recordRecent('darkMode');
		recordRecent('themeMoved');
		recordRecent('a');
		expect(recentKeys()).toEqual(['a']);
	});

	test('clear empties the list', () => {
		recordRecent('a');
		clearRecent();
		expect(recentKeys()).toEqual([]);
	});

	test('unknown keys are skipped', () => {
		saved.settingsRecent.value = ['gone', 'a', 'b'];
		hidden.add('b');
		expect(recentKeys()).toEqual(['a']);
		recordRecent('gone');
		expect(saved.settingsRecent.value).toEqual(['gone', 'a', 'b']);
	});
});
