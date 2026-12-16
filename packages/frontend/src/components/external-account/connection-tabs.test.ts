/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { describe, expect, test } from 'vitest';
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
