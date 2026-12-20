/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../logic/prefs.js';
import { vStorage } from './prefs.js';

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

describe('vStorage', () => {
	test('stores under hataUiV: and never reads mock keys', () => {
		localStorage.setItem('campfire-mock:prefs', JSON.stringify({ floor: 2 }));
		expect(loadPrefs(vStorage).floor).toBe(3);
		savePrefs(vStorage, { ...DEFAULT_PREFS, floor: 2 });
		expect(Object.keys(localStorage).some(k => k.includes('hataUiV:') && k.includes('prefs'))).toBe(true);
		expect(loadPrefs(vStorage).floor).toBe(2);
		// モックの鍵は書き換えない
		expect(JSON.parse(localStorage.getItem('campfire-mock:prefs')!)).toEqual({ floor: 2 });
	});

	test('setItem / getItem / removeItem use the prefixed key', () => {
		vStorage.setItem('a', '1');
		expect(localStorage.getItem('hataUiV:a')).toBe('1');
		expect(localStorage.getItem('a')).toBeNull();
		expect(vStorage.getItem('a')).toBe('1');
		vStorage.removeItem('a');
		expect(localStorage.getItem('hataUiV:a')).toBeNull();
		expect(vStorage.getItem('a')).toBeNull();
	});
});
