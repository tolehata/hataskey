/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as Bull from 'bullmq';
import { Not, type DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { FederatedInstanceService } from '@/core/FederatedInstanceService.js';
import { UtilityService } from '@/core/UtilityService.js';
import { MiInstance, miRepository } from '@/models/_.js';
import { StatusError } from '@/misc/status-error.js';
import { DeliverProcessorService } from '@/queue/processors/DeliverProcessorService.js';
import { InboxProcessorService } from '@/queue/processors/InboxProcessorService.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 変更前の処理を写して、同じ DB で比べる。 */

// 停止したサーバーへの配送を、1 時間の一覧だけで決めていた版と比べる。送る所は差し替え、外へは何も送らない。
const MINUTE = 1000 * 60;
const DAY = MINUTE * 60 * 24;
const START = new Date('2026-12-25T00:00:00Z').getTime();
const SUFFIX = '.dsh.example';
type State = MiInstance['suspensionState'];

let db: DataSource;
const federated: FederatedInstanceService[] = [];
const instances = () => db.getRepository(MiInstance).extend(miRepository as never) as any;
const clear = () => db.getRepository(MiInstance).createQueryBuilder().delete().where('host LIKE :host', { host: `%${SUFFIX}` }).execute();
const stateOf = async (host: string) => (await db.getRepository(MiInstance).findOneByOrFail({ host: host + SUFFIX })).suspensionState;

beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
}, 60000);
afterAll(async () => {
	if (db == null) return;
	await clear();
	await db.destroy();
});
beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: START });
	await clear();
});
afterEach(() => {
	vi.useRealTimers();
	for (const service of federated.splice(0)) service.dispose();
});

const insert = (host: string, patch: Partial<MiInstance> = {}) => db.getRepository(MiInstance)
	.insert({ id: `dsh${host}`, host: host + SUFFIX, firstRetrievedAt: new Date(START), ...patch });

/** 期限だけを時計に合わせてまねる Redis */
function createRedis() {
	const values = new Map<string, { value: string; until: number }>();
	return {
		get: async (key: string) => {
			const entry = values.get(key);
			return entry != null && entry.until > Date.now() ? entry.value : null;
		},
		set: async (key: string, value: string, _: 'EX', seconds: number) => { values.set(key, { value, until: Date.now() + (seconds * 1000) }); },
	};
}

/** 変更前の process の写し */
async function oldProcess(this: any, job: Bull.Job<any>): Promise<string> {
	const { host } = new URL(job.data.to);
	if (!this.utilityService.isFederationAllowedUri(job.data.to)) return 'skip (blocked)';

	const suspendedHosts = await this.suspendedHostsCache.fetch(async () => {
		const found = await this.instancesRepository.find({ where: { suspensionState: Not('none') }, select: { host: true } });
		return new Set(found.map((instance: MiInstance) => instance.host));
	});
	if (suspendedHosts.has(this.utilityService.toPuny(host))) return 'skip (suspended)';

	const i = await (this.meta.enableStatsForFederatedInstances
		? this.federatedInstanceService.fetchOrRegister(host)
		: this.federatedInstanceService.fetch(host));
	if (i != null && this.utilityService.isDeliverSuspendedSoftware(i)) return 'skip (software suspended)';

	try {
		await this.apRequestService.signedPost(job.data.user, job.data.to, job.data.content, job.data.digest);
		process.nextTick(async () => {
			if (i == null) return;
			if (i.isNotResponding) this.federatedInstanceService.update(i.id, { isNotResponding: false, notRespondingSince: null });
			if (this.meta.enableStatsForFederatedInstances) this.fetchInstanceMetadataService.fetchInstanceMetadata(i);
		});
		return 'Success';
	} catch (res) {
		this.federatedInstanceService.fetchOrRegister(host).then((i: MiInstance) => {
			if (!i.isNotResponding) {
				this.federatedInstanceService.update(i.id, { isNotResponding: true, notRespondingSince: new Date() });
			} else if (i.notRespondingSince) {
				if (i.suspensionState === 'none' && i.notRespondingSince.getTime() <= Date.now() - 1000 * 60 * 60 * 24 * 7) {
					this.federatedInstanceService.update(i.id, { suspensionState: 'autoSuspendedForNotResponding' });
				}
			} else {
				this.federatedInstanceService.update(i.id, { notRespondingSince: new Date() });
			}
		});
		if (res instanceof StatusError) {
			if (!res.isRetryable) {
				if (job.data.isSharedInbox && res.statusCode === 410) {
					this.federatedInstanceService.fetchOrRegister(host).then((i: MiInstance) => {
						this.federatedInstanceService.update(i.id, { suspensionState: 'goneSuspended' });
					});
					throw new Bull.UnrecoverableError(`${host} is gone`);
				}
				throw new Bull.UnrecoverableError(`${res.statusCode} ${res.statusMessage}`);
			}
			throw new Error(`${res.statusCode} ${res.statusMessage}`);
		}
		throw res;
	}
}

type Response = 'ok' | 'down' | number;

/** 1 つのプロセス。redis を共有すると、同じサーバーの別のプロセスになる */
function createProcess(options: { old?: boolean; stats?: boolean; redis?: ReturnType<typeof createRedis> } = {}) {
	const meta = { federation: 'all', federationHosts: [], blockedHosts: [`blocked${SUFFIX}`], deliverSuspendedSoftware: [], enableStatsForFederatedInstances: options.stats ?? true } as any;
	const utility = new UtilityService({ host: 'local.example' } as never, meta);
	let ids = 0;
	const service = new FederatedInstanceService(options.redis ?? createRedis() as any, instances(), utility, { gen: () => `dshgen${ids++}` } as never);
	federated.push(service);

	// 待たれない更新も、次の一手の前に終わらせる
	const pending = new Set<Promise<unknown>>();
	const tracked = Object.fromEntries((['fetch', 'fetchOrRegister', 'update'] as const).map(name => [name, (...args: any[]) => {
		const promise = (service[name] as any)(...args) as Promise<unknown>;
		const done = promise.catch(() => {}).then(() => { pending.delete(done); });
		pending.add(done);
		return promise;
	}])) as any;
	const settle = async () => {
		for (let quiet = 0; quiet < 2; quiet++) {
			await new Promise(resolve => setImmediate(resolve));
			if (pending.size > 0) {
				await Promise.all(pending);
				quiet = -1;
			}
		}
	};

	const requests: string[] = [];
	const metadata: string[] = [];
	let respond: Response = 'ok';
	const signedPost = async (user: any, url: string, content: string, digest: string) => {
		requests.push(JSON.stringify([user, url, content, digest]));
		if (respond === 'down') throw new Error('connect ECONNREFUSED');
		if (respond !== 'ok') throw new StatusError(`${respond}`, respond, 'failed');
	};
	const chart = { deliverSucc: vi.fn(), deliverFail: vi.fn(), deliverd: vi.fn(), requestSent: vi.fn() };
	const processor = new DeliverProcessorService(
		meta, instances(), utility, tracked, { fetchInstanceMetadata: async (i: MiInstance) => { metadata.push(i.host); } } as never, { signedPost } as never,
		chart as never, chart as never, chart as never, { logger: { createSubLogger: () => ({}) } } as never,
	);
	const run = options.old ? oldProcess.bind(processor) : processor.process;

	return {
		requests, metadata, service,
		async deliver(host: string, response: Response = 'ok', label = '', isSharedInbox = true) {
			respond = response;
			const data = { user: { id: 'alice' }, content: `{"n":"${label}"}`, digest: `d${label}`, to: `https://${host}${SUFFIX}/inbox`, isSharedInbox };
			const result = await run({ data } as never).catch((error: Error) => `${error.name}: ${error.message}`);
			await settle();
			return result;
		},
		/** 管理者の停止・再開（admin/federation/update-instance と同じ呼び方） */
		setState: (host: string, suspensionState: State) => service.update(`dsh${host}`, { suspensionState }),
		/** 相手から届いたとき（受信の処理を実物で通す） */
		async receive(host: string) {
			const i = await service.fetch(host + SUFFIX);
			if (i == null) return;
			await InboxProcessorService.prototype.performUpdateInstance.call({ federatedInstanceService: service } as never, i.id, {
				latestRequestReceivedAt: new Date(), shouldUnsuspend: i.suspensionState === 'autoSuspendedForNotResponding',
			});
		},
	};
}

function isSubsequence(part: string[], whole: string[]) {
	let i = 0;
	for (const value of whole) if (i < part.length && part[i] === value) i++;
	return i === part.length;
}

describe('停止したサーバーへの配送', () => {
	test('none 以外の状態は全部、一覧が切り替わる前でも止まる', async () => {
		const states = db.getMetadata(MiInstance).findColumnWithPropertyName('suspensionState')!.enum as State[];
		expect([...states].sort()).toEqual(['autoSuspendedForNotResponding', 'goneSuspended', 'manuallySuspended', 'none']);
		for (const state of states) {
			for (const old of [true, false]) {
				await clear();
				await insert('a');
				const p = createProcess({ old });
				expect(await p.deliver('a')).toBe('Success');
				await p.setState('a', state);
				expect(await p.deliver('a')).toBe(old || state === 'none' ? 'Success' : 'skip (suspended)');
				// 1 時間の一覧が切り替わったあとは、前の版とまったく同じ
				vi.setSystemTime(Date.now() + (61 * MINUTE));
				expect(await p.deliver('a')).toBe(state === 'none' ? 'Success' : 'skip (suspended)');
			}
		}
	});

	test('410 のあと、同じサーバーの待ちのジョブは送らない', async () => {
		const count = async (old: boolean) => {
			await clear();
			await insert('a');
			const p = createProcess({ old });
			expect(await p.deliver('a', 410)).toBe(`UnrecoverableError: a${SUFFIX} is gone`);
			for (let i = 0; i < 5; i++) await p.deliver('a', 410, `${i}`);
			expect(await stateOf('a')).toBe('goneSuspended');
			return p.requests.length;
		};
		expect(await count(true)).toBe(6);
		expect(await count(false)).toBe(1);
	});

	test('1 週間の不通で止まったサーバーは、相手から届けば、これまでどおり戻る', async () => {
		for (const old of [true, false]) {
			await clear();
			await insert('a', { isNotResponding: true, notRespondingSince: new Date(START - (8 * DAY)) });
			const p = createProcess({ old });
			expect(await p.deliver('a', 'down')).toBe('Error: connect ECONNREFUSED');
			expect(await stateOf('a')).toBe('autoSuspendedForNotResponding');
			// 配送が通っても、停止は前の版でも解けない（解くのは受信だけ）
			expect(await p.deliver('a')).toBe(old ? 'Success' : 'skip (suspended)');
			expect(await stateOf('a')).toBe('autoSuspendedForNotResponding');
			await p.receive('a');
			expect(await stateOf('a')).toBe('none');
			expect(await p.deliver('a')).toBe('Success');
		}
	});

	test('統計を切っているときと、サーバーの記録が無いときは、前の版と同じ', async () => {
		const run = async (old: boolean) => {
			await clear();
			await insert('a');
			const off = createProcess({ old, stats: false });
			const results = [await off.deliver('a'), await off.deliver('unknown')];
			await off.setState('a', 'manuallySuspended');
			results.push(await off.deliver('a'), await off.deliver('unknown'), await off.deliver('blocked'));
			vi.setSystemTime(Date.now() + (61 * MINUTE));
			results.push(await off.deliver('a'), await off.deliver('unknown'));
			return { results, requests: off.requests, metadata: off.metadata };
		};
		const old = await run(true);
		expect(old.results).toEqual(['Success', 'Success', 'Success', 'Success', 'skip (blocked)', 'skip (suspended)', 'Success']);
		expect(await run(false)).toEqual(old);
	});

	test('はじめて送るサーバーは、登録してそのまま送る', async () => {
		const p = createProcess();
		expect(await p.deliver('new')).toBe('Success');
		expect(await stateOf('new')).toBe('none');
	});

	test('別のプロセスで停止・再開しても、3 分で追いつく', async () => {
		await insert('a');
		const redis = createRedis();
		const web = createProcess({ redis });
		const worker = createProcess({ redis });
		await worker.deliver('a');
		await web.setState('a', 'manuallySuspended');
		expect(await worker.deliver('a')).toBe('Success');
		vi.setSystemTime(Date.now() + (3 * MINUTE) + 1);
		expect(await worker.deliver('a')).toBe('skip (suspended)');
		await web.setState('a', 'none');
		expect(await worker.deliver('a')).toBe('skip (suspended)');
		vi.setSystemTime(Date.now() + (3 * MINUTE) + 1);
		expect(await worker.deliver('a')).toBe('Success');
	});

	test('乱数の配送・停止・再開・受信で、要求は前の版の並びの一部になり、停止の状態は同じになる', async () => {
		const total = { old: 0, new: 0 };
		for (let seed = 1; seed <= 25; seed++) {
			let a = seed;
			const int = (n: number) => {
				a = (a + 0x6D2B79F5) | 0;
				let t = Math.imul(a ^ (a >>> 15), 1 | a);
				t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
				return ((t ^ (t >>> 14)) >>> 0) % n;
			};
			// 応答は時刻ごとに決めておき、どちらの版にも同じ物を返す。gone だけが 410 を返す
			const steps = Array.from({ length: 60 }, () => ({
				host: ['a', 'b', 'gone', 'dead'][int(4)], action: int(10), wait: int(12) * MINUTE, response: (['ok', 'ok', 'down', 500, 404] as Response[])[int(5)],
			}));
			const run = async (old: boolean) => {
				await clear();
				vi.setSystemTime(START);
				for (const host of ['a', 'b', 'gone']) await insert(host);
				await insert('dead', { isNotResponding: true, notRespondingSince: new Date(START - (8 * DAY)) });
				const p = createProcess({ old });
				for (const [n, step] of steps.entries()) {
					vi.setSystemTime(Date.now() + step.wait);
					if (step.action === 0 && step.host !== 'gone') await p.setState(step.host, 'manuallySuspended');
					else if (step.action === 1 && step.host !== 'gone') await p.setState(step.host, 'none');
					else if (step.action === 2 && step.host !== 'gone') await p.receive(step.host);
					else {
						const before = await stateOf(step.host);
						const sent = p.requests.length;
						await p.deliver(step.host, step.host === 'gone' && step.action > 6 ? 410 : step.response, `${n}`);
						// 停止中のサーバーへは 1 通も送らない
						if (!old && before !== 'none') expect(p.requests.length).toBe(sent);
					}
				}
				const states = await Promise.all(['a', 'b', 'gone', 'dead'].map(stateOf));
				return { requests: p.requests, metadata: p.metadata, states };
			};
			const old = await run(true);
			const now = await run(false);
			expect(isSubsequence(now.requests, old.requests)).toBe(true);
			expect(isSubsequence(now.metadata, old.metadata)).toBe(true);
			// dead は、停止中の配送がたまたま通ったかどうかで、不通の始まりの記録が変わる。生きている 3 つは同じになる
			expect(now.states.slice(0, 3)).toEqual(old.states.slice(0, 3));
			total.old += old.requests.length;
			total.new += now.requests.length;
		}
		expect(total.old - total.new).toBeGreaterThan(20);
		expect(total.new).toBeGreaterThan(200);
	}, 120000);
});
