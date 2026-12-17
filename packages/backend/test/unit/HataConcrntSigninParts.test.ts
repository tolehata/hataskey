/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AuthError, ConcrntAuth, MemoryStore } from '@concrnt/auth-client';
import type * as Redis from 'ioredis';
import { ConcrntProofStore, PROOF_TTL } from '@/core/hata-concrnt-signin/proof.js';
import { hideWriteError, RedisAuthStore } from '@/core/hata-concrnt-signin/store.js';
import {
	concrntSigninOrigin,
	sanitizeConcrntDomain,
	sanitizeConcrntName,
	sanitizeReturnTo,
} from '@/core/hata-concrnt-signin/text.js';
import { createFakeConcrntApp, tamperSignature } from './helpers/concrnt-fake-app.js';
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

	test('券を置けなかったときの例外に、中身（ccid など）を持たせない', async () => {
		fake.set = async (...args) => {
			throw Object.assign(new Error(`ERR ${args[1]}`), { command: { name: 'set', args } });
		};
		const error = await store.issue('identity', identity).then(() => null, e => e);
		expect(error).toBeInstanceOf(Error);
		expect(Object.keys(error)).toEqual([]);
		expect(`${error.message}${error.stack}`).not.toContain(identity.ccid);
	});

	test('種類ごとの期限が決まっている', () => {
		expect(PROOF_TTL).toEqual({ 'second-factor': 300, 'identity': 3600, 'elsewhere': 300, 'move': 300, 'link': 300 });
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

	// 確かめが外れた 1 回（read → attempt → 確かめ → fail の形）
	async function wrongGuess(token: string) {
		const a = await store.attempt(token);
		expect(a.allowed).toBe(true);
		return await store.fail(token);
	}

	test('外れが 4 回までは残り、5 回目で失効する', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		for (let i = 0; i < 4; i++) expect(await wrongGuess(proofToken)).toEqual({ expired: false });
		expect(await store.read('second-factor', proofToken)).not.toBeNull();
		expect(await wrongGuess(proofToken)).toEqual({ expired: true });
		expect(await store.read('second-factor', proofToken)).toBeNull();
		expect(await store.consume('second-factor', proofToken)).toBeNull();
		expect(await store.attempt(proofToken)).toEqual({ allowed: false });
	});

	test('4 回外れたあとの 5 回目が合っていれば、通る', async () => {
		const data = { userId: 'u1', ccid: 'c1' };
		const { proofToken } = await store.issue('second-factor', data);
		for (let i = 0; i < 4; i++) await wrongGuess(proofToken);
		expect(await store.attempt(proofToken)).toEqual({ allowed: true });
		expect(await store.consume('second-factor', proofToken)).toEqual(data);
		expect(await store.consume('second-factor', proofToken)).toBeNull();
	});

	test('使い終えた second-factor の券は、同じ token で issue しても生き返らない', async () => {
		const data = { userId: 'u1', ccid: 'c1' };
		await store.issue('second-factor', data, 'fixed-token');
		expect(await store.consume('second-factor', 'fixed-token')).toEqual(data);
		const again = await store.issue('second-factor', data, 'fixed-token');
		expect(again.expiresAt).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
		expect(await store.attempt('fixed-token')).toEqual({ allowed: false });
		expect(await store.consume('second-factor', 'fixed-token')).toBeNull();
	});

	test('second-factor の consume と issue が競って券の鍵が置かれても、使えない', async () => {
		const data = { userId: 'u1', ccid: 'c1' };
		await store.issue('second-factor', data, 'fixed-token');
		const original = fake.set.bind(fake);
		let consumed: unknown = null;
		vi.spyOn(fake, 'set').mockImplementation(async (key: string, value: string, ...rest: (string | number)[]) => {
			// issue が失効を確かめたあと、置く直前に、券が使われる
			if (consumed == null && key.includes(':proof:second-factor:')) consumed = await store.consume('second-factor', 'fixed-token');
			return await original(key, value, ...rest);
		});
		await store.issue('second-factor', data, 'fixed-token');
		expect(consumed).toEqual(data);
		expect(Object.keys(fake.dump()).some(k => k.includes(':proof:second-factor:'))).toBe(true);
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
		expect(await store.consume('second-factor', 'fixed-token')).toBeNull();
	});

	test('second-factor として consume しても、無い券には印を置かず、同じ token のほかの種類の券も失効させない', async () => {
		expect(await store.consume('second-factor', 'fixed-token')).toBeNull();
		expect(fake.dump()).toEqual({});
		await store.issue('identity', identity, 'fixed-token');
		expect(await store.consume('second-factor', 'fixed-token')).toBeNull();
		expect(await store.read('identity', 'fixed-token')).toEqual(identity);
	});

	test('identity の券は、使い終えても同じ token で出し直せる（今までどおり）', async () => {
		await store.issue('identity', identity, 'fixed-token');
		expect(await store.consume('identity', 'fixed-token')).toEqual(identity);
		await store.issue('identity', identity, 'fixed-token');
		expect(await store.read('identity', 'fixed-token')).toEqual(identity);
	});

	test('second-factor の consume の EXEC の結果がおかしいときは、通さない', async () => {
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		const value = JSON.stringify({ userId: 'u1', ccid: 'c1' });
		for (const result of [null, [], [[new Error('x'), null], [null, value]], [[null, null], [null, value]], [[null, 'OK'], [new Error('x'), null]]]) {
			const chain = { set: () => chain, getdel: () => chain, exec: async () => result };
			vi.spyOn(fake, 'multi').mockImplementationOnce((() => chain) as never);
			expect(await store.consume('second-factor', 'fixed-token')).toBeNull();
		}
	});

	test('同時に 20 来ても、許すのはちょうど 5 つ', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		const results = await Promise.all(Array.from({ length: 20 }, () => store.attempt(proofToken)));
		expect(results.filter(r => r.allowed)).toHaveLength(5);
		expect(results.filter(r => !r.allowed)).toHaveLength(15);
		// 6 回目以降は、あとからも許さない
		expect(await store.attempt(proofToken)).toEqual({ allowed: false });
	});

	test('外れの fail を同時に 5 つ送っても、使い切って失効する', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		const results = await Promise.all(Array.from({ length: 5 }, () => wrongGuess(proofToken)));
		expect(results.some(r => r.expired)).toBe(true);
		expect(await store.read('second-factor', proofToken)).toBeNull();
	});

	test('数えた鍵には、必ず期限が付く', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		await store.attempt(proofToken);
		const keys = Object.keys(fake.dump()).filter(k => k.includes('proof-attempt'));
		expect(keys).toHaveLength(1);
		const left = fake.expiresInMs(keys[0]);
		expect(left).not.toBeNull();
		expect(left).toBeGreaterThanOrEqual(3_600_000 - 1000);
	});

	test('出していない・使用済みの券への attempt と fail は、鍵を作らない', async () => {
		expect(await store.attempt('nothing-issued')).toEqual({ allowed: false });
		expect(await store.fail('nothing-issued')).toEqual({ expired: true });
		const { proofToken } = await store.issue('identity', identity);
		await store.consume('identity', proofToken);
		const before = fake.dump();
		expect(await store.attempt(proofToken)).toEqual({ allowed: false });
		expect(fake.dump()).toEqual(before);
		expect(fake.dump()).toEqual({});
	});

	test('同じ token で 2 回 issue しても、値も数も、期限も戻らない', async () => {
		const first = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		await wrongGuess('fixed-token');
		await wrongGuess('fixed-token');
		vi.advanceTimersByTime(100_000);
		const second = await store.issue('second-factor', { userId: 'u2', ccid: 'c2' }, 'fixed-token');
		expect(second.proofToken).toBe('fixed-token');
		expect(second.expiresAt).toBe(first.expiresAt);
		expect(await store.read('second-factor', 'fixed-token')).toEqual({ userId: 'u1', ccid: 'c1' });
		// 残りは 3 回（数は 2 のまま）
		expect(await wrongGuess('fixed-token')).toEqual({ expired: false });
		expect(await wrongGuess('fixed-token')).toEqual({ expired: false });
		expect(await wrongGuess('fixed-token')).toEqual({ expired: true });
	});

	test('期限の最後の 0.5 秒に issue し直しても、例外にならず本当の残りを返す', async () => {
		const first = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		vi.advanceTimersByTime(299_700);
		const again = await store.issue('second-factor', { userId: 'u2', ccid: 'c2' }, 'fixed-token');
		expect(again.expiresAt).toBe(first.expiresAt);
		expect(await store.read('second-factor', 'fixed-token')).toEqual({ userId: 'u1', ccid: 'c1' });
	});

	test('出し直しで返す expiresAt は、本当の期限より後にならない（1 秒に満たない端数は切り捨てる）', async () => {
		vi.setSystemTime(new Date('2026-12-16T00:00:00.700Z'));
		const realExpiry = Date.now() + 300_000;
		const first = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		vi.advanceTimersByTime(1_000);
		const again = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		expect(again.expiresAt * 1000).toBeLessThanOrEqual(realExpiry);
		expect(again.expiresAt).toBe(first.expiresAt);
	});

	test('Redis の応答が遅れても、返す expiresAt は本当の期限より後にならない', async () => {
		vi.setSystemTime(new Date('2026-12-16T00:00:00.700Z'));
		const realExpiry = Date.now() + 300_000;
		// 命令が効いてから応答が届くまでに、500 ミリ秒かかる
		const set = fake.set.bind(fake);
		const pttl = fake.pttl.bind(fake);
		vi.spyOn(fake, 'set').mockImplementation(async (...args: Parameters<FakeRedis['set']>) => {
			const res = await set(...args);
			vi.advanceTimersByTime(500);
			return res;
		});
		vi.spyOn(fake, 'pttl').mockImplementation(async (key: string) => {
			const res = await pttl(key);
			vi.advanceTimersByTime(500);
			return res;
		});
		const first = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		expect(first.expiresAt * 1000).toBeLessThanOrEqual(realExpiry);
		const again = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		expect(again.expiresAt * 1000).toBeLessThanOrEqual(realExpiry);
	});

	test('失効の印は、いちばん長い identity の券の期限が来ても残っている（300 秒の余裕）', async () => {
		await store.issue('identity', identity, 'fixed-token');
		for (let i = 0; i < 5; i++) await wrongGuess('fixed-token');
		const dead = () => Object.keys(fake.dump()).filter(k => k.includes(':proof-dead:'));
		expect(dead()).toHaveLength(1);
		expect(fake.expiresInMs(dead()[0])).toBe((3600 + 300) * 1000);
		vi.advanceTimersByTime(3_600_000);
		expect(dead()).toHaveLength(1);
		await store.issue('identity', identity, 'fixed-token');
		expect(await store.read('identity', 'fixed-token')).toBeNull();
		vi.advanceTimersByTime(300_000);
		expect(dead()).toHaveLength(0);
	});

	test('失効のあとに遅れて置かれた identity の券は、その期限が来るまで読めない', async () => {
		await store.issue('identity', identity, 'fixed-token');
		for (let i = 0; i < 4; i++) await wrongGuess('fixed-token');
		await store.attempt('fixed-token');
		const original = fake.set.bind(fake);
		let hooked = false;
		vi.spyOn(fake, 'set').mockImplementation(async (key: string, value: string, ...rest: (string | number)[]) => {
			if (!hooked && key.includes(':proof:identity:')) {
				hooked = true;
				// 失効の印が置かれてから、10 秒遅れて issue の SET が届く
				expect(await store.fail('fixed-token')).toEqual({ expired: true });
				vi.advanceTimersByTime(10_000);
			}
			return await original(key, value, ...rest);
		});
		await store.issue('identity', identity, 'fixed-token');
		expect(hooked).toBe(true);
		// 印を置いてから 3605 秒。券の鍵はまだ生きている
		vi.advanceTimersByTime(3_595_000);
		expect(Object.keys(fake.dump()).some(k => k.includes(':proof:identity:'))).toBe(true);
		expect(await store.read('identity', 'fixed-token')).toBeNull();
		expect(await store.consume('identity', 'fixed-token')).toBeNull();
	});

	test('5 回で失効したあと、同じ token で issue しても生き返らない。expiresAt は先の時刻ではない', async () => {
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		for (let i = 0; i < 5; i++) await wrongGuess('fixed-token').catch(() => null);
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
		const again = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		expect(again.expiresAt).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
		expect(await store.consume('second-factor', 'fixed-token')).toBeNull();
		// 元の券が生きられた間（最長 1 時間）は、そのまま
		vi.advanceTimersByTime(3_500_000);
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
	});

	// 失効の直前に始まった issue が、失効のあとに書き込む順を作る
	// （issue が失効の確かめを済ませたあと、置く直前に fail が券を消して印を置く）
	async function raceIssueWithExpiry() {
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'fixed-token');
		for (let i = 0; i < 4; i++) await wrongGuess('fixed-token');
		expect(await store.attempt('fixed-token')).toEqual({ allowed: true });
		const original = fake.set.bind(fake);
		let hooked = false;
		vi.spyOn(fake, 'set').mockImplementation(async (key: string, value: string, ...rest: (string | number)[]) => {
			if (!hooked && key.includes(':proof:second-factor:')) {
				hooked = true;
				// issue の SET の直前に、5 回目の外れで失効させる
				expect(await store.fail('fixed-token')).toEqual({ expired: true });
				expect(Object.keys(fake.dump()).some(k => k.includes(':proof:second-factor:'))).toBe(false);
			}
			return await original(key, value, ...rest);
		});
		await store.issue('second-factor', { userId: 'u9', ccid: 'c9' }, 'fixed-token');
		expect(hooked).toBe(true);
		// 券の鍵は置かれてしまった（印だけが止めている）
		expect(Object.keys(fake.dump()).some(k => k.includes(':proof:second-factor:'))).toBe(true);
	}

	test('失効と issue が競って券の鍵が置かれても、read で読めない', async () => {
		await raceIssueWithExpiry();
		expect(await store.read('second-factor', 'fixed-token')).toBeNull();
	});

	test('失効と issue が競って券の鍵が置かれても、consume で使えない', async () => {
		await raceIssueWithExpiry();
		expect(await store.consume('second-factor', 'fixed-token')).toBeNull();
	});

	test('おかしな token は issue できない（token は文に出さない）', async () => {
		await expect(store.issue('identity', identity, '')).rejects.toThrow('invalid proof token');
		const long = 'secret-'.repeat(100);
		await expect(store.issue('identity', identity, long)).rejects.toThrow(/^invalid proof token$/);
		expect(fake.dump()).toEqual({});
	});

	test('EXEC の結果がおかしいときは、許さない', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		const spy = vi.spyOn(fake, 'multi');
		const broken = (exec: () => Promise<unknown>) => ({ set: () => broken(exec), incr: () => broken(exec), exec });
		spy.mockImplementationOnce((() => broken(async () => null)) as never);
		expect(await store.attempt(proofToken)).toEqual({ allowed: false });
		spy.mockImplementationOnce((() => broken(async () => [[null, 'OK'], [new Error('x'), null]])) as never);
		expect(await store.attempt(proofToken)).toEqual({ allowed: false });
		spy.mockImplementationOnce((() => broken(async () => [[null, 'OK'], [null, 'abc']])) as never);
		expect(await store.attempt(proofToken)).toEqual({ allowed: false });
	});

	test('数が読めないときの fail は、失効させる', async () => {
		const { proofToken } = await store.issue('second-factor', { userId: 'u1', ccid: 'c1' });
		await store.attempt(proofToken);
		const key = Object.keys(fake.dump()).find(k => k.includes('proof-attempt'))!;
		await fake.set(key, 'abc');
		expect(await store.fail(proofToken)).toEqual({ expired: true });
		expect(await store.read('second-factor', proofToken)).toBeNull();
	});

	test('Redis の鍵と値のどこにも、生の proofToken が無い。あるのは SHA-256 だけ', async () => {
		const { proofToken } = await store.issue('identity', identity);
		await store.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'raw-token-xyz');
		await store.attempt('raw-token-xyz');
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
			expect(await store.attempt(v as string)).toEqual({ allowed: false });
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

describe('RedisAuthStore', () => {
	let fake: FakeRedis;
	let store: RedisAuthStore;
	const now = () => Math.floor(Date.now() / 1000);

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-16T00:00:00Z'));
		fake = new FakeRedis();
		store = new RedisAuthStore(fake as unknown as Redis.Redis);
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	test('put した値を get で読める。鍵には hata:concrnt-signin: が付き、期限は UNIX 秒から決まる', async () => {
		await store.put('k', 'v', now() + 300);
		expect(await store.get('k')).toBe('v');
		expect(await store.get('k')).toBe('v');
		expect(fake.dump()).toEqual({ 'hata:concrnt-signin:k': 'v' });
		expect(fake.expiresInMs('hata:concrnt-signin:k')).toBe(300_000);
	});

	test('同時に consume を 2 つ呼んでも、値を得るのは 1 つだけ', async () => {
		await store.put('k', 'v', now() + 300);
		const results = await Promise.all([store.consume('k'), store.consume('k')]);
		expect(results.filter(v => v === 'v')).toHaveLength(1);
		expect(results.filter(v => v === null)).toHaveLength(1);
		expect(await store.get('k')).toBeNull();
		expect(await store.consume('k')).toBeNull();
	});

	test('期限を過ぎたら、get も consume も null', async () => {
		await store.put('a', 'v', now() + 300);
		await store.put('b', 'v', now() + 300);
		vi.advanceTimersByTime(299_000);
		expect(await store.get('a')).toBe('v');
		vi.advanceTimersByTime(1_000);
		expect(await store.get('a')).toBeNull();
		expect(await store.consume('b')).toBeNull();
	});

	test('もう過ぎた期限で置いても、例外にならず 1 秒で消える', async () => {
		await store.put('k', 'v', now() - 10);
		expect(fake.expiresInMs('hata:concrnt-signin:k')).toBe(1_000);
	});

	test('期限に端数があっても、EX は整数にする（本物の Redis は端数を断る）', async () => {
		await store.put('k', 'v', now() + 10.7);
		expect(fake.expiresInMs('hata:concrnt-signin:k')).toBe(10_000);
		await expect(fake.set('x', 'v', 'EX', 1.5)).rejects.toThrow('not an integer');
	});

	// ioredis は、失敗した命令と引数（値に ID Token が入る）を例外に付ける
	test('書き込みの失敗の例外に、値・元の文・原因を持たせない', async () => {
		fake.set = async (...args) => {
			throw Object.assign(new Error(`ERR ${args[1]}`), { command: { name: 'set', args } });
		};
		const error = await store.put('k', 'SECRET', now() + 300).then(() => null, e => e);
		expect(error).toBeInstanceOf(Error);
		expect(Object.keys(error)).toEqual([]);
		expect(error.cause).toBeUndefined();
		expect(`${error.message}${error.stack}`).not.toContain('SECRET');
	});

	// 管理者が原因を見分けられるよう、決まった符号だけを残す
	test.each([
		['OOM command not allowed when used memory > SECRET', {}, 'OOM'],
		['READONLY SECRET', {}, 'READONLY'],
		['LOADING SECRET', {}, 'LOADING'],
		['MISCONF SECRET', {}, 'MISCONF'],
		['connect ECONNREFUSED SECRET', { code: 'ECONNREFUSED' }, 'ECONNREFUSED'],
		['read SECRET', { code: 'ECONNRESET' }, 'ECONNRESET'],
		['Reached the max retries SECRET', { name: 'MaxRetriesPerRequestError' }, 'MaxRetriesPerRequestError'],
		['Connection is closed.', {}, 'connection closed'],
		['Command aborted due to connection close', { name: 'AbortError' }, 'connection closed'],
		// 一覧に無いものは、どこも残さない
		['ERR SECRET', {}, null],
		['OOMSECRET', {}, null],
		['ERR OOM SECRET', {}, null],
		['x', { code: 'SECRET' }, null],
		['x', { code: ['ECONNREFUSED', 'SECRET'] }, null],
		['x', { name: 'SECRET' }, null],
		['Connection is closed. SECRET', {}, null],
	])('書き込みの失敗「%s」%o の印は %s', async (message, props, label) => {
		const original = Object.assign(new Error(message), props, { command: { name: 'set', args: ['k', 'SECRET'] } });
		const error = await hideWriteError(() => Promise.reject(original)).then(() => null, e => e);
		expect(error.message).toBe(label == null ? 'failed to write to Redis' : `failed to write to Redis (${label})`);
		expect(Object.keys(error)).toEqual([]);
		expect(error.cause).toBeUndefined();
		expect(`${error.name}${error.stack}`).not.toContain('SECRET');
	});

	test('例外でないものが投げられても、中身を残さない', async () => {
		for (const thrown of ['SECRET', null, undefined, { message: 5, name: 5 }]) {
			const error = await hideWriteError(() => Promise.reject(thrown)).then(() => null, e => e);
			expect(error.message).toBe('failed to write to Redis');
		}
	});

	test('無い鍵は null', async () => {
		expect(await store.get('none')).toBeNull();
		expect(await store.consume('none')).toBeNull();
	});
});

describe('偽のコンカレントのアプリと ConcrntAuth', () => {
	const SEC = 1000;
	let fake: FakeRedis;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-16T00:00:00Z'));
		fake = new FakeRedis();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	type Context = { returnTo: string };
	const authWith = (store: ConstructorParameters<typeof ConcrntAuth>[0]['store']) => new ConcrntAuth<Context>({
		origin: 'https://hata.example',
		redirectPath: '/signin/concrnt',
		store,
	});
	const redisAuth = () => authWith(new RedisAuthStore(fake as unknown as Redis.Redis));
	const nowSec = () => Math.floor(Date.now() / 1000);
	const invalidIdToken = { name: 'AuthError', code: 'invalid_id_token', status: 400 };

	test('MemoryStore：approve した ID Token が exchange を通り、sub が ccid になる', async () => {
		const app = createFakeConcrntApp();
		expect(app.ccid).toMatch(/^con1[a-z0-9]{38}$/);
		const auth = authWith(new MemoryStore());
		const started = await auth.start({ returnTo: '/x' });
		const result = await auth.exchange({ id_token: app.approve(started.postUri, { name: 'ふゆ', concrnt_domain: 'c.example' }) });
		expect(result).toMatchObject({
			status: 'ok',
			context: { returnTo: '/x' },
			claims: { sub: app.ccid, iss: app.ccid, name: 'ふゆ', concrnt_domain: 'c.example' },
		});
	});

	test('アプリごとに鍵が違う', () => {
		expect(createFakeConcrntApp().ccid).not.toBe(createFakeConcrntApp().ccid);
	});

	test('RedisAuthStore：別の端末の流れ（receivePost → pollResult）。結果は 1 回だけ受け取れる', async () => {
		const app = createFakeConcrntApp();
		const auth = redisAuth();
		const started = await auth.start({ returnTo: '/' });
		expect(await auth.pollResult(started.pollToken)).toBeNull();
		await auth.receivePost({ id_token: app.approve(started.postUri) });
		expect(JSON.stringify(fake.dump())).not.toContain(started.pollToken);
		const results = await Promise.all([auth.pollResult(started.pollToken), auth.pollResult(started.pollToken)]);
		expect(results.filter(r => r != null)).toHaveLength(1);
		expect(results.find(r => r != null)).toMatchObject({ status: 'ok', claims: { sub: app.ccid } });
		expect(await auth.pollResult(started.pollToken)).toBeNull();
		expect(fake.dump()).toEqual({});
	});

	test('RedisAuthStore：同じ ID Token を同時に 2 つ送っても、通るのは 1 つだけ。あとからも使えない', async () => {
		const app = createFakeConcrntApp();
		const auth = redisAuth();
		const started = await auth.start({ returnTo: '/' });
		const idToken = app.approve(started.fragmentUri);
		const results = await Promise.allSettled([auth.exchange({ id_token: idToken }), auth.exchange({ id_token: idToken })]);
		expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
		const rejected = results.find(r => r.status === 'rejected')!;
		expect(rejected.reason).toBeInstanceOf(AuthError);
		expect(rejected.reason).toMatchObject({ code: 'request_used', status: 400 });
		await expect(auth.exchange({ id_token: idToken })).rejects.toMatchObject({ code: 'invalid_request', status: 404 });
	});

	test('拒否は denied になり、要求は消える', async () => {
		const app = createFakeConcrntApp();
		const auth = redisAuth();
		const started = await auth.start({ returnTo: '/x' });
		expect(await auth.exchange(app.deny(started.fragmentUri))).toEqual({ status: 'denied', context: { returnTo: '/x' } });
		await expect(auth.exchange({ id_token: app.approve(started.fragmentUri) })).rejects.toMatchObject({ code: 'invalid_request', status: 404 });
	});

	// 落ちた応答は要求を消さないので、どの場合も、そのあとの正しい承認は通る
	async function expectRejectedThenUsable(make: (app: ReturnType<typeof createFakeConcrntApp>, uri: string) => string, error: object) {
		const app = createFakeConcrntApp();
		const auth = redisAuth();
		const { fragmentUri } = await auth.start({ returnTo: '/' });
		await expect(auth.exchange({ id_token: make(app, fragmentUri) })).rejects.toMatchObject(error);
		await expect(auth.exchange({ id_token: app.approve(fragmentUri) })).resolves.toMatchObject({ status: 'ok', claims: { sub: app.ccid } });
	}

	test('知らない nonce は通らない', async () => {
		await expectRejectedThenUsable((app, uri) => app.approve(uri, { nonce: 'A'.repeat(22) }), { code: 'invalid_request', status: 404 });
	});

	test('ほかの要求の nonce に差し替えても通らない', async () => {
		const app = createFakeConcrntApp();
		const auth = redisAuth();
		const a = await auth.start({ returnTo: '/a' });
		const b = await auth.start({ returnTo: '/b' });
		// aud には要求ごとの URL（n を含む）が入るので、nonce だけを差し替えた応答は aud の照合で落ちる
		const nonce = app.deny(b.fragmentUri).nonce;
		await expect(auth.exchange({ id_token: app.approve(a.fragmentUri, { nonce }) })).rejects.toMatchObject(invalidIdToken);
	});

	test('aud が違うと通らない（origin だけ・ほかのサイト・http 表記）', async () => {
		await expectRejectedThenUsable((app, uri) => app.approve(uri, { aud: 'https://hata.example' }), invalidIdToken);
		await expectRejectedThenUsable((app, uri) => app.approve(uri, { aud: uri.replace('concrnt-auth://fragment/hata.example', 'https://evil.example') }), invalidIdToken);
		await expectRejectedThenUsable((app, uri) => app.approve(uri, { aud: uri.replace('concrnt-auth://fragment/', 'http://') }), invalidIdToken);
	});

	test('期限切れの ID Token は通らない（exp から時計のずれの 300 秒まで）', async () => {
		await expectRejectedThenUsable((app, uri) => app.approve(uri, { iat: nowSec() - 600 }), invalidIdToken);
		const app = createFakeConcrntApp();
		const auth = redisAuth();
		const { fragmentUri } = await auth.start({ returnTo: '/' });
		await expect(auth.exchange({ id_token: app.approve(fragmentUri, { iat: nowSec() - 599 }) })).resolves.toMatchObject({ status: 'ok' });
	});

	test('未来の iat・300 秒でない exp は通らない', async () => {
		await expectRejectedThenUsable((app, uri) => app.approve(uri, { iat: nowSec() + 301 }), invalidIdToken);
		await expectRejectedThenUsable((app, uri) => app.approve(uri, { exp: nowSec() + 86400 }), invalidIdToken);
	});

	test('署名を書き換えると通らない', async () => {
		await expectRejectedThenUsable((app, uri) => tamperSignature(app.approve(uri)), invalidIdToken);
	});

	test('中身を書き換えると通らない（ほかの人の ccid を名乗る）', async () => {
		const victim = createFakeConcrntApp();
		await expectRejectedThenUsable((app, uri) => {
			const [header, payload, signature] = app.approve(uri).split('.');
			const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
			const forged = Buffer.from(JSON.stringify({ ...claims, iss: victim.ccid, sub: victim.ccid })).toString('base64url');
			return [header, forged, signature].join('.');
		}, invalidIdToken);
	});

	test('ヘッダーが違うと通らない', async () => {
		await expectRejectedThenUsable((app, uri) => app.approve(uri, {}, { alg: 'none' }), invalidIdToken);
		await expectRejectedThenUsable((app, uri) => app.approve(uri, {}, { kid: 'x' }), invalidIdToken);
	});

	test('要求の期限（300 秒）を過ぎると、正しい承認でも通らない', async () => {
		const app = createFakeConcrntApp();
		const auth = redisAuth();
		const { fragmentUri, exp } = await auth.start({ returnTo: '/' });
		expect(exp).toBe(nowSec() + 300);
		vi.advanceTimersByTime(300 * SEC);
		await expect(auth.exchange({ id_token: app.approve(fragmentUri) })).rejects.toMatchObject({ code: 'invalid_request', status: 404 });
	});
});

describe('sanitizeConcrntName', () => {
	test('制御文字と文字方向の制御文字を除く', () => {
		expect(sanitizeConcrntName('ふゆ\u202Egnp\u0000')).toBe('ふゆgnp');
		expect(sanitizeConcrntName('a\u061Cb\u200Ec\u200Fd\u2066e\u2069f\u0085g\u007Fh')).toBe('abcdefgh');
	});
	test('空なら null、文字列以外も null', () => {
		expect(sanitizeConcrntName('  ')).toBeNull();
		expect(sanitizeConcrntName('\u0000\u202E')).toBeNull();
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
		expect(sanitizeConcrntDomain('a.example:65535')).toBe('a.example:65535');
		expect(sanitizeConcrntDomain('a.example:1')).toBe('a.example:1');
	});
	test('ホスト名の形でなければ null', () => {
		for (const v of ['a b', 'https://x', 'x/y', '', '-a.example', 'a..b', 'a.example:', 'a@b', 'a.example:123456', 'a.example:65536', 'a.example:0', 'a.example:00000', undefined, 1]) {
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
		for (const v of ['//evil.example', '/\\evil.example', 'https://evil.example', '/a\nb', '/a\tb', '/.//evil.example', '/x/..//evil.example', '/a/%2e%2e//evil.example', `/${'a'.repeat(1024)}`, undefined, '', 'notes', 5]) {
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
