/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as Redis from 'ioredis';
import type { DataSource } from 'typeorm';
import type { Config } from '@/config.js';
import type { MiMeta } from '@/models/Meta.js';
import type { HataConcrntSigninsRepository, UsersRepository } from '@/models/_.js';
import type { IdService } from '@/core/IdService.js';
import { ConcrntProofStore } from '@/core/hata-concrnt-signin/proof.js';
import { RedisAuthStore } from '@/core/hata-concrnt-signin/store.js';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { HataConcrntSigninNotificationService } from '@/core/HataConcrntSigninNotificationService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { createFakeConcrntApp } from './helpers/concrnt-fake-app.js';

const url = process.env.HATA_CONCRNT_SIGNIN_TEST_REDIS_URL;
// 中身を全部消すので、使い捨ての Redis の名前（hataskey-concrnt-test-*）でなければ始めない
if (url && !/^hataskey-concrnt-test-[a-z0-9-]+$/.test(new URL(url).hostname)) throw new Error('Use a disposable hataskey-concrnt-test-* Redis');

// 偽の Redis の試しと同じ約束を、本物の Redis で確かめる。接続を 2 つ使い、命令を本当に競わせる。
describe.skipIf(!url)('コンカレントでのログインの要求・引換券・受け取り（Redis）', () => {
	let redisA: Redis.Redis;
	let redisB: Redis.Redis;
	const identity = { ccid: 'con1abc', name: 'ふゆ', domain: 'concrnt.example' };
	const now = () => Math.floor(Date.now() / 1000);
	const serviceOn = (redis: Redis.Redis) => new HataConcrntSigninService(
		{ url: 'https://hata.example' } as Config, { enableConcrntSignin: true } as MiMeta, redis,
		{} as DataSource, {} as HataConcrntSigninsRepository, {} as UsersRepository, {} as IdService);

	beforeAll(async () => {
		redisA = new Redis.Redis(url!);
		redisB = new Redis.Redis(url!);
		await Promise.all([redisA.ping(), redisB.ping()]);
	});
	beforeEach(async () => {
		vi.restoreAllMocks();
		await redisA.flushdb();
	});
	afterAll(async () => {
		redisA?.disconnect();
		redisB?.disconnect();
	});

	test('GETDEL：同時に consume しても、値を得るのは 1 つだけ', async () => {
		const [a, b] = [new RedisAuthStore(redisA), new RedisAuthStore(redisB)];
		for (let i = 0; i < 50; i++) {
			await a.put('k', 'v', now() + 300);
			const results = await Promise.all([a.consume('k'), b.consume('k')]);
			expect(results.filter(v => v === 'v')).toHaveLength(1);
			expect(results.filter(v => v === null)).toHaveLength(1);
		}
	});

	test('解除の印：期限つきで置かれ、前に始めた link の要求だけを断る', async () => {
		const service = new HataConcrntSigninService(
			{ url: 'https://hata.example' } as Config, { enableConcrntSignin: true } as MiMeta, redisA,
			{} as DataSource, { delete: async () => {} } as unknown as HataConcrntSigninsRepository, {} as UsersRepository, {} as IdService);
		const request = async () => {
			const started = await service.start({ purpose: 'link', userId: 'alice' });
			await service.receivePost({ id_token: createFakeConcrntApp().approve(started.postUri) });
			return () => serviceOn(redisB).poll(started.pollToken, { purpose: 'link', userId: 'alice' });
		};
		const before = await request();
		expect(await before()).toMatchObject({ status: 'ok' });
		await service.unlink('alice');
		await new Promise(resolve => setTimeout(resolve, 5));
		const after = await request();
		await expect(before()).rejects.toMatchObject({ reason: 'requestExpired' });
		expect(await after()).toMatchObject({ status: 'ok' });
		const [key] = await redisA.keys('*unlinked*');
		expect(await redisA.ttl(key)).toBeGreaterThan(780);
	});

	test('連携の確認の引換券：同時に押しても 1 つだけが使え、ほかの種類では読めない', async () => {
		const [a, b] = [new ConcrntProofStore(redisA), new ConcrntProofStore(redisB)];
		for (let i = 0; i < 20; i++) {
			const { proofToken } = await a.issue('link', { ...identity, userId: 'alice', startedAt: 1 });
			expect(await b.consume('move', proofToken)).toBeNull();
			const results = await Promise.all([a.consume('link', proofToken), b.consume('link', proofToken)]);
			expect(results.filter(v => v != null)).toEqual([{ ...identity, userId: 'alice', startedAt: 1 }]);
		}
	});

	test('パスワードのリセットでも解除の印が置かれ、前に始めたものだけが無効になる', async () => {
		const service = serviceOn(redisA);
		const manager = { getRepository: () => ({ delete: async () => ({ affected: 0 }) }) } as never;
		const before = Date.now();
		expect(await service.unlinkInTransaction(manager, 'alice')).toBe(false);
		await new Promise(resolve => setTimeout(resolve, 5));
		expect(await serviceOn(redisB).isInvalidatedByUnlink('alice', before)).toBe(true);
		expect(await serviceOn(redisB).isInvalidatedByUnlink('alice', Date.now())).toBe(false);
		expect(await serviceOn(redisB).isInvalidatedByUnlink('bob', before)).toBe(false);
		const [key] = await redisA.keys('*unlinked*');
		expect(await redisA.ttl(key)).toBeGreaterThan(780);
	});

	test('連携を失った人への通知：本物の NotificationService で、本人の一覧に 1 件だけ入り、相手も ID も含まない', async () => {
		const notifications = new NotificationService(
			{ perUserNotificationsMaxCount: 50 } as never, redisA, {} as never, {} as never, {} as never, { pack: async (n: object) => n } as never,
			{} as never,
			{ gen: () => 'n1', parseFull: () => ({ date: Date.now(), additional: 0n }) } as never, { publishMainStream: () => {} } as never, { pushNotification: () => {} } as never,
			{ userProfileCache: { fetch: async () => ({ notificationRecieveConfig: {} }) } } as never, {} as never);
		try {
			await new HataConcrntSigninNotificationService(
				{ findOne: async () => ({ id: 'alice', isDeleted: false }) } as never, { findOne: async () => ({ lang: 'ja-JP' }) } as never,
				notifications, { getLogger: () => ({ warn: (e: unknown) => { throw e; } }) } as never).notifyMoved('alice');
			const entries = await redisB.xrange('notificationTimeline:alice', '-', '+');
			expect(entries).toHaveLength(1);
			const data = JSON.parse(entries[0][1][1]);
			expect(data).toMatchObject({ type: 'app', customHeader: 'コンカレントでのログインの連携が解除されました', customLink: '/settings/external-account?tab=login', customIcon: null });
			expect(data).not.toHaveProperty('notifierId');
			expect(JSON.stringify(data)).not.toContain('con1');
		} finally { notifications.onApplicationShutdown(); }
	});

	test('ログインの記録の印：同時に取っても 1 つだけで、期限が付く。戻せばもう一度取れる。ログインの券が変わっていたら断る', async () => {
		const [a, b] = [serviceOn(redisA), serviceOn(redisB)];
		for (let i = 0; i < 20; i++) {
			const results = await Promise.all([a.claimSigninRecord(`t${i}`, 'native-a'), b.claimSigninRecord(`t${i}`, 'native-a')]);
			expect(results.sort()).toEqual(['again', 'first']);
			expect(await b.claimSigninRecord(`t${i}`, 'native-b')).toBe('changed');
		}
		const [key] = await redisA.keys('hata:concrnt-signin:signin-record:*');
		expect(await redisA.ttl(key)).toBeGreaterThan(120);
		expect(await redisA.get(key)).toMatch(/^[0-9a-f]{64}$/);
		await b.releaseSigninRecord('t0');
		expect(await a.claimSigninRecord('t0', 'native-b')).toBe('first');
	});

	test('EX：端数のある期限・過ぎた期限でも置ける', async () => {
		const store = new RedisAuthStore(redisA);
		await store.put('a', 'v', now() + 10.7);
		expect(await redisA.ttl('hata:concrnt-signin:a')).toBeGreaterThan(5);
		await store.put('b', 'v', now() - 5);
		expect(await redisA.pttl('hata:concrnt-signin:b')).toBeGreaterThan(0);
	});

	test('書き込みを Redis が断っても、例外に値が残らない', async () => {
		const store = new RedisAuthStore(redisA);
		const error = await store.put('k', 'SECRET', NaN).then(() => null, e => e);
		expect(error).toBeInstanceOf(Error);
		expect(Object.keys(error)).toEqual([]);
		expect(`${error.message}${error.stack}`).not.toContain('SECRET');
	});

	test('本物の失敗（メモリ不足・つながらない・切れた）を、決まった符号で見分けられる。値は残らない', async () => {
		const failure = async (redis: Redis.Redis) => {
			const error = await new RedisAuthStore(redis).put('k', 'SECRET', now() + 300).then(() => null, e => e);
			expect(Object.keys(error)).toEqual([]);
			expect(error.stack).not.toContain('SECRET');
			return error.message;
		};
		await redisA.config('SET', 'maxmemory', '1');
		try {
			expect(await failure(redisA)).toBe('failed to write to Redis (OOM)');
		} finally {
			await redisA.config('SET', 'maxmemory', '0');
		}
		const refused = new Redis.Redis({ host: '127.0.0.1', port: 1, maxRetriesPerRequest: 1 });
		refused.on('error', () => {});
		expect(await failure(refused)).toBe('failed to write to Redis (MaxRetriesPerRequestError)');
		refused.disconnect();
		const closed = new Redis.Redis(url!);
		await closed.ping();
		closed.disconnect();
		expect(await failure(closed)).toBe('failed to write to Redis (connection closed)');
	});

	test('SET NX EX：同じ引換券を同時に出しても置き換わらず、期限が付く', async () => {
		const [a, b] = [new ConcrntProofStore(redisA), new ConcrntProofStore(redisB)];
		await Promise.all([a.issue('identity', identity, 'tok'), b.issue('identity', { ...identity, name: 'べつ' }, 'tok')]);
		const before = await a.read('identity', 'tok');
		const again = await a.issue('identity', { ...identity, name: 'あと' }, 'tok');
		expect(await a.read('identity', 'tok')).toEqual(before);
		expect(again.expiresAt).toBeLessThanOrEqual(now() + 3600);
		expect(again.expiresAt).toBeGreaterThan(now() + 3500);
	});

	test('MULTI：同時に 20 回 attempt しても、許すのは 5 回まで。数に期限が付く', async () => {
		const [a, b] = [new ConcrntProofStore(redisA), new ConcrntProofStore(redisB)];
		await a.issue('second-factor', { userId: 'u1', ccid: 'c1' }, 'tok');
		const results = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? a : b).attempt('tok')));
		expect(results.filter(r => r.allowed)).toHaveLength(5);
		const [key] = await redisA.keys('hata:concrnt-signin:proof-attempt:*');
		expect(await redisA.ttl(key)).toBeGreaterThan(0);
		expect(await a.fail('tok')).toEqual({ expired: true });
		expect(await b.read('second-factor', 'tok')).toBeNull();
	});

	test('MULTI：second-factor を同時に consume しても 1 つだけで、並んで issue しても生き返らない', async () => {
		const [a, b] = [new ConcrntProofStore(redisA), new ConcrntProofStore(redisB)];
		const data = { userId: 'u1', ccid: 'c1' };
		for (let i = 0; i < 30; i++) {
			const token = `tok${i}`;
			await a.issue('second-factor', data, token);
			const [x, , y] = await Promise.all([a.consume('second-factor', token), b.issue('second-factor', data, token), b.consume('second-factor', token), a.issue('second-factor', data, token)]);
			expect([x, y].filter(v => v != null)).toEqual([data]);
			await b.issue('second-factor', data, token);
			expect(await a.read('second-factor', token)).toBeNull();
			expect(await b.consume('second-factor', token)).toBeNull();
		}
		for (const key of await redisA.keys('*')) expect(await redisA.ttl(key), key).toBeGreaterThan(0);
	});

	test.each([0, 200])('poll：同時に 2 つ（控えが %i ms 遅れても）、どちらも同じ内容で first は 1 つだけ', async ms => {
		const services = [serviceOn(redisA), serviceOn(redisB)];
		if (ms > 0) {
			for (const redis of [redisA, redisB]) {
				const original = redis.set.bind(redis) as (...args: unknown[]) => Promise<'OK' | null>;
				vi.spyOn(redis, 'set').mockImplementation((async (...args: unknown[]) => {
					if (String(args[0]).startsWith('hata:concrnt-signin:delivery:')) await new Promise(r => setTimeout(r, ms));
					return await original(...args);
				}) as never);
			}
		}
		for (let i = 0; i < (ms > 0 ? 3 : 30); i++) {
			const app = createFakeConcrntApp();
			const started = await services[0].start({ purpose: 'signin', mode: 'switch' });
			expect(await Promise.all(services.map(s => s.poll(started.pollToken, { purpose: 'signin' })))).toEqual([null, null]);
			await services[1].receivePost({ id_token: app.approve(started.postUri) });
			const results = await Promise.all(services.map(s => s.poll(started.pollToken, { purpose: 'signin' })));
			for (const r of results) expect(r).toMatchObject({ status: 'ok', identity: { ccid: app.ccid } });
			expect(results.filter(r => r!.first)).toHaveLength(1);
			expect(results[0]!.proofToken).toBe(results[1]!.proofToken);
		}
		// 残る鍵には、どれも期限が付いている
		for (const key of await redisA.keys('*')) expect(await redisA.ttl(key), key).toBeGreaterThan(0);
	});
});
