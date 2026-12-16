/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type * as Redis from 'ioredis';
import { ConcrntProofStore, PROOF_TTL } from '@/core/hata-concrnt-signin/proof.js';
import {
	concrntSigninOrigin,
	sanitizeConcrntDomain,
	sanitizeConcrntName,
	sanitizeReturnTo,
} from '@/core/hata-concrnt-signin/text.js';
import { FakeRedis } from './helpers/fake-redis.js';

describe('ConcrntProofStore', () => {
	let fake: FakeRedis;
	let store: ConcrntProofStore;
	const identity = { ccid: 'con1abc', name: 'ふゆ', domain: 'concrnt.example' };

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-16T00:00:00Z'));
		fake = new FakeRedis();
		store = new ConcrntProofStore(fake as unknown as Redis.Redis);
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	test('token を渡さないと、32 バイトの乱数（base64url）になる。expiresAt は UNIX 秒', async () => {
		const a = await store.issue('identity', identity);
		const b = await store.issue('identity', identity);
		expect(a.proofToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(a.proofToken).not.toBe(b.proofToken);
		expect(a.expiresAt).toBe(Math.floor(Date.now() / 1000) + 3600);
	});

	test('種類ごとの期限が決まっている', () => {
		expect(PROOF_TTL).toEqual({ 'second-factor': 300, 'identity': 3600, 'elsewhere': 300, 'move': 300 });
	});

	test('違う種類では読めない', async () => {
		const { proofToken } = await store.issue('identity', identity);
		expect(await store.read('second-factor', proofToken)).toBeNull();
		expect(await store.read('identity', proofToken)).toEqual(identity);
		expect(await store.read('identity', proofToken)).toEqual(identity);
	});

	test('consume は 1 回だけ。同時に 2 つ呼んでも 1 つだけが値を得る', async () => {
		const { proofToken } = await store.issue('elsewhere', { userId: 'u1', ccid: 'c1' });
		const [a, b] = await Promise.all([store.consume('elsewhere', proofToken), store.consume('elsewhere', proofToken)]);
		expect([a, b].filter(v => v != null)).toHaveLength(1);
		expect(await store.consume('elsewhere', proofToken)).toBeNull();
	});

	test('期限を過ぎると読めない', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		vi.advanceTimersByTime(299_000);
		expect(await store.read('second-factor', proofToken)).not.toBeNull();
		vi.advanceTimersByTime(2_000);
		expect(await store.read('second-factor', proofToken)).toBeNull();
	});

	test('fail は 4 回では残り、5 回目で失効する', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		for (let i = 0; i < 4; i++) expect(await store.fail(proofToken)).toEqual({ expired: false });
		expect(await store.read('second-factor', proofToken)).not.toBeNull();
		expect(await store.fail(proofToken)).toEqual({ expired: true });
		expect(await store.read('second-factor', proofToken)).toBeNull();
		expect(await store.consume('second-factor', proofToken)).toBeNull();
	});

	test('fail を同時に 5 つ送っても、数は失われない', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		const results = await Promise.all(Array.from({ length: 5 }, () => store.fail(proofToken)));
		expect(results.filter(r => r.expired)).toHaveLength(1);
		expect(await store.read('second-factor', proofToken)).toBeNull();
	});

	test('数えた鍵には、必ず期限が付く', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		await store.fail(proofToken);
		const failKeys = Object.keys(fake.dump()).filter(k => k.includes('proof-fail'));
		expect(failKeys).toHaveLength(1);
		const left = fake.expiresInMs(failKeys[0]);
		expect(left).not.toBeNull();
		expect(left).toBeGreaterThanOrEqual(3_600_000 - 1000);
	});

	test('出していない券への fail で、鍵を作らない', async () => {
		expect(await store.fail('nothing-issued')).toEqual({ expired: true });
		expect(fake.dump()).toEqual({});
	});

	test('同じ token で 2 回 issue しても、値も失敗の数も、期限も戻らない', async () => {
		const first = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		await store.fail('fixed-token');
		await store.fail('fixed-token');
		vi.advanceTimersByTime(100_000);
		const second = await store.issue('second-factor', { userId: 'u2', ccid: 'c2' }, 'fixed-token');
		expect(second.proofToken).toBe('fixed-token');
		expect(second.expiresAt).toBe(first.expiresAt);
		expect(await store.read('second-factor', 'fixed-token')).toEqual({ userId: 'u1', ccid: 'c1' });
		// 残りは 3 回で失効する（数は 2 のまま）
		expect(await store.fail('fixed-token')).toEqual({ expired: false });
		expect(await store.fail('fixed-token')).toEqual({ expired: false });
		expect(await store.fail('fixed-token')).toEqual({ expired: true });
	});

	test('5 回で失効したあと、同じ token で issue しても生き返らない', async () => {
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		for (let i = 0; i < 5; i++) await store.fail('fixed-token');
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
		expect(await store.consume('second-factor', 'fixed-token')).toBeNull();
		// 元の券が生きられた間（最長 1 時間）は、そのまま
		vi.advanceTimersByTime(3_500_000);
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
	});

	test('失効の判断と書き込みが競っても、読めない', async () => {
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		for (let i = 0; i < 4; i++) await store.fail('fixed-token');
		await Promise.all([
			store.fail('fixed-token'),
			store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token'),
		]);
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
	});

	test('Redis の鍵と値のどこにも、生の proofToken が無い。あるのは SHA-256 だけ', async () => {
		const { proofToken } = await store.issue('identity', identity);
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'raw-token-xyz');
		await store.fail('raw-token-xyz');
		const hash = createHash('sha256').update(proofToken).digest('hex');
		const dump = fake.dump();
		const text = JSON.stringify(dump);
		expect(text).not.toContain(proofToken);
		expect(text).not.toContain('raw-token-xyz');
		expect(Object.keys(dump).some(k => k.endsWith(`proof:identity:${hash}`))).toBe(true);
	});

	test('おかしな入力でも、例外にならない', async () => {
		const bad: unknown[] = ['', 'a'.repeat(100_000), undefined, null, 42, {}, ['x']];
		for (const v of bad) {
			expect(await store.read('identity', v as string)).toBeNull();
			expect(await store.consume('identity', v as string)).toBeNull();
			await expect(store.fail(v as string)).resolves.toEqual({ expired: true });
		}
		expect(await store.read('nope' as 'identity', 'x')).toBeNull();
		expect(fake.dump()).toEqual({});
	});

	test('壊れた値が入っていても、例外にならない', async () => {
		const { proofToken } = await store.issue('identity', identity);
		const key = Object.keys(fake.dump())[0];
		await fake.set(key, '{not json');
		expect(await store.read('identity', proofToken)).toBeNull();
	});
});

describe('sanitizeConcrntName', () => {
	test('制御文字と文字方向の制御文字を除く', () => {
		expect(sanitizeConcrntName('ふゆ‮gnp\u0000')).toBe('ふゆgnp');
		expect(sanitizeConcrntName('a؜b‎c‏d⁦e⁩f\u0085g\u007Fh')).toBe('abcdefgh');
	});
	test('空なら null、文字列以外も null', () => {
		expect(sanitizeConcrntName('  ')).toBeNull();
		expect(sanitizeConcrntName('\u0000‮')).toBeNull();
		expect(sanitizeConcrntName(undefined)).toBeNull();
		expect(sanitizeConcrntName(42)).toBeNull();
	});
	test('128 文字まで。サロゲートペアを割らない', () => {
		expect(Array.from(sanitizeConcrntName('あ'.repeat(200))!)).toHaveLength(128);
		const cut = sanitizeConcrntName('😀'.repeat(200))!;
		expect(Array.from(cut)).toHaveLength(128);
		expect(cut).toBe('😀'.repeat(128));
	});
	test('前後の空白を落とす', () => {
		expect(sanitizeConcrntName('  ふゆ  ')).toBe('ふゆ');
	});
});

describe('sanitizeConcrntDomain', () => {
	test('小文字にして、ポートも許す', () => {
		expect(sanitizeConcrntDomain('Concrnt.Example:8443')).toBe('concrnt.example:8443');
		expect(sanitizeConcrntDomain('localhost')).toBe('localhost');
	});
	test('ホスト名の形でなければ null', () => {
		for (const v of ['a b', 'https://x', 'x/y', '', '-a.example', 'a..b', 'a.example:', 'a@b', 'a.example:123456', undefined, 1]) {
			expect(sanitizeConcrntDomain(v)).toBeNull();
		}
	});
	test('256 文字を超えたら null', () => {
		expect(sanitizeConcrntDomain(`${'a'.repeat(60)}.`.repeat(5) + 'com')).toBeNull();
	});
});

describe('sanitizeReturnTo', () => {
	test('自分のサイトのパスはそのまま', () => {
		expect(sanitizeReturnTo('/notes/1?a=b#c')).toBe('/notes/1?a=b#c');
		expect(sanitizeReturnTo('/')).toBe('/');
	});
	test('合わなければ /', () => {
		for (const v of ['//evil.example', '/\\evil.example', 'https://evil.example', '/a\nb', '/a\tb', `/${'a'.repeat(1024)}`, undefined, '', 'notes', 5]) {
			expect(sanitizeReturnTo(v)).toBe('/');
		}
	});
	test('ちょうど 1024 文字は通る', () => {
		const v = `/${'a'.repeat(1023)}`;
		expect(sanitizeReturnTo(v)).toBe(v);
	});
});

describe('concrntSigninOrigin', () => {
	test('https と、手元の http だけ', () => {
		expect(concrntSigninOrigin('https://a.example/')).toBe('https://a.example');
		expect(concrntSigninOrigin('http://localhost:3000')).toBe('http://localhost:3000');
		expect(concrntSigninOrigin('http://127.0.0.1:3000/x')).toBe('http://127.0.0.1:3000');
	});
	test('ほかは null', () => {
		expect(concrntSigninOrigin('http://a.example')).toBeNull();
		expect(concrntSigninOrigin('not a url')).toBeNull();
		expect(concrntSigninOrigin('ftp://a.example')).toBeNull();
	});
});
