/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';
import type * as Redis from 'ioredis';
import type { Config } from '@/config.js';
import type { MiMeta } from '@/models/Meta.js';
import type { MiHataConcrntSignin } from '@/models/HataConcrntSignin.js';
import type { HataConcrntSigninsRepository, UsersRepository } from '@/models/_.js';
import type { IdService } from '@/core/IdService.js';
import { HataConcrntSigninError, HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { createFakeConcrntApp, tamperSignature } from './helpers/concrnt-fake-app.js';
import type { FakeConcrntApp } from './helpers/concrnt-fake-app.js';
import { FakeRows, unique } from './helpers/concrnt-fake-rows.js';
import { FakeRedis } from './helpers/fake-redis.js';

const SEC = 1000;
const DELIVERY = 'hata:concrnt-signin:delivery:';
const TAKING = 'hata:concrnt-signin:delivery-taking:';
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

describe('HataConcrntSigninService', () => {
	let fake: FakeRedis;
	let rows: FakeRows;
	let users: Map<string, { id: string; host: string | null; isDeleted: boolean; isSuspended: boolean }>;
	let meta: { enableConcrntSignin: boolean };
	let config: { url: string };
	let manager: EntityManager;
	let service: HataConcrntSigninService;
	let app: FakeConcrntApp;

	beforeEach(() => {
		// 待ち（setTimeout）は本物のまま、時刻だけを進められるようにする
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-16T00:00:00Z'));
		fake = new FakeRedis();
		rows = new FakeRows();
		users = new Map(['alice', 'bob'].map(id => [id, { id, host: null, isDeleted: false, isSuspended: false }]));
		meta = { enableConcrntSignin: true };
		config = { url: 'https://hata.example' };
		app = createFakeConcrntApp();
		let ids = 0;
		manager = { getRepository: () => rows } as unknown as EntityManager;
		service = new HataConcrntSigninService(
			config as Config,
			meta as MiMeta,
			fake as unknown as Redis.Redis,
			{ transaction: async (fn: (m: EntityManager) => Promise<unknown>) => await fn(manager) } as unknown as DataSource,
			rows as unknown as HataConcrntSigninsRepository,
			{ findOneBy: async ({ id }: { id: string }) => users.get(id) ?? null } as unknown as UsersRepository,
			{ gen: () => `r${++ids}` } as unknown as IdService,
		);
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	const signin = (returnTo: unknown = '/notes') => service.start({ purpose: 'signin', mode: 'switch', returnTo });
	const linkStart = () => service.start({ purpose: 'link', userId: 'alice' });
	const expired = { name: 'HataConcrntSigninError', reason: 'requestExpired' };
	const unavailable = { name: 'HataConcrntSigninError', reason: 'unavailable' };
	const identityOf = (a: FakeConcrntApp) => ({ ccid: a.ccid, name: 'ふゆ', domain: 'concrnt.example' });

	describe('start', () => {
		test('signin は fragmentUri と browserToken を返し、browserToken は Redis に置かない', async () => {
			const started = await signin();
			expect(started.postUri).toMatch(/^concrnt-auth:\/\/post\/hata\.example\/signin\/concrnt\?n=/);
			expect(started.fragmentUri).toMatch(/^concrnt-auth:\/\/fragment\/hata\.example\/signin\/concrnt\?n=/);
			expect(started.browserToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
			expect(started.exp).toBe(Date.now() / 1000 + 300);
			const dump = JSON.stringify(fake.dump());
			expect(dump).not.toContain(started.browserToken);
			expect(dump).not.toContain(started.pollToken);
		});

		test('apply と link は fragmentUri も browserToken も返さない', async () => {
			for (const started of [await service.start({ purpose: 'apply' }), await linkStart()]) {
				expect(Object.keys(started).sort()).toEqual(['displayCode', 'exp', 'pollToken', 'postUri']);
			}
		});

		test('returnTo は、置く前に自分のサイトのパスだけにする', async () => {
			await signin('//evil.example/x');
			expect(JSON.stringify(fake.dump())).not.toContain('evil.example');
			const started = await signin('//evil.example');
			const { delivery } = await service.exchange({ id_token: app.approve(started.fragmentUri!) });
			expect(delivery.context).toMatchObject({ purpose: 'signin', mode: 'switch', returnTo: '/' });
		});
	});

	describe('断る応答', () => {
		const now = () => Math.floor(Date.now() / 1000);
		const bad: [string, (uri: string) => string][] = [
			['別の鍵の署名', uri => {
				const [header, payload] = app.approve(uri).split('.');
				const other = createFakeConcrntApp().approve(uri).split('.');
				return [header, payload, other[2]].join('.');
			}],
			['署名の 1 ビット違い', uri => tamperSignature(app.approve(uri))],
			['aud の 1 文字違い', uri => app.approve(uri, { aud: uri.replace(/^concrnt-auth:\/\/\w+\//, 'https://').replace('hata.example', 'hata.examplf') })],
			['別の nonce', uri => app.approve(uri, { nonce: 'A'.repeat(22) })],
			['exp 切れ', uri => app.approve(uri, { iat: now() - 600 })],
			['iat が未来', uri => app.approve(uri, { iat: now() + 301 })],
			['kid あり', uri => app.approve(uri, {}, { kid: 'x' })],
			['3 つに分かれない文字列', () => 'SECRET-HEADER.SECRET-PAYLOAD'],
			['ヘッダーが JSON でない', uri => ['U0VDUkVU', ...app.approve(uri).split('.').slice(1)].join('.')],
		];

		test.each(bad)('%s：requestExpired になり、要求は残って、正しい ID Token は通る', async (_, make) => {
			const a = await signin();
			const token = make(a.fragmentUri!);
			const error = await service.exchange({ id_token: token }, a.browserToken).then(() => null, e => e);
			expect(error).toBeInstanceOf(HataConcrntSigninError);
			expect(error).toMatchObject(expired);
			// 元の文（送られた値の断片が入る）を持ち出さない
			expect(error.cause).toBeUndefined();
			expect(`${error.message}${error.stack}${JSON.stringify(error)}`).not.toMatch(/SECRET|U0VDUkVU|JSON/);
			await expect(service.exchange({ id_token: app.approve(a.fragmentUri!) }, a.browserToken)).resolves.toMatchObject({ delivery: { status: 'ok' } });

			const b = await signin();
			await expect(service.receivePost({ id_token: make(b.postUri) })).rejects.toMatchObject(expired);
			expect(await service.poll(b.pollToken, { purpose: 'signin' })).toBeNull();
			await service.receivePost({ id_token: app.approve(b.postUri) });
			expect(await service.poll(b.pollToken, { purpose: 'signin' })).toMatchObject({ status: 'ok', first: true });
		});

		test('id_token と error のちょうど片方だけを受ける。error は nonce と一緒のときだけ。断っても要求は残る', async () => {
			const started = await signin();
			const id_token = app.approve(started.postUri);
			const { nonce } = app.deny(started.postUri);
			for (const params of [
				{ id_token, error: 'access_denied', nonce },
				{ id_token: '', error: 'access_denied', nonce },
				{ id_token, error: '' },
				{},
				{ id_token: null, error: null, nonce },
				{ error: 'access_denied' },
				{ error: 'access_denied', nonce: '' },
				{ error: 'access_denied', nonce: null },
				{ error: 'server_error', nonce },
				{ id_token: [id_token] as unknown as string },
			]) {
				await expect(service.exchange(params)).rejects.toMatchObject(expired);
				await expect(service.receivePost(params)).rejects.toMatchObject(expired);
			}
			await service.receivePost({ id_token });
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toMatchObject({ status: 'ok' });
		});

		test('知らない要求と、ほかの失敗は authCode で見分けられる', async () => {
			const started = await signin();
			await expect(service.receivePost({ id_token: app.approve(started.postUri, { nonce: 'A'.repeat(22) }) })).rejects.toMatchObject({ ...expired, authCode: 'invalid_request' });
			await expect(service.receivePost({ id_token: tamperSignature(app.approve(started.postUri)) })).rejects.toMatchObject({ ...expired, authCode: 'invalid_id_token' });
			await expect(service.receivePost({})).rejects.toMatchObject({ ...expired, authCode: null });
		});

		test('Redis の失敗は requestExpired にせず、ID Token も持たない', async () => {
			const started = await signin();
			const id_token = app.approve(started.postUri);
			vi.spyOn(fake, 'set').mockImplementation(async (...args) => {
				throw Object.assign(new Error(`ERR ${args[1]}`), { command: { name: 'set', args } });
			});
			const error = await service.receivePost({ id_token }).then(() => null, e => e);
			expect(error).toBeInstanceOf(Error);
			expect(error).not.toBeInstanceOf(HataConcrntSigninError);
			expect(error.command).toBeUndefined();
			expect(error.cause).toBeUndefined();
			expect(`${error.message}${error.stack}`).not.toContain(id_token);
		});
	});

	describe('一度だけ', () => {
		const successes = (r: PromiseSettledResult<unknown>[]) => r.filter(v => v.status === 'fulfilled').length;

		test('同じ ID Token の 2 回目は通らない', async () => {
			const started = await signin();
			const id_token = app.approve(started.fragmentUri!);
			await service.exchange({ id_token });
			await expect(service.exchange({ id_token })).rejects.toMatchObject(expired);
		});

		test('receivePost を同時に 2 つ', async () => {
			const started = await signin();
			const id_token = app.approve(started.postUri);
			const results = await Promise.allSettled([service.receivePost({ id_token }), service.receivePost({ id_token })]);
			expect(successes(results)).toBe(1);
			expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: expired });
		});

		test('receivePost のあとの exchange は通らない', async () => {
			const started = await signin();
			const id_token = app.approve(started.postUri);
			await service.receivePost({ id_token });
			await expect(service.exchange({ id_token }, started.browserToken)).rejects.toMatchObject(expired);
		});

		test.each(['apply', 'link'] as const)('%s の要求は exchange で受けない', async purpose => {
			const started = purpose === 'apply' ? await service.start({ purpose }) : await linkStart();
			await expect(service.exchange({ id_token: app.approve(started.postUri) })).rejects.toMatchObject(expired);
		});
	});

	describe('poll', () => {
		const approved = async () => {
			const started = await signin();
			await service.receivePost({ id_token: app.approve(started.postUri, { name: 'ふ‮ゆ', concrnt_domain: 'Concrnt.Example' }) });
			return started;
		};
		const delayDelivery = (ms: number) => {
			const original = fake.set.bind(fake);
			vi.spyOn(fake, 'set').mockImplementation(async (key, value, ...opts) => {
				if (key.startsWith(DELIVERY)) await new Promise(r => setTimeout(r, ms));
				return await original(key, value, ...opts);
			});
		};

		test('承認前・知らない・形の違う pollToken は null', async () => {
			const started = await signin();
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toBeNull();
			expect(await service.poll('unknown', { purpose: 'signin' })).toBeNull();
			for (const v of ['', 'x'.repeat(1000), null, 5]) expect(await service.poll(v as string, { purpose: 'signin' })).toBeNull();
			// 承認前の問い合わせは何も残さない（次の問い合わせを待たせない）
			expect(Object.keys(fake.dump()).filter(k => k.includes(':delivery'))).toEqual([]);
		});

		test('承認後は first: true、もう一度呼ぶと first: false で同じ内容。121 秒後は null', async () => {
			const started = await approved();
			const first = await service.poll(started.pollToken, { purpose: 'signin' });
			expect(first).toEqual({
				first: true,
				status: 'ok',
				identity: { ccid: app.ccid, name: 'ふゆ', domain: 'concrnt.example' },
				context: { purpose: 'signin', mode: 'switch', returnTo: '/notes', browserHash: sha256(started.browserToken!) },
				proofToken: createHash('sha256').update('hata-concrnt-proof:' + started.pollToken).digest('base64url'),
			});
			vi.advanceTimersByTime(119 * SEC);
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toEqual({ ...first, first: false });
			vi.advanceTimersByTime(2 * SEC);
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toBeNull();
		});

		test('拒否も同じく受け取り直せる', async () => {
			const started = await signin();
			await service.receivePost(app.deny(started.postUri));
			const first = await service.poll(started.pollToken, { purpose: 'signin' });
			expect(first).toMatchObject({ status: 'denied', first: true });
			expect(first).not.toHaveProperty('identity');
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toEqual({ ...first, first: false });
		});

		test('控えに ID Token・pollToken・引換券の値が無い', async () => {
			const started = await signin();
			const idToken = app.approve(started.postUri);
			await service.receivePost({ id_token: idToken });
			const delivery = await service.poll(started.pollToken, { purpose: 'signin' });
			const dump = fake.dump();
			expect(Object.keys(dump)).toContain(DELIVERY + sha256(started.pollToken));
			const text = JSON.stringify(dump);
			for (const secret of [...idToken.split('.'), started.pollToken, delivery!.proofToken, started.browserToken!]) expect(text).not.toContain(secret);
			expect(fake.expiresInMs(DELIVERY + sha256(started.pollToken))).toBe(120 * SEC);
			expect(JSON.stringify(delivery)).not.toContain(idToken);
		});

		test.each([0, 200])('同時に 2 つ来ても（控えが %i ms 遅れても）どちらも同じ内容で、first は 1 つだけ', async ms => {
			const started = await approved();
			if (ms > 0) delayDelivery(ms);
			const results = await Promise.all([0, 1, 2].map(() => service.poll(started.pollToken, { purpose: 'signin' })));
			for (const r of results) expect(r).toMatchObject({ status: 'ok', identity: { ccid: app.ccid } });
			expect(results.filter(r => r!.first)).toHaveLength(1);
			expect(new Set(results.map(r => JSON.stringify({ ...r, first: null }))).size).toBe(1);
		});

		test('控えが無いと見てから印を置くまでの間に、ほかの問い合わせが受け取り終えていても、null にならない', async () => {
			const started = await approved();
			const original = fake.set.bind(fake);
			let other: ReturnType<typeof service.poll> | null = null;
			vi.spyOn(fake, 'set').mockImplementation(async (key, value, ...opts) => {
				if (key.startsWith(TAKING) && other == null) {
					other = service.poll(started.pollToken, { purpose: 'signin' });
					await other;
				}
				return await original(key, value, ...opts);
			});
			const late = await service.poll(started.pollToken, { purpose: 'signin' });
			expect(await other).toMatchObject({ status: 'ok', first: true });
			expect(late).toMatchObject({ status: 'ok', first: false });
		});

		test('印だけが残っても（取り出す途中で止まっても）、待つのは短い間だけで、印が消えれば受け取れる', async () => {
			vi.useRealTimers();
			vi.useFakeTimers();
			const started = await approved();
			await fake.set(TAKING + sha256(started.pollToken), '1', 'EX', 5, 'NX');
			const before = Date.now();
			const waiting = service.poll(started.pollToken, { purpose: 'signin' });
			await vi.advanceTimersByTimeAsync(4 * SEC);
			expect(await waiting).toBeNull();
			expect(Date.now() - before).toBeLessThanOrEqual(4 * SEC);
			await vi.advanceTimersByTimeAsync(2 * SEC);
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toMatchObject({ status: 'ok', first: true });
		});

		test('控えを置けなかったときは内部エラーになり、印は残らず、次の問い合わせは待たされない', async () => {
			const started = await approved();
			const original = fake.set.bind(fake);
			const spy = vi.spyOn(fake, 'set').mockImplementation(async (key, value, ...opts) => {
				if (key.startsWith(DELIVERY)) throw Object.assign(new Error(`ERR ${value}`), { command: { args: [key, value] } });
				return await original(key, value, ...opts);
			});
			const error = await service.poll(started.pollToken, { purpose: 'signin' }).then(() => null, e => e);
			expect(error).toBeInstanceOf(Error);
			expect(error).not.toBeInstanceOf(HataConcrntSigninError);
			expect(error.command).toBeUndefined();
			expect(error.message).not.toContain(app.ccid);
			spy.mockRestore();
			expect(Object.keys(fake.dump()).filter(k => k.startsWith(TAKING))).toEqual([]);
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toBeNull();
		});

		test('目的や人が違う問い合わせは requestExpired。先に来ても、本人の受け取りを消さない', async () => {
			const started = await linkStart();
			await service.receivePost({ id_token: app.approve(started.postUri) });
			for (const expected of [{ purpose: 'link', userId: 'bob' }, { purpose: 'signin' }, { purpose: 'apply' }] as const) {
				await expect(service.poll(started.pollToken, expected)).rejects.toMatchObject(expired);
			}
			expect(await service.poll(started.pollToken, { purpose: 'link', userId: 'alice' })).toMatchObject({ first: true, status: 'ok', context: { purpose: 'link', userId: 'alice' } });
			await expect(service.poll(started.pollToken, { purpose: 'link', userId: 'bob' })).rejects.toMatchObject(expired);
			expect(await service.poll(started.pollToken, { purpose: 'link', userId: 'alice' })).toMatchObject({ first: false, status: 'ok' });
		});

		test('unlink：その時刻と、それより前に始めた link の要求だけを無効にする。印は、要求と引換券のどれよりも長く残る', async () => {
			const T = Date.now();
			const requests = [];
			for (const at of [T - 1, T, T + 1]) {
				vi.setSystemTime(at);
				const started = await linkStart();
				await service.receivePost({ id_token: app.approve(started.postUri) });
				requests.push(started.pollToken);
			}
			const signinStarted = await approved();
			vi.setSystemTime(T);
			await service.unlink('alice');
			const mark = Object.keys(fake.dump()).filter(k => k.includes('unlinked'));
			expect(mark).toHaveLength(1);
			// 要求 300 秒＋結果の余裕 60 秒＋受け取り直し 120 秒＋move の券 300 秒
			expect(fake.expiresInMs(mark[0])).toBeGreaterThanOrEqual((300 + 60 + 120 + 300) * 1000);
			const poll = (token: string) => service.poll(token, { purpose: 'link', userId: 'alice' });
			await expect(poll(requests[0])).rejects.toMatchObject(expired);
			await expect(poll(requests[1])).rejects.toMatchObject(expired);
			expect(await poll(requests[2])).toMatchObject({ status: 'ok', context: { startedAt: T + 1 } });
			// ログインの要求には関係ない
			expect(await service.poll(signinStarted.pollToken, { purpose: 'signin' })).toMatchObject({ status: 'ok' });
		});

		test('unlink の印か始めた時刻が読めなければ、link の要求は断る', async () => {
			const started = await linkStart();
			await service.receivePost({ id_token: app.approve(started.postUri) });
			await service.unlink('bob');
			const key = Object.keys(fake.dump()).find(k => k.includes('unlinked'))!.replace('bob', 'alice');
			await fake.set(key, 'broken');
			await expect(service.poll(started.pollToken, { purpose: 'link', userId: 'alice' })).rejects.toMatchObject(expired);
			expect(await service.isInvalidatedByUnlink('bob', undefined as never)).toBe(true);
			expect(await service.isInvalidatedByUnlink('carol', undefined as never)).toBe(false);
		});

		test('unlink：行を消せなければ、その失敗を投げる', async () => {
			vi.spyOn(rows, 'delete').mockRejectedValue(new Error('db down'));
			await expect(service.unlink('alice')).rejects.toThrow('db down');
			vi.spyOn(fake, 'set').mockRejectedValue(new Error('Connection is closed.'));
			await expect(service.unlink('alice')).rejects.toThrow('db down');
		});

		test('link の人の ID が無ければ、始めることも受け取ることもできない', async () => {
			for (const missing of [undefined, null, '']) {
				await expect(service.start({ purpose: 'link', userId: missing as unknown as string })).rejects.toThrow('missing Concrnt sign-in id');
			}
			const started = await linkStart();
			await service.receivePost({ id_token: app.approve(started.postUri) });
			await expect(service.poll(started.pollToken, { purpose: 'link', userId: undefined as unknown as string })).rejects.toMatchObject(expired);
		});

		test('signin の要求を apply・link として受け取れない', async () => {
			const started = await approved();
			await expect(service.poll(started.pollToken, { purpose: 'apply' })).rejects.toMatchObject(expired);
			await expect(service.poll(started.pollToken, { purpose: 'link', userId: 'alice' })).rejects.toMatchObject(expired);
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toMatchObject({ first: true });
		});

		test('proofs.issue に渡した引換券は、受け取り直しても同じもの（失敗の数が続く）', async () => {
			const started = await approved();
			const first = await service.poll(started.pollToken, { purpose: 'signin' });
			await service.proofs.issue('second-factor', { userId: 'alice', ccid: app.ccid }, first!.proofToken);
			for (let i = 0; i < 4; i++) {
				await service.proofs.attempt(first!.proofToken);
				expect(await service.proofs.fail(first!.proofToken)).toEqual({ expired: false });
			}
			const again = await service.poll(started.pollToken, { purpose: 'signin' });
			await service.proofs.attempt(again!.proofToken);
			expect(await service.proofs.fail(again!.proofToken)).toEqual({ expired: true });
		});
	});

	describe('exchange', () => {
		test('正しい browserToken のときだけ sameBrowser が true', async () => {
			const cases: [(t: string) => unknown, boolean][] = [
				[t => t, true], [() => undefined, false], [() => '', false], [() => 'x'.repeat(43), false],
				[t => t + 'x', false], [t => sha256(t), false], [() => 5, false], [() => null, false],
			];
			for (const [make, sameBrowser] of cases) {
				const started = await signin();
				const result = await service.exchange({ id_token: app.approve(started.fragmentUri!) }, make(started.browserToken!) as string);
				expect(result.sameBrowser).toBe(sameBrowser);
				expect(result.delivery).toMatchObject({ first: true, status: 'ok', identity: { ccid: app.ccid } });
			}
		});

		test('ほかの要求の browserToken では false', async () => {
			const mine = await signin();
			const other = await signin();
			expect((await service.exchange({ id_token: app.approve(mine.fragmentUri!) }, other.browserToken)).sameBrowser).toBe(false);
		});

		test('引換券は毎回違う乱数。結果に ID Token は無い', async () => {
			const tokens = [];
			for (let i = 0; i < 2; i++) {
				const started = await signin();
				const id_token = app.approve(started.fragmentUri!);
				const result = await service.exchange({ id_token });
				expect(JSON.stringify(result)).not.toContain(id_token);
				expect(result.delivery.proofToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
				tokens.push(result.delivery.proofToken);
			}
			expect(tokens[0]).not.toBe(tokens[1]);
		});

		test('拒否は denied', async () => {
			const started = await signin();
			expect(await service.exchange(app.deny(started.fragmentUri!), started.browserToken)).toMatchObject({ sameBrowser: true, delivery: { status: 'denied', first: true } });
		});
	});

	describe('切り替え', () => {
		test('切にすると、途中の要求も承認済みのものも unavailable。書き込みも断り、解除などは動く', async () => {
			const started = await signin();
			const other = await signin();
			await service.receivePost({ id_token: app.approve(started.postUri) });
			await service.link('alice', identityOf(app));
			meta.enableConcrntSignin = false;
			expect(service.isEnabled()).toBe(false);
			expect(service.isAvailable()).toBe(true);
			const id_token = app.approve(other.postUri);
			for (const call of [
				() => signin(),
				() => service.poll(started.pollToken, { purpose: 'signin' }),
				() => service.receivePost({ id_token }),
				() => service.exchange({ id_token }),
				() => service.link('bob', identityOf(createFakeConcrntApp())),
				() => service.move('bob', identityOf(app)),
				() => service.attachApplication(manager, 'a1', identityOf(createFakeConcrntApp())),
			]) await expect(call()).rejects.toMatchObject(unavailable);
			expect(await service.show('alice')).toMatchObject({ ccid: app.ccid });
			expect(await service.forApplications(['a1'])).toEqual(new Map());
			await service.approveApplication(manager, 'a1', 'bob', new Date());
			await service.deleteForApplication(manager, 'a1');
			await service.unlink('alice');
			expect(rows.rows.size).toBe(0);
			// 入に戻すと、期限の中なら受け取れる（断ったときに消費していない）
			meta.enableConcrntSignin = true;
			expect(await service.poll(started.pollToken, { purpose: 'signin' })).toMatchObject({ first: true });
		});

		test('exchange：要求を使ったあとに切になっても、成立させない', async () => {
			const started = await signin();
			const original = fake.getdel.bind(fake);
			vi.spyOn(fake, 'getdel').mockImplementation(async key => {
				const value = await original(key);
				meta.enableConcrntSignin = false;
				return value;
			});
			await expect(service.exchange({ id_token: app.approve(started.fragmentUri!) }, started.browserToken)).rejects.toMatchObject(unavailable);
		});

		test('https でない公開 URL では使えない。作るだけでは落ちない', async () => {
			for (const url of ['http://a.example', 'not a url']) {
				config.url = url;
				expect(service.isAvailable()).toBe(false);
				expect(service.isEnabled()).toBe(false);
				await expect(signin()).rejects.toMatchObject(unavailable);
			}
			config.url = 'http://localhost:3000';
			expect(service.isEnabled()).toBe(true);
			expect((await signin()).postUri).toContain('concrnt-auth://post/localhost:3000/signin/concrnt?n=');
		});
	});

	describe('連携', () => {
		test('resolve：無い・人・申請・削除した人', async () => {
			expect(await service.resolve(app.ccid)).toEqual({ kind: 'none' });
			await service.link('alice', identityOf(app));
			expect(await service.resolve(app.ccid)).toMatchObject({ kind: 'user', user: { id: 'alice' } });
			// 凍結は呼び出し側が判断する
			users.get('alice')!.isSuspended = true;
			expect(await service.resolve(app.ccid)).toMatchObject({ kind: 'user', user: { isSuspended: true } });
			users.get('alice')!.isDeleted = true;
			expect(await service.resolve(app.ccid)).toEqual({ kind: 'none' });
			users.delete('alice');
			expect(await service.resolve(app.ccid)).toEqual({ kind: 'none' });
			const other = createFakeConcrntApp();
			await service.attachApplication(manager, 'a1', identityOf(other));
			expect(await service.resolve(other.ccid)).toEqual({ kind: 'application' });
		});

		test('link：新しい・同じ・ほかの人・自分に別の連携', async () => {
			expect(await service.link('alice', { ccid: app.ccid, name: ' ふ‮ゆ ', domain: 'not a host' })).toBe('linked');
			expect(await service.show('alice')).toMatchObject({ ccid: app.ccid, name: 'ふゆ', domain: null, userId: 'alice', applicationId: null, linkedAt: new Date(), lastUsedAt: null });
			expect(await service.link('alice', identityOf(app))).toBe('linked');
			expect(await service.link('bob', identityOf(app))).toBe('taken');
			await expect(service.link('alice', identityOf(createFakeConcrntApp()))).rejects.toMatchObject({ reason: 'alreadyHasLink' });
			expect(rows.rows.size).toBe(1);
		});

		test('link：調べたあとにほかの書き込みが先に入ったら、行を読み直して決める', async () => {
			const raced = (row: Partial<MiHataConcrntSignin>) => () => rows.rows.set('raced', { id: 'raced', ccid: 'con1other', userId: null, applicationId: null, ...row } as MiHataConcrntSignin);
			rows.beforeInsert = raced({ ccid: app.ccid, userId: 'alice' });
			expect(await service.link('alice', identityOf(app))).toBe('linked');
			rows.rows.clear();
			rows.beforeInsert = raced({ ccid: app.ccid, applicationId: 'a1' });
			expect(await service.link('alice', identityOf(app))).toBe('taken');
			rows.rows.clear();
			rows.beforeInsert = raced({ userId: 'alice' });
			await expect(service.link('alice', identityOf(app))).rejects.toMatchObject({ reason: 'alreadyHasLink' });
		});

		test('この表の一意制約でない DB のエラーは、そのまま投げる', async () => {
			for (const error of [unique('PK_hata_concrnt_signin'), unique('IDX_other_table'), new Error('connection lost')]) {
				rows.beforeInsert = () => { throw error; };
				await expect(service.link('alice', identityOf(app))).rejects.toBe(error);
				rows.beforeInsert = () => { throw error; };
				await expect(service.attachApplication(manager, 'a1', identityOf(app))).rejects.toBe(error);
			}
		});

		test('recordUse：最後に使った日時と表示名を更新する。渡さなかった項目は変えない', async () => {
			await service.link('alice', identityOf(app));
			vi.advanceTimersByTime(10 * SEC);
			await service.recordUse({ ccid: app.ccid, name: 'は\u0000る', domain: 'NEW.example' });
			expect(await service.show('alice')).toMatchObject({ name: 'はる', domain: 'new.example', lastUsedAt: new Date() });
			vi.advanceTimersByTime(10 * SEC);
			await service.recordUse({ ccid: app.ccid });
			expect(await service.show('alice')).toMatchObject({ name: 'はる', domain: 'new.example', lastUsedAt: new Date() });
			await service.recordUse({ ccid: app.ccid, name: null, domain: null });
			expect(await service.show('alice')).toMatchObject({ name: null, domain: null });
		});

		test('申請：付ける・重なりは taken・一覧・承認・拒否', async () => {
			const other = createFakeConcrntApp();
			await service.attachApplication(manager, 'a1', identityOf(app));
			await expect(service.attachApplication(manager, 'a2', identityOf(app))).rejects.toMatchObject({ reason: 'taken' });
			await service.attachApplication(manager, 'a2', identityOf(other));
			expect(await service.forApplications([])).toEqual(new Map());
			expect(await service.forApplications(['a1', 'a2', 'a3'])).toEqual(new Map([['a1', identityOf(app)], ['a2', identityOf(other)]]));
			const now = new Date('2026-12-20T00:00:00Z');
			await service.approveApplication(manager, 'a1', 'bob', now);
			expect(await service.show('bob')).toMatchObject({ ccid: app.ccid, applicationId: null, linkedAt: now });
			await service.deleteForApplication(manager, 'a2');
			expect(rows.rows.size).toBe(1);
		});
	});

	test('エラーの文は短い英語で、ccid・人の id・引換券の値を含まない', async () => {
		const reasons = ['unavailable', 'requestExpired', 'proofExpired', 'taken', 'alreadyHasLink', 'moveForbidden'] as const;
		for (const reason of reasons) {
			const error = new HataConcrntSigninError(reason);
			expect(error.message).toMatch(/^[A-Za-z][A-Za-z -]{5,80}$/);
			expect(error.reason).toBe(reason);
		}
	});
});
