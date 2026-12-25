/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { MiHataskDropWallet } from '@/models/HataskFlowerV2.js';
import { MiRegistryItem, MiUser, MiUserProfile } from '@/models/_.js';
import { CheckHataskFlowersProcessorService } from '@/queue/processors/CheckHataskFlowersProcessorService.js';
import { CheckHataskMoodRemindersProcessorService } from '@/queue/processors/CheckHataskMoodRemindersProcessorService.js';

// 毎分の知らせを本物の DB で動かし、ロックの前に絞る版と、全員をロックに入れる前の版で、送る人・中身・印が同じことを確かめる。
type Row = { value: unknown; updatedAt?: string; key?: string; id?: string; domain?: string; scope?: string[] };
type Step = string | { at: string; change: () => Promise<void> };
const PREFIX = 'hmn';
const MINUTE = 60_000;
let db: DataSource;
let nextId = 0;

beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
}, 60000);
afterAll(async () => { await db?.destroy(); });

const clear = () => db.getRepository(MiUser).createQueryBuilder().delete().where('id LIKE :id', { id: `${PREFIX}%` }).execute();
beforeEach(async () => { nextId = 0; await clear(); });
afterEach(async () => { vi.restoreAllMocks(); await clear(); });

const item = (name: string, key: string, row: Row) => ({
	id: row.id ?? `${PREFIX}r${String(++nextId).padStart(6, '0')}`, userId: PREFIX + name, key: row.key ?? key, value: row.value,
	updatedAt: new Date(row.updatedAt ?? '2026-01-01T00:00:00Z'), scope: row.scope ?? ['client', 'hatask'], domain: row.domain ?? null,
});

async function seed(key: string, people: Record<string, Row[]>, users: Record<string, Partial<MiUser>> = {}) {
	await db.getRepository(MiUser).insert(Object.keys(people).map(name => ({ id: PREFIX + name, username: PREFIX + name, usernameLower: PREFIX + name, ...users[name] })) as never);
	await db.getRepository(MiRegistryItem).insert(Object.entries(people).flatMap(([name, rows]) => rows.map(row => item(name, key, row))) as never);
}

function createWorker(kind: 'mood' | 'flower') {
	const sent: unknown[] = [];
	const errors: unknown[] = [];
	const registry = db.getRepository(MiRegistryItem);
	const notification = { createNotificationAsync: async (userId: string, ...args: unknown[]) => {
		if (userId.startsWith(PREFIX)) sent.push([new Date(Date.now()).toISOString(), userId.slice(PREFIX.length), ...args]);
		return null;
	} };
	const ids = { gen: () => `${PREFIX}m${++nextId}` };
	const logger = { logger: { error: (...args: unknown[]) => { errors.push(args); } } };
	const service = kind === 'mood'
		? new CheckHataskMoodRemindersProcessorService(registry as never, db.getRepository(MiUserProfile) as never, ids as never, notification as never, logger as never)
		: new CheckHataskFlowersProcessorService({ checkNotifications: async () => {} } as never, registry as never, ids as never, notification as never, logger as never,
			{ removeUnavailableDecorations: async () => {}, notifyUnlockedDecorations: async () => {} } as never);
	return { service, sent, errors };
}

/** 同じ用意と同じ時刻の列を、前の版（一覧の全員が checkOwner に入る）と今の版で流す。 */
async function run(kind: 'mood' | 'flower', prepare: () => Promise<void>, steps: Step[], before: boolean) {
	await clear();
	nextId = 0;
	await prepare();
	const { service, sent, errors } = createWorker(kind);
	if (before) vi.spyOn(service as never, (kind === 'mood' ? 'mayBeDue' : 'mayBeReady') as never).mockReturnValue(true as never);
	const transactions = vi.spyOn(db.manager, 'transaction');
	const clock = vi.spyOn(Date, 'now');
	for (const step of steps) {
		clock.mockReturnValue(Date.parse(typeof step === 'string' ? step : step.at));
		if (typeof step !== 'string') await step.change();
		await service.process();
	}
	const locked = transactions.mock.calls.length;
	transactions.mockRestore();
	clock.mockRestore();
	const markers = await db.getRepository(MiRegistryItem).createQueryBuilder('item')
		.where('item.userId LIKE :id AND item.key IN (:...keys)', { id: `${PREFIX}%`, keys: ['moodReminderNotifications', 'flowerReadyNotification'] })
		.orderBy('item.userId').addOrderBy('item.id').getMany();
	return { sent, errors, locked, markers: markers.map(marker => [marker.userId, marker.value, marker.key]) };
}

async function compare(kind: 'mood' | 'flower', prepare: () => Promise<void>, steps: Step[]) {
	const before = await run(kind, prepare, steps, true);
	const after = await run(kind, prepare, steps, false);
	expect(after.sent).toEqual(before.sent);
	expect(after.markers).toEqual(before.markers);
	expect(after.errors).toEqual(before.errors);
	expect(after.locked).toBeLessThan(before.locked);
	return after;
}

/** 境目の前後 1 ミリ秒を含む、10 分おきの時刻 */
function every10Minutes(from: string, to: string): string[] {
	const times: string[] = [];
	for (let time = Date.parse(from); time <= Date.parse(to); time += 10 * MINUTE) {
		if (time % (60 * MINUTE) === 0) times.push(new Date(time - 1).toISOString());
		times.push(new Date(time).toISOString(), new Date(time + 30_500).toISOString());
	}
	return times;
}

const names = (sent: unknown[]) => sent.map(value => (value as string[])[1]);
const setSettings = (name: string, value: unknown, at: string) => db.getRepository(MiRegistryItem)
	.update({ userId: PREFIX + name, key: 'settings' }, { value: value as never, updatedAt: new Date(at) });

describe('気分の知らせ', () => {
	const on = { moodRemind: true };
	const all = { moodRemind: true, moodRemindTimes: ['朝 8:00', '昼 12:00', '夜 20:00', '寝る前 23:00'] };
	const morning = { moodRemind: true, moodRemindTimes: ['朝 8:00'] };
	const off = { moodRemind: false };

	test('時刻の境目・壊れた値・複数の行・設定の変更で、前の版と同じ人に同じ中身を送る', async () => {
		const prepare = async () => {
			await seed('settings', {
				default: [{ value: on }],
				all: [{ value: all }],
				en: [{ value: all }],
				off: [{ value: off }],
				badTimes: [{ value: { moodRemind: true, moodRemindTimes: ['8:00'] } }],
				noTimes: [{ value: { moodRemind: true, moodRemindTimes: [] } }],
				objectTimes: [{ value: { moodRemind: true, moodRemindTimes: {} } }],
				badZone: [{ value: { ...all, moodRemindTimeZone: 'Nowhere/City' } }],
				offsetZone: [{ value: { ...all, moodRemindTimeZone: '+09:00' } }],
				numberZone: [{ value: { ...all, moodRemindTimeZone: 9 } }],
				array: [{ value: [all] }],
				savedLate: [{ value: morning, updatedAt: '2026-09-16T23:20:00Z' }],
				savedInSlot: [{ value: morning, updatedAt: '2026-09-16T23:00:59.999Z' }],
				newOn: [{ value: off }, { value: morning, updatedAt: '2026-02-01T00:00:00Z' }],
				newOff: [{ value: morning }, { value: off, updatedAt: '2026-02-01T00:00:00Z' }],
				newTimes: [{ value: morning }, { value: { ...on, moodRemindTimes: ['昼 12:00'] }, updatedAt: '2026-02-01T00:00:00Z' }],
				oldNewReversed: [{ value: { ...on, moodRemindTimes: ['昼 12:00'] }, updatedAt: '2026-02-01T00:00:00Z' }, { value: morning }],
				tie: [{ id: `${PREFIX}tie2`, value: morning }, { id: `${PREFIX}tie1`, value: { ...on, moodRemindTimes: ['昼 12:00'] } }],
				newBroken: [{ value: morning }, { value: 'broken', updatedAt: '2026-02-01T00:00:00Z' }],
				newNull: [{ value: morning }, { value: null, updatedAt: '2026-02-01T00:00:00Z' }],
				otherDomain: [{ value: morning }, { value: off, updatedAt: '2026-02-01T00:00:00Z', domain: 'app' }],
				otherScope: [{ value: morning }, { value: off, updatedAt: '2026-02-01T00:00:00Z', scope: ['client'] }],
				recorded: [{ value: all }, { key: 'moods', value: [{ id: 'a', date: '2026-09-17', time: '07:00', level: 3 }] }],
				brokenMoods: [{ value: all }, { key: 'moods', value: { broken: true } }],
				handled: [{ value: morning }, { key: 'moodReminderNotifications', value: { handledSlots: ['2026-09-17T08:00'] } }],
				suspended: [{ value: all }], deleted: [{ value: all }], remote: [{ value: all }],
				turnOn: [{ value: off }], turnOff: [{ value: all }], addTime: [{ value: { ...on, moodRemindTimes: ['寝る前 23:00'] } }],
			}, { suspended: { isSuspended: true }, deleted: { isDeleted: true }, remote: { host: 'example.com' } });
			await db.getRepository(MiUserProfile).insert({ userId: `${PREFIX}en`, lang: 'en-US' } as never);
		};
		const steps: Step[] = [
			...every10Minutes('2026-09-16T22:50:00Z', '2026-09-16T23:20:00Z'),
			{ at: '2026-09-16T23:21:00Z', change: async () => {
				await setSettings('turnOn', morning, '2026-09-16T23:20:30Z');
				await setSettings('turnOff', off, '2026-09-16T23:20:30Z');
				await setSettings('addTime', all, '2026-09-16T23:20:30Z');
			} },
			...every10Minutes('2026-09-16T23:30:00Z', '2026-09-17T03:30:00Z'),
			// 遅れて動いた job（追いつきの枠の最後の 1 分）と、枠を過ぎた job
			'2026-09-17T12:59:59.999Z', '2026-09-17T13:00:00Z', '2026-09-17T16:00:00Z', '2026-09-17T23:00:00Z', '2026-09-18T01:00:00Z',
		];
		const after = await compare('mood', prepare, steps);
		const first = names(after.sent.filter(value => (value as string[])[0].startsWith('2026-09-16T23:00:00.000Z')));
		expect(first).toEqual(['all', 'en', 'newOn', 'otherDomain', 'otherScope', 'savedInSlot', 'tie', 'turnOff']
			.sort((a, b) => a.localeCompare(b, 'en')));
		for (const name of ['off', 'newOff', 'newBroken', 'newNull', 'badTimes', 'noTimes', 'objectTimes', 'badZone', 'offsetZone', 'numberZone', 'array', 'brokenMoods', 'suspended', 'deleted', 'remote']) {
			expect(names(after.sent)).not.toContain(name);
		}
	}, 60000);

	test('時刻帯と、夏時間の始まり・終わりでも同じ', async () => {
		const zones: Record<string, string> = {
			tokyo: 'Asia/Tokyo', newYork: 'America/New_York', london: 'Europe/London', santiago: 'America/Santiago',
			kathmandu: 'Asia/Kathmandu', lordHowe: 'Australia/Lord_Howe', kiritimati: 'Pacific/Kiritimati', utc: 'UTC',
		};
		const prepare = () => seed('settings', Object.fromEntries(Object.entries(zones).map(([name, moodRemindTimeZone]) => [name, [{ value: { ...all, moodRemindTimeZone } }]])));
		const after = await compare('mood', prepare, [
			// ニューヨークの夏時間の始まり、サンティアゴの終わり（23 時台が 2 回ある）、ニューヨークの終わり
			...every10Minutes('2026-03-08T00:00:00Z', '2026-03-08T16:00:00Z'),
			...every10Minutes('2026-04-05T01:30:00Z', '2026-04-05T05:30:00Z'),
			...every10Minutes('2026-11-01T00:00:00Z', '2026-11-01T16:00:00Z'),
		]);
		for (const name of Object.keys(zones)) expect(names(after.sent)).toContain(name);
	}, 60000);

	test('時刻の外では 1 人ずつのトランザクションを開かず、100 人ごとに 2 回の問い合わせで済む', async () => {
		await seed('settings', Object.fromEntries(Array.from({ length: 130 }, (_, i) => [`p${String(i).padStart(3, '0')}`, [{ value: i === 129 ? morning : on }]])));
		const count = async (before: boolean) => {
			const { service, sent } = createWorker('mood');
			if (before) vi.spyOn(service as never, 'mayBeDue' as never).mockReturnValue(true as never);
			const queries = vi.spyOn(db.logger, 'logQuery');
			await service.process();
			const calls = queries.mock.calls.length;
			queries.mockRestore();
			return { calls, sent: names(sent) };
		};
		vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-09-16T22:00:00Z'));
		const before = await count(true);
		const after = await count(false);
		expect(after).toEqual({ calls: 4, sent: [] });
		// 1 人あたり、開始・鍵・設定の読み直し・終わりの 4 回
		expect(before).toEqual({ calls: 4 + 130 * 4, sent: [] });
		// 2 ページ目の人も時刻が来れば届く
		vi.mocked(Date.now).mockReturnValue(Date.parse('2026-09-16T23:00:00Z'));
		expect((await count(false)).sent).toEqual(['p129']);
	}, 60000);
});

describe('花の知らせ', () => {
	const planted = Date.parse('2026-09-17T00:00:00Z');
	const at = (minutes: number, ms = 0) => new Date(planted + minutes * MINUTE + ms).toISOString();
	const flower = { startedAt: planted, targetMinutes: 480, totalMinutes: 0, lastGrowthAt: planted };
	const later = '2026-02-01T00:00:00Z';
	const marker = (startedAt: unknown, updatedAt?: string) => ({ key: 'flowerReadyNotification', value: { startedAt }, updatedAt });

	test('咲く境目・壊れた値・複数の行・通知済みの印・収穫で、前の版と同じ人に同じ中身を送る', async () => {
		const prepare = async () => {
			await seed('flower', {
				normal: [{ value: flower }],
				watered: [{ value: { ...flower, totalMinutes: 479, lastGrowthAt: planted + 400 * MINUTE } }],
				legacy: [{ value: { startedAt: planted, totalMinutes: 1000 } }],
				rare: [{ value: { ...flower, rare: true, targetMinutes: 5760 } }],
				fraction: [{ value: { ...flower, startedAt: planted + 0.5 } }],
				future: [{ value: { ...flower, startedAt: planted + 485 * MINUTE } }],
				none: [{ value: null }], empty: [{ value: {} }], text: [{ value: 'broken' }], array: [{ value: [flower] }],
				textStart: [{ value: { ...flower, startedAt: String(planted) } }],
				badNumbers: [{ value: { startedAt: planted, targetMinutes: 'x', totalMinutes: null, lastGrowthAt: {} } }],
				newReady: [{ value: { ...flower, startedAt: planted + 100 * MINUTE } }, { value: flower, updatedAt: later }],
				newGrowing: [{ value: flower }, { value: { ...flower, startedAt: planted + 100 * MINUTE, lastGrowthAt: planted + 100 * MINUTE }, updatedAt: later }],
				newHarvested: [{ value: flower }, { value: null, updatedAt: later }],
				tie: [{ id: `${PREFIX}ftie2`, value: flower }, { id: `${PREFIX}ftie1`, value: null }],
				notified: [{ value: flower }, marker(planted)],
				// 最新の花は一覧の条件（印と同じ花を除く）から外れ、古い花のせいで一覧に載る人
				notifiedNew: [{ value: { ...flower, startedAt: planted - 1 } }, { value: flower, updatedAt: later }, marker(planted)],
				textMarker: [{ value: { ...flower, startedAt: planted + 200 * MINUTE, lastGrowthAt: planted + 200 * MINUTE } }, { value: flower, updatedAt: later }, marker(String(planted))],
				oldMarker: [{ value: flower }, marker(planted - 1)],
				otherDomain: [{ value: flower }, { value: null, updatedAt: later, domain: 'app' }],
				wallet: [{ value: flower }], emptyWallet: [{ value: flower }],
				suspended: [{ value: flower }], deleted: [{ value: flower }], remote: [{ value: flower }],
				harvested: [{ value: flower }],
			}, { suspended: { isSuspended: true }, deleted: { isDeleted: true }, remote: { host: 'example.com' } });
			await db.getRepository(MiHataskDropWallet).insert([{ userId: `${PREFIX}wallet`, flower: { id: 'v2' } }, { userId: `${PREFIX}emptyWallet`, flower: null }] as never);
		};
		const setFlower = (value: unknown, updatedAt: string) => db.getRepository(MiRegistryItem)
			.update({ userId: `${PREFIX}harvested`, key: 'flower' }, { value: value as never, updatedAt: new Date(updatedAt) });
		const after = await compare('flower', prepare, [
			at(0), at(100), at(400), at(401), at(479), at(480, -1), at(480), at(481),
			// 収穫して植え直した花は、次に咲いたときにもう一度知らせる
			{ at: at(490), change: async () => { await setFlower(null, at(489)); } },
			{ at: at(500), change: async () => { await setFlower({ ...flower, startedAt: planted + 495 * MINUTE, lastGrowthAt: planted + 495 * MINUTE }, at(495)); } },
			at(580), at(680), at(975, -1), at(975), at(1200), at(5759), at(5760), at(5761),
		]);
		const ready = names(after.sent.filter(value => (value as string[])[0] === at(480)));
		for (const name of ['normal', 'newReady', 'tie', 'textMarker', 'oldMarker', 'otherDomain', 'emptyWallet', 'harvested']) expect(ready).toContain(name);
		expect(names(after.sent).filter(name => name === 'harvested')).toHaveLength(2);
		for (const name of ['none', 'empty', 'text', 'array', 'textStart', 'newHarvested', 'notified', 'notifiedNew', 'wallet', 'suspended', 'deleted', 'remote']) {
			expect(names(after.sent)).not.toContain(name);
		}
	}, 60000);

	test('咲いていない人には 1 人ずつのトランザクションを開かない', async () => {
		const prepare = () => seed('flower', Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`f${String(i).padStart(3, '0')}`, [{ value: i === 100 ? { ...flower, totalMinutes: 300 } : flower }]])));
		expect((await run('flower', prepare, [at(100)], true)).locked).toBe(101);
		const after = await run('flower', prepare, [at(100), at(180)], false);
		expect(after.locked).toBe(1);
		expect(names(after.sent)).toEqual(['f100']);
	}, 60000);
});
