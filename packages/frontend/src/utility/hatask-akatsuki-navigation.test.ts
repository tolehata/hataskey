/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { HATASK_AKATSUKI_SHORTCUTS, normalizeHataskAkatsukiMobileTabs, normalizeHataskAkatsukiShortcut } from './hatask-akatsuki-navigation.js';
import type { HataskAkatsukiTab } from '@/components/hatask/hatask-akatsuki-types.js';

describe('暁の下部ナビゲーション設定', () => {
	test('既定はホーム・ショートカット・Hatask・Appsで、不正なショートカットはToDoになる', () => {
		expect(normalizeHataskAkatsukiMobileTabs(undefined)).toEqual(['home', 'todo', 'hataskapps', 'apps']);
		expect(normalizeHataskAkatsukiMobileTabs(undefined, 'meal')).toEqual(['home', 'meal', 'hataskapps', 'apps']);
		expect(normalizeHataskAkatsukiShortcut('games')).toBe('todo');
		expect(normalizeHataskAkatsukiShortcut('home')).toBe('todo');
		expect(normalizeHataskAkatsukiShortcut('eye')).toBe('todo');
		expect(normalizeHataskAkatsukiShortcut('ranking')).toBe('ranking');
	});

	test.each([
		{ saved: ['apps', 'eye', 'home', 'hataskapps'], shortcut: 'eye', expected: ['apps', 'todo', 'home', 'hataskapps'] },
		{ saved: ['todo', 'hataskapps', 'eye', 'home'], shortcut: 'todo', expected: ['todo', 'hataskapps', 'cal', 'home'] },
		{ saved: ['eye', 'mood', 'home', 'cal'], shortcut: 'mood', expected: ['hataskapps', 'mood', 'home', 'cal'] },
		{ saved: ['home', 'eye', 'hataskapps', 'apps'], shortcut: 'meal', expected: ['home', 'meal', 'hataskapps', 'apps'] },
	])('旧EYE枠だけを利用可能な項目へ置き換え、他の順序と保存値を保つ: $saved', ({ saved, shortcut, expected }) => {
		const before = [...saved];
		Object.freeze(saved);
		const result = normalizeHataskAkatsukiMobileTabs(saved, shortcut);
		expect(result).toEqual(expected);
		expect(result).not.toContain('eye');
		expect(new Set(result).size).toBe(4);
		expect(saved).toEqual(before);
		expect(normalizeHataskAkatsukiMobileTabs(result, shortcut)).toEqual(result);
	});

	test('EYEショートカットだけが残った設定も重複のない既定表示になる', () => {
		expect(HATASK_AKATSUKI_SHORTCUTS).not.toContain('eye');
		expect(normalizeHataskAkatsukiMobileTabs(undefined, 'eye')).toEqual(['home', 'todo', 'hataskapps', 'apps']);
	});

	test.each([
		null, 'home', [], ['home'], ['home', 'todo', 'todo', 'apps'], ['cal', 'todo', 'mood', 'meal'],
		['home', 'todo', 'games', 'apps'], ['home', 'todo', 'mood', 'meal', 'apps'],
	].map(value => ({ value })))('壊れた4枠は表示用の既定へ戻すが入力を変更しない: $value', ({ value }) => {
		const before = JSON.stringify(value);
		expect(normalizeHataskAkatsukiMobileTabs(value, 'garden')).toEqual(['home', 'garden', 'hataskapps', 'apps']);
		expect(JSON.stringify(value)).toBe(before);
	});

	test('保存済みの順序とホームの位置を保ち、同じ配列を返さない', () => {
		const saved = Object.freeze(['apps', 'mood', 'home', 'hataskapps']);
		const result = normalizeHataskAkatsukiMobileTabs(saved, 'meal');
		expect(result).toEqual(saved);
		expect(result).not.toBe(saved);
	});

	test('支援情報を任意枠に選べ、支援情報を含む並び順も変更しない', () => {
		const saved = Object.freeze<HataskAkatsukiTab[]>(['apps', 'mood', 'home', 'hataskapps']);
		expect(HATASK_AKATSUKI_SHORTCUTS.indexOf('support') + 1).toBe(HATASK_AKATSUKI_SHORTCUTS.indexOf('ranking'));
		expect(normalizeHataskAkatsukiShortcut('support')).toBe('support');
		expect(normalizeHataskAkatsukiMobileTabs(saved)).toEqual(saved);
		const changed = Object.freeze<HataskAkatsukiTab[]>(['apps', 'support', 'home', 'hataskapps']);
		expect(normalizeHataskAkatsukiMobileTabs(changed)).toEqual(changed);
	});

	test.each([
		{ saved: ['home', 'todo', 'mood', 'apps'], expected: ['home', 'todo', 'mood', 'hataskapps'] },
		{ saved: ['apps', 'mood', 'home', 'cal'], expected: ['apps', 'mood', 'home', 'hataskapps'] },
		{ saved: ['apps', 'mood', 'cal', 'home'], expected: ['apps', 'mood', 'hataskapps', 'home'] },
	])('Hatask Appがない旧設定は末尾の非ホーム枠だけを表示用に修復する: $saved', ({ saved, expected }) => {
		const before = [...saved];
		Object.freeze(saved);
		const result = normalizeHataskAkatsukiMobileTabs(saved, 'eye');
		expect(result).toEqual(expected);
		expect(result).not.toBe(saved);
		expect(saved).toEqual(before);
		expect(normalizeHataskAkatsukiMobileTabs(result)).toEqual(result);
	});
});
