/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { describe, expect, test } from 'vitest';
import * as connectionTabs from './connection-tabs.js';
import { resolveConnectionService, resolveConnectionTab } from './connection-tabs.js';

// 旗鯖fork: 外部アカウント連携の設定のタブと連携先を URL の値から決める。
describe('resolveConnectionTab', () => {
	const now = ['account', 'display', 'notifications', 'data'] as const;

	test('keeps a value that is available', () => {
		expect(resolveConnectionTab('data', now)).toBe('data');
	});

	test('falls back to account for a tab that is not available yet', () => {
		expect(resolveConnectionTab('login', now)).toBe('account');
	});

	test('falls back to account when unspecified', () => {
		expect(resolveConnectionTab(undefined, now)).toBe('account');
	});

	test('does not trust prototype keys', () => {
		expect(resolveConnectionTab('__proto__', now)).toBe('account');
		expect(resolveConnectionTab('constructor', now)).toBe('account');
	});
});

describe('resolveConnectionService', () => {
	test('accepts the two services', () => {
		expect(resolveConnectionService('concrnt')).toBe('concrnt');
		expect(resolveConnectionService('misskey')).toBe('misskey');
	});

	test('rejects anything else', () => {
		expect(resolveConnectionService('x')).toBeNull();
		expect(resolveConnectionService(undefined)).toBeNull();
		expect(resolveConnectionService('__proto__')).toBeNull();
	});
});

// 設定の検索の結果を選んだとき、そのタブにしか無いカードは、タブまで開いて見せる。
describe('connectionTabForSource', () => {
	test.each([
		['src/components/external-account/SigninConnection.vue', 'login'],
		['src/components/external-account/MisskeyConnection.vue', null],
		[undefined, null],
	])('%s opens %s', (sourceFile, tab) => {
		expect(connectionTabs.connectionTabForSource(sourceFile)).toBe(tab);
	});
});
