/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Readable } from 'node:stream';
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

const DAY = 1000 * 60 * 60 * 24;
const HOST = 'metadata-save.test';
const lockKey = `fetchInstanceMetadata:mutex:v2:${HOST}`;
const STORED = new Date(Date.now() - DAY * 10);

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
	await db?.getRepository(MiInstance).delete({ host: HOST });
	await redis?.del(lockKey, `kvcache:federatedInstance:${HOST}`);
	redis?.disconnect();
	await db?.destroy();
});

/** 保存の前の検査を入れる前の fetchInstanceMetadata の写し */
async function legacyFetch(this: any, instance: MiInstance, force = false): Promise<void> {
	const host = instance.host;
	if (!force && instance.infoUpdatedAt instanceof Date) {
		const elapsed = Date.now() - instance.infoUpdatedAt.getTime();
		if (elapsed >= 0 && elapsed < DAY) return;
	}
	if (!force && await this.tryLock(host) === '1') return;
	try {
		if (!force) {
			const _instance = await this.federatedInstanceService.fetchOrRegister(host);
			if (_instance && _instance.infoUpdatedAt && (Date.now() - _instance.infoUpdatedAt.getTime() < DAY)) return;
		}
		const [info, dom, manifest] = await Promise.all([
			this.fetchNodeinfo(instance).catch(() => null),
			this.fetchDom(instance).catch(() => null),
			this.fetchManifest(instance).catch(() => null),
		]);
		const [favicon, icon, themeColor, name, description] = await Promise.all([
			this.fetchFaviconUrl(instance, dom).catch(() => null),
			this.fetchIconUrl(instance, dom, manifest).catch(() => null),
			this.getThemeColor(info, dom, manifest).catch(() => null),
			this.getSiteName(info, dom, manifest).catch(() => null),
			this.getDescription(info, dom, manifest).catch(() => null),
		]);
		const updates = { infoUpdatedAt: new Date() } as Record<string, any>;
		if (info) {
			updates.softwareName = typeof info.software?.name === 'string' ? info.software.name.toLowerCase() : '?';
			updates.softwareVersion = info.software?.version;
			updates.openRegistrations = info.openRegistrations;
			updates.maintainerName = info.metadata ? info.metadata.maintainer ? (info.metadata.maintainer.name ?? null) : null : null;
			updates.maintainerEmail = info.metadata ? info.metadata.maintainer ? (info.metadata.maintainer.email ?? null) : null : null;
		}
		if (name) updates.name = name;
		if (description) updates.description = description;
		if (icon ?? favicon) updates.iconUrl = (icon && !icon.includes('data:image/png;base64')) ? icon : favicon;
		if (favicon) updates.faviconUrl = favicon;
		if (themeColor) updates.themeColor = themeColor;
		await this.federatedInstanceService.update(instance.id, updates);
	} catch (e) {
		this.logger.error(`Failed to update metadata of ${instance.host}: ${e}`);
	} finally {
		await this.unlock(host);
	}
}

/** 相手のサーバーが返す物。undefined の口は失敗する */
type Remote = { nodeinfo?: unknown; html?: string; manifest?: unknown; faviconIco?: boolean };

const before = {
	softwareName: 'misskey', softwareVersion: '2024.1.0', openRegistrations: true, name: 'old name', description: 'old description',
	maintainerName: 'old maintainer', maintainerEmail: 'old@example.test', iconUrl: 'https://old.test/icon', faviconUrl: 'https://old.test/favicon', themeColor: '#000000',
};

async function setup(remote: Remote, stored: Partial<MiInstance> = before) {
	await redis.del(lockKey, `kvcache:federatedInstance:${HOST}`);
	await db.getRepository(MiInstance).delete({ host: HOST });
	await db.getRepository(MiInstance).insert({ id: 'metadatasave', host: HOST, firstRetrievedAt: new Date(0), infoUpdatedAt: STORED, ...stored });

	const requests: string[] = [];
	const reply = (value: unknown) => {
		if (value === undefined) throw new Error('unreachable');
		return JSON.parse(JSON.stringify(value));
	};
	const http = {
		getJson: async (url: string, ...rest: unknown[]) => {
			requests.push(`GET ${url} ${JSON.stringify(rest)}`);
			if (url.endsWith('/.well-known/nodeinfo')) return { links: [{ rel: 'http://nodeinfo.diaspora.software/ns/schema/2.1', href: `https://${HOST}/nodeinfo/2.1` }] };
			return reply(url.endsWith('/nodeinfo/2.1') ? remote.nodeinfo : remote.manifest);
		},
		send: async (url: string, args: { method: string }, ...rest: unknown[]) => {
			requests.push(`${args.method} ${url} ${JSON.stringify([args, ...rest])}`);
			if (args.method === 'GET') return { ok: true, body: Readable.from([reply(remote.html)]) };
			return { ok: remote.faviconIco ?? false };
		},
	};
	const instances = new FederatedInstanceService(redis, db.getRepository(MiInstance).extend(miRepository as never) as never, new UtilityService({} as never, {} as never), {} as never);
	federated.push(instances);
	const errors: string[] = [];
	const log = { info: () => {}, succ: () => {}, error: (message: string) => { errors.push(message); } };
	const service = new FetchInstanceMetadataService(http as never, { getLogger: () => log } as never, instances, redis);
	return { service, instances, requests, errors };
}

async function readRow() {
	const { infoUpdatedAt, ...row } = await db.getRepository(MiInstance).findOneByOrFail({ host: HOST });
	return { refreshed: infoUpdatedAt!.getTime() > STORED.getTime(), row };
}

/** 受信や配送の成功を続けて times 件。processor と同じく、キャッシュから読んだ行を渡す */
async function run(legacy: boolean, remote: Remote, { times = 5, stored, force }: { times?: number; stored?: Partial<MiInstance>; force?: boolean } = {}) {
	const f = await setup(remote, stored);
	for (let i = 0; i < times; i++) {
		const given = await f.instances.fetchOrRegister(HOST);
		await (legacy ? legacyFetch.call(f.service, given, force) : f.service.fetchInstanceMetadata(given, force));
	}
	return { requests: f.requests, errors: f.errors, lock: await redis.get(lockKey), ...await readRow() };
}

/** want が all の中に、同じ順で全部あるか */
function isSubsequence(want: string[], all: string[]) {
	let i = 0;
	for (const line of all) if (line === want[i]) i++;
	return i === want.length;
}

/** 同じ入力を前と後に流す。前に保存できた物は同じ行・同じ要求、できなかった物は 1 回ぶんの要求とソフトの欄がそのままなことを見る */
async function compare(remote: Remote, stored?: Partial<MiInstance>) {
	const old = await run(true, remote, { stored });
	const now = await run(false, remote, { stored });
	expect(isSubsequence(now.requests, old.requests)).toBe(true);
	expect(now.refreshed).toBe(true);
	expect(now.lock).toBeNull();
	if (old.refreshed) {
		expect(now).toEqual(old);
	} else {
		expect(old.requests).toHaveLength(now.requests.length * 5);
		expect(now.row).toMatchObject({ softwareName: old.row.softwareName, softwareVersion: old.row.softwareVersion });
	}
	return { old, now };
}

const node = (over: Record<string, unknown> = {}, metadata: Record<string, unknown> = {}) => ({
	software: { name: 'Misskey', version: '2026.1.0' }, openRegistrations: false,
	metadata: { nodeName: 'remote', nodeDescription: 'about', maintainer: { name: 'admin', email: 'admin@example.test' }, themeColor: '#ff0000', ...metadata },
	...over,
});
const link = (rel: string, href: string) => `<link rel="${rel}" href="${href}">`;
const good: Remote = { nodeinfo: node(), html: `<html><head>${link('icon', '/favicon.png')}</head></html>`, manifest: { name: 'manifest', icons: [{ src: '/icon.png' }] } };
const urlOf = (length: number) => { const base = `https://${HOST}/`; return base + 'a'.repeat(length - base.length); };

const odd = (length: number): unknown[] => [
	undefined, null, '', ' ', 'x', 'a'.repeat(length), 'a'.repeat(length) + '   ', 'a'.repeat(length + 1), 'a'.repeat(length) + ' b', 'a'.repeat(length) + '\n',
	'😀'.repeat(length), '😀'.repeat(length + 1), 'a' + '😀'.repeat(length), '\ud800', '\ud800'.repeat(length), 'a\0b', 'a'.repeat(length) + '\0',
	0, 1, 1.5, true, false, [], ['a', 'b'], ['a'.repeat(length)], {}, { a: 1 }, { a: 'a'.repeat(length) },
];

describe('サーバー情報の保存の失敗（FO-01・FI-01）', () => {
	const columns: [string, number, (value: unknown) => Remote][] = [
		['softwareName', 64, value => ({ ...good, nodeinfo: node({ software: { name: value, version: '1' } }) })],
		['softwareVersion', 64, value => ({ ...good, nodeinfo: node({ software: { name: 'x', version: value } }) })],
		['maintainerName', 128, value => ({ ...good, nodeinfo: node({}, { maintainer: { name: value, email: 'x' } }) })],
		['maintainerEmail', 256, value => ({ ...good, nodeinfo: node({}, { maintainer: { name: 'x', email: value } }) })],
		['name', 256, value => ({ ...good, nodeinfo: node({}, { nodeName: value }) })],
		['name と description（manifest から）', 256, value => ({ ...good, nodeinfo: node({ metadata: {} }), manifest: { name: value } })],
		['description', 4096, value => ({ ...good, nodeinfo: node({}, { nodeDescription: value }) })],
		['themeColor', 64, value => ({ ...good, nodeinfo: node({}, { themeColor: value }) })],
	];
	test.each(columns)('%s：前に保存できた値は同じ行になり、できなかった値は 1 回で止まる', async (_, length, remote) => {
		let failed = 0;
		for (const value of odd(length)) {
			const { old } = await compare(remote(value));
			if (!old.refreshed) failed++;
		}
		if (_ !== 'themeColor') expect(failed).toBeGreaterThan(0);
	}, 60000);

	test('openRegistrations：DB が読む字は前と同じに入り、読めない物だけ今の値を残す', async () => {
		const values = [
			undefined, null, true, false, 0, 1, 2, -1, 1.5, '', ' ', 'true', 'TRUE', ' true ', '\ttrue\n', '\u00a0true', 't', 'tr', 'tru', 'truee', 'f', 'fa', 'fal', 'fals', 'false',
			'y', 'ye', 'yes', 'n', 'no', 'o', 'on', 'of', 'off', '1', '0', '01', 'open', 'closed', 'null', 'a\0b', [], [true], {}, { a: true },
		];
		const failed: unknown[] = [];
		for (const value of values) {
			const { old, now } = await compare({ ...good, nodeinfo: node({ openRegistrations: value }) });
			if (old.refreshed) continue;
			failed.push(value);
			expect(now.row).toMatchObject({ openRegistrations: true, name: 'remote', maintainerName: 'admin' });
			expect(now.errors).toEqual([]);
		}
		expect(failed).toContain('closed');
		expect(failed).not.toContain('yes');
	}, 60000);

	test('icon と favicon：収まる物だけを入れ、長すぎる icon の代わりに favicon を使う', async () => {
		const short = urlOf(256);
		const long = urlOf(257);
		const png = `data:image/png;base64,${'A'.repeat(300)}`;
		const shortPng = 'data:image/png;base64,AAAA';
		const svg = `data:image/svg+xml,${'a'.repeat(300)}`;
		for (const icon of [undefined, short, long, png, shortPng, svg]) {
			for (const favicon of [undefined, short, long, png, shortPng, svg]) {
				const { old, now } = await compare({ nodeinfo: node(), html: favicon ? link('icon', favicon) : '', manifest: { icons: icon ? [{ src: icon }] : [] } });
				if (old.refreshed) continue;
				const faviconUrl = [short, shortPng].find(url => url === favicon);
				expect(now.row.faviconUrl).toBe(faviconUrl ?? before.faviconUrl);
				expect(now.row.iconUrl).toBe(icon === short ? short : faviconUrl ?? before.iconUrl);
				expect(now.row.name).toBe('remote');
				expect(now.errors).toEqual([]);
			}
		}
	}, 60000);

	test('長い名前・説明・管理者名は、字の対を壊さずに切り詰める', async () => {
		const { now } = await compare({ ...good, nodeinfo: node({}, {
			nodeName: 'a' + '😀'.repeat(300), nodeDescription: '説'.repeat(5000), maintainer: { name: '😀'.repeat(129), email: 'a'.repeat(257) },
		}) });
		expect(now.row).toMatchObject({
			name: 'a' + '😀'.repeat(255), description: '説'.repeat(4096), maintainerName: '😀'.repeat(128), maintainerEmail: before.maintainerEmail,
			iconUrl: `https://${HOST}/icon.png`, faviconUrl: `https://${HOST}/favicon.png`, openRegistrations: false,
		});
	});

	test('300 字の favicon：5 件のやり取りで、前は 20 件の要求、いまは 4 件', async () => {
		const { old, now } = await compare({ ...good, html: link('icon', urlOf(300)) });
		expect(old.requests).toHaveLength(20);
		expect(now.requests).toHaveLength(4);
	});

	test('NUL 文字：取得の時刻だけが進み、ほかの列は前と同じに残る', async () => {
		const { old, now } = await compare({ ...good, nodeinfo: node({}, { nodeName: 'a\0b' }) });
		expect(now.row).toEqual(old.row);
		expect(now.errors).toEqual(old.errors.slice(0, 1));
	});

	test('取得が全部失敗したときは、前と同じく時刻だけを進める', async () => {
		const { old, now } = await compare({});
		expect(old.refreshed).toBe(true);
		expect(now.row).toMatchObject(before);
	});

	test('ソフトによる配送の停止と、ソフトの名前で決まる問い合わせは、前と変わらない', async () => {
		const utility = (versionRange: string) => new UtilityService({} as never, { deliverSuspendedSoftware: [{ software: 'misskey', versionRange }] } as never);
		const remotes: Remote[] = [
			{ ...good, html: link('icon', urlOf(300)) },
			{ ...good, nodeinfo: node({ software: { name: 'misskey', version: '2026.1.0'.padEnd(65, 'x') } }) },
			{ ...good, nodeinfo: node({ software: { name: 'other', version: 'x'.repeat(65) } }) },
			{ ...good, nodeinfo: node({ software: { name: 'x'.repeat(65), version: '1' } }) },
		];
		for (const remote of remotes) {
			for (const stored of [before, { ...before, softwareVersion: null }, {}]) {
				const { old, now } = await compare(remote, stored);
				expect(old.refreshed).toBe(false);
				for (const range of ['<2025.0.0', '>=2025.0.0', '*']) {
					expect(utility(range).isDeliverSuspendedSoftware(now.row)).toEqual(utility(range).isDeliverSuspendedSoftware(old.row));
				}
			}
		}
		const kept = await run(false, remotes[1]);
		expect(utility('<2025.0.0').isDeliverSuspendedSoftware(kept.row)).toBeDefined();
	}, 60000);

	test('同時に来ても、取りに行くのは 1 回だけ', async () => {
		const remote = { ...good, html: link('icon', urlOf(300)) };
		const f = await setup(remote);
		const given = await f.instances.fetchOrRegister(HOST);
		await Promise.all(Array.from({ length: 10 }, () => f.service.fetchInstanceMetadata(given)));
		await f.service.fetchInstanceMetadata(given); // 渡された行が古いままでも、鍵のあとの確かめで帰る
		expect(f.requests).toHaveLength(4);
	});

	test('force は、保存に失敗したあとも毎回取りに行く', async () => {
		const remote = { ...good, nodeinfo: node({}, { nodeName: 'a\0b' }) };
		const old = await run(true, remote, { force: true, times: 3 });
		const now = await run(false, remote, { force: true, times: 3 });
		expect(now.requests).toEqual(old.requests);
		expect(now.requests).toHaveLength(12);
		expect(now.row).toEqual(old.row);
	});

	test('時刻だけの書き込みも失敗したら、前と同じに記録して鍵を外す', async () => {
		const results = [];
		for (const legacy of [true, false]) {
			const f = await setup(good);
			const given = await f.instances.fetchOrRegister(HOST);
			const update = vi.spyOn(f.instances, 'update').mockRejectedValueOnce(new Error('first')).mockRejectedValue(new Error('second'));
			await (legacy ? legacyFetch.call(f.service, given) : f.service.fetchInstanceMetadata(given));
			expect(update).toHaveBeenCalledTimes(legacy ? 1 : 2);
			results.push({ requests: f.requests, errors: f.errors, lock: await redis.get(lockKey), ...await readRow() });
		}
		expect(results[1]).toEqual(results[0]);
		expect(results[1].refreshed).toBe(false);
		expect(results[1].lock).toBeNull();
		expect(results[1].errors).toEqual([`Failed to update metadata of ${HOST}: Error: first`]);
	});
});
