/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import * as Redis from 'ioredis';
import type { DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { FederatedInstanceService } from '@/core/FederatedInstanceService.js';
import { FetchInstanceMetadataService } from '@/core/FetchInstanceMetadataService.js';
import { UtilityService } from '@/core/UtilityService.js';
import { MiInstance, miRepository } from '@/models/_.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 変更前の処理を写して、同じ DB と Redis で比べる。 */

const HOUR = 1000 * 60 * 60;
const DAY = HOUR * 24;
const lockKey = (host: string) => `fetchInstanceMetadata:mutex:v2:${host}`;

let db: DataSource;
let redis: Redis.Redis;
const federated: FederatedInstanceService[] = [];

beforeAll(async () => {
	const config = loadConfig();
	db = await createPostgresDataSource(config).initialize();
	redis = new Redis.Redis(config.redis);
}, 60000);
afterEach(() => {
	vi.restoreAllMocks();
	for (const service of federated.splice(0)) service.dispose();
});
afterAll(async () => {
	redis?.disconnect();
	await db?.destroy();
});

/** 鍵の前に帰る処理を入れる前の fetchInstanceMetadata の写し。取りに行く中身は今の実装を使う。 */
async function legacyFetch(this: any, instance: MiInstance, force = false, waitForDiscovery = false): Promise<void> {
	const host = instance.host;
	const tryLock = async () => {
		this.redisClient.del(`fetchInstanceMetadata:mutex:${host}`);
		return await this.redisClient.set(lockKey(host), '1', 'EX', 30, 'GET');
	};

	if (!force && await tryLock() === '1') {
		if (waitForDiscovery && !instance.softwareName && !instance.infoUpdatedAt) await this.waitForFirstDiscovery(host);
		return;
	}
	if (!force) {
		const current = await this.federatedInstanceService.fetchOrRegister(host);
		if (current && current.infoUpdatedAt && (Date.now() - current.infoUpdatedAt.getTime() < DAY)) {
			await this.unlock(host);
			return;
		}
	}
	// ここから先（取得・保存・鍵を外す）は変えていないので、force で今の実装に渡す
	await FetchInstanceMetadataService.prototype.fetchInstanceMetadata.call(this, instance, true);
}

let serial = 0;

/** 1 つのサーバーを、本物の DB・Redis と、外へ出ない HTTP の代わりで用意する */
async function setup(host: string, stored: Date | null) {
	await redis.del(lockKey(host), `kvcache:federatedInstance:${host}`);
	await db.getRepository(MiInstance).delete({ host });
	await db.getRepository(MiInstance).insert({ id: `inst${serial++}`, host, firstRetrievedAt: new Date(0), infoUpdatedAt: stored });

	const requests: string[] = [];
	const http = {
		getJson: async (url: string) => {
			requests.push(`GET ${url}`);
			if (url.endsWith('/.well-known/nodeinfo')) return { links: [{ rel: 'http://nodeinfo.diaspora.software/ns/schema/2.1', href: `https://${host}/nodeinfo/2.1` }] };
			if (url.endsWith('/nodeinfo/2.1')) return { software: { name: 'Misskey', version: '1' }, openRegistrations: true, metadata: { nodeName: 'remote' } };
			return { name: 'manifest' };
		},
		getHtml: async (url: string) => { requests.push(`GET ${url}`); return '<html></html>'; },
		send: async (url: string, args: { method: string }) => { requests.push(`${args.method} ${url}`); return { ok: true }; },
	};
	const instances = new FederatedInstanceService(
		redis, db.getRepository(MiInstance).extend(miRepository as never) as never,
		new UtilityService({} as never, {} as never), { gen: () => `inst${serial++}` } as never,
	);
	federated.push(instances);
	const log = { info: () => {}, succ: () => {}, error: () => {} };
	const service = new FetchInstanceMetadataService(http as never, { getLogger: () => log } as never, instances, redis);
	return { service, instances, requests, given: await instances.fetchOrRegister(host) };
}

function lockCommands(sendCommand: { mock: { calls: any[][] } }) {
	return sendCommand.mock.calls.map(([command]) => `${command.name} ${String(command.args[0]).slice(redis.options.keyPrefix?.length ?? 0)}`).filter(line => line.includes('fetchInstanceMetadata:mutex'));
}

const cases: { name: string; age: number | null; force?: boolean; held?: boolean; skipsLock: boolean; fetches: boolean }[] = [
	{ name: '受け取ったばかり', age: 1000, skipsLock: true, fetches: false },
	{ name: '24 時間の 1 分前', age: DAY - 60000, skipsLock: true, fetches: false },
	{ name: '24 時間の 1 分後', age: DAY + 60000, skipsLock: false, fetches: true },
	{ name: '10 日前', age: DAY * 10, skipsLock: false, fetches: true },
	{ name: 'まだ取っていない', age: null, skipsLock: false, fetches: true },
	{ name: '未来の時刻', age: -HOUR, skipsLock: false, fetches: false },
	{ name: '新しいが force', age: 1000, force: true, skipsLock: true, fetches: true },
	{ name: '古くて、ほかが鍵を持っている', age: DAY * 10, held: true, skipsLock: false, fetches: false },
	{ name: '新しくて、ほかが鍵を持っている', age: 1000, held: true, skipsLock: true, fetches: false },
];

describe('サーバー情報の鍵を取る前に帰る処理の前と後（FO-02・FI-06）', () => {
	test.each(cases)('$name：相手への要求・DB の行・残る鍵が前と同じ', async ({ age, force, held, skipsLock, fetches }) => {
		const host = 'remote.test';
		const stored = age == null ? null : new Date(Date.now() - age);
		const run = async (legacy: boolean) => {
			const f = await setup(host, stored);
			if (held) await redis.set(lockKey(host), '1', 'EX', 30);
			const sendCommand = vi.spyOn(redis, 'sendCommand');
			await (legacy ? legacyFetch.call(f.service, f.given, force) : f.service.fetchInstanceMetadata(f.given, force));
			const locks = lockCommands(sendCommand as never);
			sendCommand.mockRestore();
			const { id: _, infoUpdatedAt, ...row } = await db.getRepository(MiInstance).findOneByOrFail({ host });
			return { locks, same: { requests: f.requests, row, refreshed: infoUpdatedAt?.getTime() !== stored?.getTime(), lock: await redis.get(lockKey(host)) } };
		};
		const before = await run(true);
		const after = await run(false);
		expect(after.same).toEqual(before.same);
		expect(after.same.requests).toHaveLength(fetches ? 5 : 0);
		expect(after.same.refreshed).toBe(fetches);

		const del = `del ${lockKey(host)}`;
		const old = held ? [] : [del];
		expect(before.locks).toEqual(force ? [del] : [`del fetchInstanceMetadata:mutex:${host}`, `set ${lockKey(host)}`, ...old]);
		expect(after.locks).toEqual(force ? [del] : skipsLock ? [] : [`set ${lockKey(host)}`, ...old]);
	});

	test('Redis から読み直した値（Date に戻したもの）でも、鍵を取らずに帰る', async () => {
		const { service, instances, requests } = await setup('remote.test', new Date(Date.now() - HOUR));
		await vi.waitFor(async () => expect(await redis.exists('kvcache:federatedInstance:remote.test')).toBe(1));
		instances.dispose();
		const other = new FederatedInstanceService(redis, { findOneBy: async () => { throw new Error('must come from redis'); } } as never, new UtilityService({} as never, {} as never), {} as never);
		federated.push(other);
		const given = await other.fetchOrRegister('remote.test');
		expect(given.infoUpdatedAt).toBeInstanceOf(Date);
		const sendCommand = vi.spyOn(redis, 'sendCommand');
		await service.fetchInstanceMetadata(given);
		expect(sendCommand).not.toHaveBeenCalled();
		expect(requests).toEqual([]);
	});

	test('渡された値だけが古いときは、鍵のあとの確かめで帰る', async () => {
		const { service, requests, given } = await setup('remote.test', new Date(Date.now() - HOUR));
		const tryLock = vi.spyOn(service, 'tryLock');
		await service.fetchInstanceMetadata({ ...given, infoUpdatedAt: new Date(Date.now() - DAY * 2) });
		expect(tryLock).toHaveBeenCalledTimes(1);
		expect(await redis.exists(lockKey('remote.test'))).toBe(0);
		expect(requests).toEqual([]);
	});

	test('境目は鍵のあとの確かめと同じで、Date でない・不正・未来の値は鍵を取る', async () => {
		const { service, instances, given } = await setup('remote.test', null);
		const now = Date.now();
		vi.spyOn(Date, 'now').mockReturnValue(now);
		vi.spyOn(instances, 'fetchOrRegister').mockResolvedValue({ ...given, infoUpdatedAt: new Date(now) });
		const tryLock = vi.spyOn(service, 'tryLock');
		const locks = async (infoUpdatedAt: unknown) => {
			tryLock.mockClear();
			await service.fetchInstanceMetadata({ ...given, infoUpdatedAt: infoUpdatedAt as Date });
			return tryLock.mock.calls.length;
		};
		expect(await locks(new Date(now))).toBe(0);
		expect(await locks(new Date(now - DAY + 1))).toBe(0);
		expect(await locks(new Date(now - DAY))).toBe(1);
		expect(await locks(new Date(now + 1))).toBe(1);
		expect(await locks(new Date(NaN))).toBe(1);
		expect(await locks(new Date(now).toISOString())).toBe(1);
		expect(await locks(now)).toBe(1);
		expect(await locks(null)).toBe(1);
		expect(await locks(undefined)).toBe(1);
	});
});
