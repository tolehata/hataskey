/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { MiUser } from '@/models/_.js';
import { HataskFlowerV2Service } from '@/core/HataskFlowerV2Service.js';
import { flowerDay, normalizeFlowerTodoTitle } from '@/core/hatask-flower-v2.js';
import StateEndpoint from '@/server/api/endpoints/hatask/flowers/state.js';

// 花の種類と目標時間の抽選を、どちらの台本でも同じにする。
const draw = vi.hoisted(() => ({ count: 0 }));
vi.mock('node:crypto', async importOriginal => ({
	...await importOriginal<typeof import('node:crypto')>(),
	randomInt: (min: number, max?: number) => max == null ? (draw.count++ * 7) % min : min + (draw.count++ * 13) % 40,
}));
vi.mock('@/core/NotificationService.js', () => ({ NotificationService: class {} }));

const userId = 'hkflowergrowth';
const minute = 60_000;
// 5/30 18:00（日本時間）から始め、日付またぎ 3 回と、6/1 の季節またぎを通す。
const startedAt = Date.parse('2031-05-30T09:00:00Z');

let db: DataSource;
beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
}, 60000);
afterAll(async () => { await db?.destroy(); });

async function clear() {
	await db.query('DELETE FROM "user" WHERE id=$1', [userId]);
	await db.query('DELETE FROM hatask_flower_festival WHERE "startsAt">=\'2030-01-01\'');
}

beforeEach(async () => {
	await clear();
	await db.getRepository(MiUser).insert({ id: userId, username: userId, usernameLower: userId } as never);
	draw.count = 0;
	vi.useFakeTimers({ toFake: ['Date'], now: startedAt });
});
afterEach(async () => {
	vi.useRealTimers();
	await clear();
});

type Query = (sql: string, params?: unknown[]) => Promise<never>;

function createService(Service: typeof HataskFlowerV2Service = HataskFlowerV2Service) {
	const sqls: string[] = [];
	const transactions = { count: 0 };
	// DB の now() も台本の時計に合わせ、流れた SQL を数える。
	const clocked = (query: Query): Query => (sql, params) => {
		sqls.push(sql);
		return query(sql.replaceAll('now()', `'${new Date().toISOString()}'::timestamptz`), params);
	};
	const query = clocked((sql, params) => db.query(sql, params) as Promise<never>);
	const transaction = <T>(callback: (m: EntityManager) => Promise<T>) => {
		transactions.count++;
		return db.transaction(m => callback({ query: clocked((sql, params) => m.query(sql, params) as Promise<never>) } as never));
	};
	let id = 0;
	const sent: unknown[] = [];
	const service = new Service({ query, transaction, manager: { query } } as never, { gen: () => `hkflower${String(++id).padStart(8, '0')}` } as never, {
		createNotificationAsync: async (...args: unknown[]) => { sent.push([new Date().toISOString(), ...args]); },
	} as never);
	return { service, sqls, sent, transactions, transaction };
}

// ToDo の達成（目標の 2%）で端数になる分は、足す順で最後の桁だけ変わるので丸めて比べる。
const rounded = <T>(value: T): T => JSON.parse(JSON.stringify(value), (key, v) => key === 'totalMinutes' ? Math.round(v * 1e6) / 1e6 : v);

async function dump() {
	const tables = {
		wallet: 'SELECT * FROM hatask_drop_wallet WHERE "userId"=$1',
		ledger: 'SELECT * FROM hatask_drop_ledger WHERE "userId"=$1 ORDER BY source,"sourceId"',
		todo: 'SELECT * FROM hatask_flower_todo WHERE "userId"=$1 ORDER BY id',
		harvest: 'SELECT * FROM hatask_flower_harvest WHERE "userId"=$1 ORDER BY id',
		publicFlower: 'SELECT id,"clientFlowerId",emoji,name,hanakotoba,"harvestedAt" FROM hatask_flower WHERE "userId"=$1 ORDER BY id',
		discovery: 'SELECT * FROM hatask_flower_discovery WHERE "userId"=$1 ORDER BY "speciesId"',
		participant: 'SELECT * FROM hatask_flower_participant WHERE "userId"=$1 ORDER BY "festivalId"',
		request: 'SELECT id,target FROM hatask_flower_request WHERE "userId"=$1 ORDER BY id',
		notice: 'SELECT * FROM hatask_flower_notice WHERE "userId"=$1 ORDER BY type,"sourceId"',
	};
	const rows: Record<string, unknown> = {};
	for (const [name, sql] of Object.entries(tables)) rows[name] = await db.query(sql, [userId]);
	rows.festival = await db.query('SELECT * FROM hatask_flower_festival WHERE "startsAt">=\'2030-01-01\' ORDER BY id');
	return rounded(rows);
}

type Mode = 'full' | 'light';

/** 1 人が画面を開いたまま過ごす 2 日あまり。毎分の同期と定期処理の間に、いつもの操作を挟む。 */
async function live(mode: Mode, Service?: typeof HataskFlowerV2Service) {
	const f = createService(Service);
	const seen: unknown[] = [], results: unknown[] = [];
	const counts: number[] = [];
	const at = (minutes: number, seconds = 0) => { vi.setSystemTime(startedAt + minutes * minute + seconds * 1000); };
	const todo = (id: string, text: string, done: boolean) => ({ id, text, done });
	const saveTodos = (previous: Record<string, unknown>[], next: Record<string, unknown>[]) => f.transaction(m => f.service.onTodosCommitted(m, userId, previous, next));
	const harvest = async () => {
		const [{ flower }] = await db.query('SELECT flower FROM hatask_drop_wallet WHERE "userId"=$1', [userId]);
		return f.service.harvest(userId, flower.id, '  はじめての花 ', 'Asia/Tokyo');
	};
	const actions: Record<number, () => Promise<unknown>> = {
		10: () => f.service.pour(userId, 'self', 'water-1', 'Asia/Tokyo'),
		15: () => saveTodos([], [todo('t1', '牛乳を買う', false)]),
		50: () => saveTodos([todo('t1', '牛乳を買う', false)], [todo('t1', '牛乳を買う', true), todo('t2', 'すぐ終わる', false)]),
		// 時間帯は最初の 1 回で決まり、ほかの端末の時間帯では変わらない。
		60: () => f.service.pour(userId, 'self', 'water-2', 'America/New_York'),
		61: () => f.service.pour(userId, 'self', 'water-2', 'America/New_York').catch(error => error.message),
		100: () => f.transaction(m => f.service.onJournalCommitted(m, userId, 'mood')),
		420: async () => {
			await db.query('INSERT INTO hatask_flower_festival(id,season,goal,total,"startsAt","endsAt","bloomedAt") VALUES($1,$2,1,1,$3,$4,$3)', ['2030-spring', 'spring', new Date('2030-03-01T00:00:00Z'), new Date('2030-06-01T00:00:00Z')]);
			await db.query('INSERT INTO hatask_flower_participant("festivalId","userId","updatedAt") VALUES($1,$2,$3)', ['2030-spring', userId, new Date('2030-04-01T00:00:00Z')]);
		},
		460: harvest,
		// 種を受け取っていない限定の花は、次の読みで季節の花に直る。
		700: () => db.query('DELETE FROM hatask_flower_participant WHERE "userId"=$1', [userId]),
		1500: () => f.service.pour(userId, 'self', 'water-3', 'Asia/Tokyo'),
		1510: () => f.transaction(m => f.service.onJournalCommitted(m, userId, 'meal')),
	};
	for (let i = 0; i <= 3300; i++) {
		// 移動中（画面を開いていない間）も、毎分の定期処理は動く。2 回目の留守の間に満開になる。
		const away = (i > 900 && i < 1440) || (i > 3000 && i < 3290);
		at(i);
		if (!away) {
			const before = f.sqls.length;
			const state = mode === 'full' ? await f.service.show(userId, 'Asia/Tokyo') : await f.service.showGrowth(userId, 'Asia/Tokyo');
			counts.push(f.sqls.length - before);
			seen.push([i, state.flower, state.drops]);
		}
		at(i, 20);
		if (actions[i] != null) results.push([i, await actions[i]()]);
		at(i, 30);
		await f.service.checkNotifications();
	}
	at(3301);
	results.push(['last', await f.service.show(userId, 'Asia/Tokyo')]);
	return { seen: rounded(seen), results: rounded(results), sent: f.sent, saved: await dump(), counts };
}

describe('お花の成長の軽い読み', () => {
	test('毎分の読みを軽くしても、画面の花・しずく・満開の知らせ・最後の DB が、毎回保存していたときと同じ', async () => {
		const before = await live('full');
		await clear();
		await db.getRepository(MiUser).insert({ id: userId, username: userId, usernameLower: userId } as never);
		draw.count = 0;
		const after = await live('light');

		expect(after.seen).toEqual(before.seen);
		expect(after.results).toEqual(before.results);
		expect(after.sent).toEqual(before.sent);
		expect(after.saved).toEqual(before.saved);

		// 台本が、確かめたい場面を通っていること。
		const saved = after.saved as Record<string, { type?: string; source?: string }[]>;
		expect(saved.ledger.filter(row => row.source === 'login')).toHaveLength(4);
		expect(saved.harvest).toHaveLength(1);
		expect(after.sent.map(args => (args as unknown[])[2])).toEqual(['hataskFlowerBloomed', 'hataskZukanUpdated', 'hataskFlowerBloomed']);
		expect(new Set(after.seen.map(row => (row as [number, { speciesId: string }])[1].speciesId)).size).toBe(3);

		// 保存の要る回（初回・日付またぎ 3 回・画面を開いている間の満開・限定の花の直し）だけ今までの経路を通り、あとは 1〜2 文で済む。
		expect(Math.min(...before.counts)).toBeGreaterThan(15);
		expect(after.counts.filter(count => count > 2)).toHaveLength(6);
	}, 220_000);

	test('軽い読みは書き込みも transaction も使わず、日付が変わった最初の 1 回だけ、同時に呼ばれてもしずくを 1 つ付ける', async () => {
		const f = createService();
		expect((await f.service.showGrowth(userId, 'Asia/Tokyo')).drops).toBe(1);
		f.sqls.length = 0;
		f.transactions.count = 0;
		vi.setSystemTime(startedAt + 359 * minute);
		const state = await f.service.showGrowth(userId, 'Asia/Tokyo');
		expect(Object.keys(state).sort()).toEqual(['drops', 'flower']);
		expect(state).toMatchObject({ drops: 1, flower: { totalMinutes: 359 } });
		expect(f.transactions.count).toBe(0);
		// 財布と台帳を別々に読むと、同時の付与の前の数を返しうる。
		expect(f.sqls).toHaveLength(1);
		expect(f.sqls.every(sql => sql.startsWith('SELECT'))).toBe(true);

		vi.setSystemTime(startedAt + 360 * minute);
		const drops = (await Promise.all(Array.from({ length: 4 }, () => f.service.showGrowth(userId, 'Asia/Tokyo')))).map(row => row.drops);
		expect(drops).toEqual([2, 2, 2, 2]);
		expect(await db.query('SELECT "sourceId" FROM hatask_drop_ledger WHERE "userId"=$1 AND source=$2 ORDER BY 1', [userId, 'login'])).toEqual([{ sourceId: '2031-05-30' }, { sourceId: '2031-05-31' }]);
	});

	test('時間帯が決まっていなければ、軽い読みでも最初の時間帯を保存する', async () => {
		const f = createService();
		await f.service.showGrowth(userId);
		await f.service.showGrowth(userId, 'America/New_York');
		await f.service.showGrowth(userId, 'Asia/Tokyo');
		expect(await db.query('SELECT timezone FROM hatask_drop_wallet WHERE "userId"=$1', [userId])).toEqual([{ timezone: 'America/New_York' }]);
	});

	test('state の API は、引数を付けたときだけ軽い読みを返す', async () => {
		const service = { show: vi.fn().mockResolvedValue('full'), showGrowth: vi.fn().mockResolvedValue('light') };
		const endpoint = new StateEndpoint(service as never);
		const call = (params: Record<string, unknown>) => endpoint.exec(params as never, { id: userId } as never, null, null);
		expect(await call({ timezone: 'Asia/Tokyo' })).toBe('full');
		expect(await call({ growthOnly: false })).toBe('full');
		expect(await call({ timezone: 'Asia/Tokyo', growthOnly: true })).toBe('light');
		expect(service.showGrowth).toHaveBeenCalledExactlyOnceWith(userId, 'Asia/Tokyo');
	});
});

test('ToDo のごほうびの判定は、台帳を 1 件ずつ探していたときと同じ', async () => {
	const f = createService();
	const now = new Date(startedAt);
	const today = flowerDay(now, 'Asia/Tokyo');
	await f.service.show(userId, 'Asia/Tokyo');
	const texts = ['買い物', 'ＡＢＣ', 'a b c', 'ab', '', 'そうじ', '読書する', '散歩する'];
	const todos = Array.from({ length: 60 }, (_, i) => ({ id: `t${i % 55}`, text: i === 7 ? undefined : texts[i % texts.length] }));
	const write = async (granted: number) => {
		await db.query('DELETE FROM hatask_drop_ledger WHERE "userId"=$1 AND source=$2', [userId, 'todo']);
		for (let i = 0; i < 12; i++) await db.query('INSERT INTO hatask_drop_ledger("userId",source,"sourceId",day,title) VALUES($1,$2,$3,$4,$5)', [userId, 'todo', `t${i * 4}`, i < granted ? today : '2031-05-29', i === 1 ? null : normalizeFlowerTodoTitle(texts[i % 3])]);
	};
	for (let i = 0; i < 50; i++) await db.query('INSERT INTO hatask_flower_todo("userId",id,"createdAt") VALUES($1,$2,$3)', [userId, `t${i}`, new Date(startedAt - (i % 5) * 10 * minute - 1)]);
	await db.query('INSERT INTO registry_item(id,"updatedAt","userId",key,scope,domain,value) VALUES($1,$2,$3,$4,$5,NULL,$6)', ['hkflowertodos', now, userId, 'todos', ['client', 'hatask'], JSON.stringify(todos)]);

	const reasons = new Set<unknown>();
	for (const granted of [2, 5]) {
		await write(granted);
		const { todoRewards, rules, today: count } = await f.service.show(userId, 'Asia/Tokyo');
		const ledger: { sourceId: string; day: string; title: string }[] = await db.query('SELECT "sourceId",day,title FROM hatask_drop_ledger WHERE "userId"=$1 AND source=$2', [userId, 'todo']);
		const tracked: { id: string; createdAt: Date }[] = await db.query('SELECT id,"createdAt" FROM hatask_flower_todo WHERE "userId"=$1', [userId]);
		// 変更前の判定そのまま。
		const expected: Record<string, unknown> = {};
		for (const todo of todos) {
			const title = normalizeFlowerTodoTitle(String(todo.text ?? ''));
			const age = (now.getTime() - new Date(tracked.find(t => t.id === todo.id)?.createdAt ?? now).getTime()) / 60000;
			expected[todo.id] = ledger.some(l => l.sourceId === todo.id) ? { granted: true, why: 'rewarded' }
				: [...title].length < rules.todoMinLength ? { granted: false, why: 'short' }
					: ledger.some(l => l.day === flowerDay(now, 'Asia/Tokyo') && l.title === title) ? { granted: false, why: 'dup' }
						: age < rules.todoMinAgeMinutes ? { granted: false, why: 'young', left: Math.ceil(rules.todoMinAgeMinutes - age) }
							: count.todo >= rules.todoCap ? { granted: false, why: 'cap' } : { granted: false };
		}
		expect(todoRewards).toEqual(expected);
		for (const reward of Object.values(todoRewards)) reasons.add(reward.why);
	}
	expect(reasons).toEqual(new Set(['rewarded', 'short', 'dup', 'young', 'cap', undefined]));
});
