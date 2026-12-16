/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { forgetBrowserToken, rememberBrowserToken, takeBrowserToken } from './browser-token.js';

// 旗鯖fork: 開始したブラウザを確かめるための browserToken の置き場。
const NOW = 1_800_000_000;
const uri = (n: string) => `concrnt-auth://fragment/hata.example/signin/concrnt?n=${n}`;

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	localStorage.clear();
});

describe('browser-token', () => {
	test('置いて取ると 1 回目は値、2 回目は null（読んで消す）', () => {
		vi.useFakeTimers({ now: NOW * 1000 });
		rememberBrowserToken(uri('abc'), 'tok-1', NOW + 300);
		expect(takeBrowserToken('abc')).toBe('tok-1');
		expect(takeBrowserToken('abc')).toBeNull();
	});

	test('期限が過ぎたものは取れず、ほかの期限切れの鍵も掃除する', () => {
		vi.useFakeTimers({ now: NOW * 1000 });
		rememberBrowserToken(uri('old'), 'tok-old', NOW + 10);
		vi.setSystemTime((NOW + 20) * 1000);
		rememberBrowserToken(uri('new'), 'tok-new', NOW + 320);
		expect(Object.keys(localStorage).filter(k => k.startsWith('hata:concrnt-signin:'))).toEqual(['hata:concrnt-signin:new']);
		expect(takeBrowserToken('old')).toBeNull();
		expect(takeBrowserToken('new')).toBe('tok-new');
	});

	test('forget は、その URI の値だけを消す', () => {
		vi.useFakeTimers({ now: NOW * 1000 });
		rememberBrowserToken(uri('abc'), 'tok-1', NOW + 300);
		rememberBrowserToken(uri('def'), 'tok-2', NOW + 300);
		forgetBrowserToken(uri('abc'));
		expect(takeBrowserToken('abc')).toBeNull();
		expect(takeBrowserToken('def')).toBe('tok-2');
		expect(() => forgetBrowserToken('not a uri')).not.toThrow();
	});

	test('n が無い URI や知らない nonce は何も置かず null', () => {
		rememberBrowserToken('concrnt-auth://fragment/hata.example/signin/concrnt', 'tok', NOW + 300);
		expect(Object.keys(localStorage)).toEqual([]);
		expect(takeBrowserToken('nothing')).toBeNull();
	});

	test('localStorage が使えなくても例外を投げ返さない', () => {
		const deny = () => { throw new DOMException('denied', 'SecurityError'); };
		vi.stubGlobal('localStorage', { getItem: deny, setItem: deny, removeItem: deny, key: deny, get length(): number { return deny(); } });
		expect(() => rememberBrowserToken(uri('abc'), 'tok', NOW + 300)).not.toThrow();
		expect(takeBrowserToken('abc')).toBeNull();
		vi.unstubAllGlobals();
	});

	test('値をログに出さない', () => {
		const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}));
		vi.stubGlobal('localStorage', { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => {}, key: () => null, length: 0 });
		rememberBrowserToken(uri('abc'), 'SECRET-TOKEN', NOW + 300);
		takeBrowserToken('abc');
		expect(spies.flatMap(s => s.mock.calls).flat().join(' ')).not.toContain('SECRET-TOKEN');
		vi.unstubAllGlobals();
	});

	test.each([
		['進んでいる', NOW - 600 + 300],
		['遅れている', NOW + 600 + 300],
	])('端末の時計が 10 分%sときは、置いた時刻から 300 秒だけ有効', (_name, exp) => {
		vi.useFakeTimers({ now: NOW * 1000 });
		rememberBrowserToken(uri('abc'), 'tok-1', exp);
		vi.setSystemTime((NOW + 290) * 1000);
		expect(takeBrowserToken('abc')).toBe('tok-1');
		rememberBrowserToken(uri('def'), 'tok-2', exp);
		vi.setSystemTime((NOW + 290 + 301) * 1000);
		expect(takeBrowserToken('def')).toBeNull();
	});
});
