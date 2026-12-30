/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 部屋の保存。メモリと Redis で同じ結果になるか。Redis は使い捨てのもの（HATA_TOWER_REDIS_URL）があるときだけ回す。

import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { afterAll, describe, expect, test } from 'vitest';
import { createRoom, joinRoom } from '@/core/hata-tower/room.js';
import { HATA_TOWER_ROOM_MAX, MemoryRoomStore, RedisRoomStore } from '@/core/hata-tower/room-store.js';
import type { HataTowerRoomStore } from '@/core/hata-tower/room-store.js';

const url = process.env.HATA_TOWER_REDIS_URL;
const redis = url ? new Redis(url, { keyPrefix: `test-${randomUUID()}:` }) : null;
const code = (n: number) => String(100000 + n);
afterAll(async () => { await redis?.quit(); });

const stores: [string, () => HataTowerRoomStore][] = [['メモリ', () => new MemoryRoomStore()]];
if (redis) stores.push(['Redis', () => new RedisRoomStore(redis, `t${randomUUID()}`)]);

describe.each(stores)('つみつみハタキュの部屋の保存（%s）', (_, make) => {
	test('書いた部屋を読め、消すと一覧からも消える', async () => {
		const store = make();
		const room = createRoom(code(1), 'a', true, 'hatakyu');
		expect(await store.create(room)).toBe('ok');
		const joined = joinRoom(room, 'b');
		await store.save(joined);
		expect(await store.get(code(1))).toEqual(joined);
		expect((await store.listPublic()).map(r => r.code)).toEqual([code(1)]);
		await store.remove(code(1));
		expect(await store.get(code(1))).toBeNull();
		expect(await store.listPublic()).toEqual([]);
	});

	test('選んだ素材を預かり、部屋といっしょに消す', async () => {
		const store = make();
		const pool = { shapes: [], images: { 'm:x': { url: 'u', title: 't', author: { id: 'a', username: 'a', name: null } } } };
		await store.create(createRoom(code(1), 'a', true, 'materials'));
		expect(await store.getPool(code(1))).toBeNull();
		await store.setPool(code(1), pool);
		expect(await store.getPool(code(1))).toEqual(pool);
		await store.remove(code(1));
		expect(await store.getPool(code(1))).toBeNull();
	});

	test('同じ番号は作れず、非公開の部屋は一覧に出ない', async () => {
		const store = make();
		expect(await store.create(createRoom(code(1), 'a', false, 'hatakyu'))).toBe('ok');
		expect(await store.create(createRoom(code(1), 'b', true, 'hatakyu'))).toBe('codeTaken');
		expect((await store.get(code(1)))?.hostId).toBe('a');
		expect(await store.listPublic()).toEqual([]);
	});

	test('非公開も数えて 50 部屋まで。同時に作っても超えない', async () => {
		const store = make();
		const results = await Promise.all(Array.from({ length: HATA_TOWER_ROOM_MAX + 5 }, (_unused, i) => store.create(createRoom(code(i), 'a', i % 2 === 0, 'hatakyu'))));
		expect(results.filter(r => r === 'ok')).toHaveLength(50);
		expect(results.filter(r => r === 'tooMany')).toHaveLength(5);
	});

	test('同じ部屋の処理は重ならず、投げても次が進む', async () => {
		const store = make();
		let running = 0;
		let most = 0;
		const work = (fail: boolean) => store.withLock(code(1), async () => {
			most = Math.max(most, ++running);
			await new Promise(resolve => setTimeout(resolve, 10));
			running--;
			if (fail) throw new Error('x');
		});
		const results = await Promise.allSettled([work(false), work(true), work(false), work(false)]);
		expect(most).toBe(1);
		expect(results.map(r => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
	});

	test('在席を知らせていない人を見分ける', async () => {
		const store = make();
		await store.markPresent(code(1), 'a');
		expect(await store.absentOf(code(1), ['a', 'b'])).toEqual(['b']);
		expect(await store.absentOf(code(2), ['a'])).toEqual(['a']);
		expect(await store.absentOf(code(1), [])).toEqual([]);
	});

	test('人のいる部屋と、狙っている位置を覚える', async () => {
		const store = make();
		await store.setUserRoom('a', code(1));
		await store.setAim(code(1), { x: 12, angle: 1 });
		expect([await store.getUserRoom('a'), await store.getAim(code(1))]).toEqual([code(1), { x: 12, angle: 1 }]);
		await store.setUserRoom('a', null);
		await store.setAim(code(1), null);
		expect([await store.getUserRoom('a'), await store.getAim(code(1))]).toEqual([null, null]);
	});
});

test.skipIf(!redis)('Redis の鍵はどれも 30 分で消える', async () => {
	const prefix = `t${randomUUID()}`;
	const store = new RedisRoomStore(redis!, prefix);
	await store.create(createRoom(code(1), 'a', true, 'hatakyu'));
	await store.setUserRoom('a', code(1));
	await store.setAim(code(1), { x: 0, angle: 0 });
	for (const key of [`room:${code(1)}`, 'user:a', `aim:${code(1)}`]) {
		const ttl = await redis!.ttl(`${prefix}:${key}`);
		expect(ttl, key).toBeGreaterThan(1790);
		expect(ttl, key).toBeLessThanOrEqual(1800);
	}
});

test.runIf(redis != null)('素材は、部屋を書くたびに部屋と同じだけ長く残る', async () => {
	const prefix = `t${randomUUID()}`;
	const store = new RedisRoomStore(redis!, prefix);
	const room = createRoom(code(1), 'a', true, 'materials');
	await store.create(room);
	await store.setPool(code(1), { shapes: [], images: {} });
	await redis!.expire(`${prefix}:pool:${code(1)}`, 5);
	await store.save(room);
	expect(await redis!.ttl(`${prefix}:pool:${code(1)}`)).toBeGreaterThan(1000);
});
