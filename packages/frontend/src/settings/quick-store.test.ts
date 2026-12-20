/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';

const saved = { settingsQuickToggles: ref<string[] | null>(null), settingsRecent: ref<string[]>([]) };
const hidden = new Set<string>();
vi.mock('@/store.js', () => ({ store: { r: saved, set: (key: keyof typeof saved, value: never) => { saved[key].value = value; } } }));
vi.mock('./catalog.js', () => {
	const keys = ['darkMode', 'soundOn', 'push', 'realtime', 'animation', 'dsMedia', 'boldFont', 'renoteConfirm', 'alwaysCw', 'blur', 'swipe', 'haptic', 'keepOn', 'hourly', 'grouped', 'fRenote'];
	return {
		settingDefs: new Map(keys.map(key => [key, { key, kind: 'switch', store: { get: () => false } }])),
		isSettingShown: (def: { key: string }) => !hidden.has(def.key),
	};
});

const { quickKeys, addQuick, removeQuick, moveQuick } = await import('./quick-store.js');
const { QUICK_DEFAULT } = await import('./quick.js');

beforeEach(() => {
	saved.settingsQuickToggles.value = null;
	hidden.clear();
});

describe('簡易トグルの並び', () => {
	test("defaults to the mock's eight", () => {
		expect(quickKeys()).toEqual([...QUICK_DEFAULT]);
	});

	test('stops at eight and keeps one', () => {
		addQuick('blur');
		expect(quickKeys()).toHaveLength(8);
		expect(quickKeys()).not.toContain('blur');
		for (const key of QUICK_DEFAULT) removeQuick(key);
		expect(quickKeys()).toEqual(['renoteConfirm']);
		addQuick('blur');
		addQuick('blur');
		expect(quickKeys()).toEqual(['renoteConfirm', 'blur']);
	});

	test('hidden keys are skipped, not dropped', () => {
		hidden.add('push');
		expect(quickKeys()).not.toContain('push');
		expect(quickKeys()).toHaveLength(7);
		// 見えている 7 個に 1 個足せる。見えない push は保存に残る
		addQuick('blur');
		expect(quickKeys()).toHaveLength(8);
		expect(saved.settingsQuickToggles.value).toContain('push');
		moveQuick(0, 1);
		hidden.delete('push');
		expect(quickKeys().indexOf('push')).toBe(2);
		expect(quickKeys()).toHaveLength(8);
	});

	test('moves keep the saved order', () => {
		moveQuick(0, 2);
		expect(quickKeys().slice(0, 3)).toEqual(['soundOn', 'push', 'darkMode']);
		moveQuick(2, 0);
		expect(quickKeys()).toEqual([...QUICK_DEFAULT]);
	});
});
