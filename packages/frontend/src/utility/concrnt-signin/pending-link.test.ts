/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { bindPendingLink, clearPendingLink, readPendingLink, savePendingLink } from './pending-link.js';

// 旗鯖fork: 未連携の画面から「アカウントを持っている」で進んだときの、連携の引き継ぎ。
const NOW = 1_800_000_000;
const KEY = 'hata:concrnt-signin:pending-link';
const proof = { proofToken: 'proof-secret', proofExpiresAt: NOW + 3600, ccid: 'con1abc', name: 'ふゆ', domain: 'concrnt.example', receivedAt: NOW * 1000 };

beforeEach(() => { vi.useFakeTimers({ now: NOW * 1000 }); });
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	sessionStorage.clear();
});

describe('pending-link', () => {
	test('持ち主を決める前は読めず、決めた本人だけが読める', () => {
		expect(savePendingLink(proof)).toBe(true);
		expect(readPendingLink('a')).toBeNull();
		bindPendingLink('a');
		expect(readPendingLink('b')).toBeNull();
		expect(readPendingLink('a')).toEqual(proof);
	});

	test('保存し直すと、前の持ち主は読めない', () => {
		savePendingLink(proof);
		bindPendingLink('a');
		savePendingLink({ ...proof, ccid: 'con1other' });
		expect(readPendingLink('a')).toBeNull();
	});

	// 端末の時計のずれ（秒）。proofExpiresAt はサーバーの時計で、receivedAt は端末の時計
	test.each([0, 7200, -7200])('受け取ったときから数える。期限の前は読め、過ぎたら本人には期限切れと伝えて消す（時計のずれ %i 秒）', skew => {
		const start = (NOW + skew) * 1000;
		vi.setSystemTime(start);
		const skewed = { ...proof, receivedAt: start };
		savePendingLink(skewed);
		bindPendingLink('a');
		vi.setSystemTime(start + 3500_000);
		expect(readPendingLink('a')).toEqual(skewed);
		vi.setSystemTime(start + 3600_000);
		expect(readPendingLink('a')).toBe('expired');
		expect(sessionStorage.getItem(KEY)).toBeNull();
		expect(readPendingLink('a')).toBeNull();
	});

	test.each([['b'], [null]])('持ち主（%s）でない人には、期限切れも知らせない。値は消す', owner => {
		savePendingLink(proof);
		if (owner != null) bindPendingLink(owner);
		vi.setSystemTime((NOW + 3600) * 1000);
		expect(readPendingLink('a')).toBeNull();
		expect(sessionStorage.getItem(KEY)).toBeNull();
	});

	test('clear で消える。保存がないときの bind は何も置かない', () => {
		savePendingLink(proof);
		clearPendingLink();
		expect(sessionStorage.getItem(KEY)).toBeNull();
		bindPendingLink('a');
		expect(sessionStorage.getItem(KEY)).toBeNull();
	});

	test.each(['{', 'null', '"x"', '{"userId":"a"}', '{"userId":"a","proof":{"proofToken":1}}', JSON.stringify({ userId: 'a', proof: { ...proof, receivedAt: undefined } })])('読めない値 %s は null で、鍵も消える', raw => {
		sessionStorage.setItem(KEY, raw);
		expect(readPendingLink('a')).toBeNull();
		expect(sessionStorage.getItem(KEY)).toBeNull();
	});

	test('余分な項目（status など）は保存しない', () => {
		savePendingLink({ ...proof, status: 'unlinked', returnTo: '/x' } as typeof proof);
		bindPendingLink('a');
		expect(readPendingLink('a')).toEqual(proof);
	});

	test('保存に失敗したら前の値も消し、あとの bind で古い ID を渡さない', () => {
		savePendingLink(proof);
		const real = sessionStorage;
		let full = true;
		vi.stubGlobal('sessionStorage', {
			getItem: (k: string) => real.getItem(k),
			removeItem: (k: string) => real.removeItem(k),
			setItem: (k: string, v: string) => { if (full) throw new DOMException('full', 'QuotaExceededError'); real.setItem(k, v); },
		});
		expect(savePendingLink({ ...proof, ccid: 'con1other' })).toBe(false);
		full = false;
		bindPendingLink('a');
		expect(readPendingLink('a')).toBeNull();
	});

	test('sessionStorage が例外を投げても投げ返さず、保存は false', () => {
		const deny = () => { throw new DOMException('denied', 'SecurityError'); };
		vi.stubGlobal('sessionStorage', { getItem: deny, setItem: deny, removeItem: deny });
		expect(savePendingLink(proof)).toBe(false);
		expect(() => bindPendingLink('a')).not.toThrow();
		expect(readPendingLink('a')).toBeNull();
		expect(() => clearPendingLink()).not.toThrow();
	});
});
