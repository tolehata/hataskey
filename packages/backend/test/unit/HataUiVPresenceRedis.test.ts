/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// RedisPresenceStore で回したサービスが、MemoryPresenceStore と同じ結果になるか（設計 6.7.3）。
// 使い捨ての Redis（HATA_UI_V_REDIS_SOCKET の Unix ソケット）があるときだけ回す。ResourceBudgetRedis.test.ts と同じ形。

import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MemoryPresenceStore, RedisPresenceStore } from '@/core/hata-ui-v/presence-store.js';
import type { PresenceStore } from '@/core/hata-ui-v/presence-store.js';
import { presenceFixture, user } from '../misc/hata-ui-v-presence.js';

const socket = process.env.HATA_UI_V_REDIS_SOCKET;
const T0 = Date.parse('2026-12-07T00:00:00Z');

describe.skipIf(!socket)('Hataskey UI V presence against isolated Redis', () => {
	const clients: Redis[] = [];
	const prefixes = new Set<string>();

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(T0);
	});
	afterEach(async () => {
		vi.useRealTimers();
		const [cleaner] = clients;
		for (const prefix of prefixes) {
			const keys = await cleaner.keys(`${prefix}:*`);
			if (keys.length > 0) await cleaner.del(...keys);
		}
		prefixes.clear();
		await Promise.all(clients.splice(0).map(client => client.quit()));
	});

	// 試すたびに別の鍵の頭を使い、同じ頭を渡せば別の処理（別の接続）から同じ居場所を見る
	async function redisStore(prefix = `hataUiV-test-${randomUUID()}`) {
		const client = new Redis({ path: socket ?? '', maxRetriesPerRequest: 0 });
		clients.push(client);
		await client.ping();
		prefixes.add(prefix);
		return { store: new RedisPresenceStore(client, prefix), prefix };
	}

	// join・wave・ping・leave・sweep・revokeUpper・removeUser を順に回し、返り値と知らせと居場所を記録する
	async function scenario(store: PresenceStore) {
		vi.setSystemTime(T0);
		const f = presenceFixture(store);
		f.upper.add('a');
		f.blocks.push(['c', 'b']); // c が b をブロックしている
		const log: [string, unknown][] = [];
		const step = async (name: string, fn: () => Promise<unknown>) => {
			log.push([name, await fn()]);
		};
		const places = async () => [...await f.service.listUiVPlaces()];
		const hiddenIds = async () => [...await f.service.listUiVHiddenUserIds()].sort();
		const placeOf = (...userIds: string[]) => Promise.all(userIds.map(id => f.service.getPlace(id)));

		await step('join b', () => f.service.join(user('b'), 'b1', { floor: 1, hidden: false }));
		await step('join a 1F', () => f.service.join(user('a'), 'a1', { floor: 1, hidden: false }));
		await step('join a 2F on another screen', () => f.service.join(user('a'), 'a2', { floor: 2, hidden: false }));
		await step('join c who blocks b', () => f.service.join(user('c'), 'c1', { floor: 1, hidden: false }));
		await step('join h hidden', () => f.service.join(user('h'), 'h1', { floor: 1, hidden: true }));
		await step('join x 2F without the policy', () => f.service.join(user('x'), 'x1', { floor: 2, hidden: false }));
		// 古い画面が見えていて、一番新しい画面が hidden の人（hidden）と、その逆の人（r）
		await step('join y visible then hidden', () => f.service.join(user('y'), 'y1', { floor: 1, hidden: false }));
		await step('join y hidden on a newer screen', () => f.service.join(user('y'), 'y2', { floor: 1, hidden: true }));
		await step('join r hidden then visible', () => f.service.join(user('r'), 'r1', { floor: 1, hidden: true }));
		await step('join r visible on a newer screen', () => f.service.join(user('r'), 'r2', { floor: 1, hidden: false }));
		await step('places after joins', places);
		await step('hidden ids after joins', hiddenIds);
		await step('wave b', () => f.service.wave('b', 'b1'));
		vi.setSystemTime(T0 + 1_000);
		await step('wave b within 4 seconds', () => f.service.wave('b', 'b1'));
		await step('wave from the screen that only watches', () => f.service.wave('a', 'a1'));
		await step('wave hidden', () => f.service.wave('h', 'h1'));
		vi.setSystemTime(T0 + 30_000);
		await step('ping b', () => f.service.ping('b', 'b1'));
		await step('ping a2', () => f.service.ping('a', 'a2'));
		await step('leave the winning screen a2', () => f.service.leave('a', 'a2'));
		await step('places after leave', places);
		await step('hidden ids after leave', hiddenIds);
		await step('sweep before 60 seconds', () => f.service.sweep(T0 + 59_999));
		await step('sweep at 60 seconds', () => f.service.sweep(T0 + 60_000));
		await step('ping a swept screen', () => f.service.ping('a', 'a1'));
		await step('places after sweep', places);
		await step('hidden ids after sweep', hiddenIds);
		await step('place of a, b, h', () => placeOf('a', 'b', 'h'));
		vi.setSystemTime(T0 + 61_000);
		await step('join a 2F again', () => f.service.join(user('a'), 'a3', { floor: 2, hidden: false }));
		await step('revoke a', () => f.service.revokeUpper('a'));
		// 座ったあとのブロック。同じ集まりの二人は、ブロックした側が別の集まりへ移る
		await step('join p and q', async () => [await f.service.join(user('p'), 'p1', { floor: 1, hidden: false }), await f.service.join(user('q'), 'q1', { floor: 1, hidden: false })]);
		f.blocks.push(['p', 'q']);
		await step('separate p from q', () => f.service.separateBlockedPair('p', 'q'));
		await step('place of p, q after separate', () => placeOf('p', 'q'));
		await step('remove b', () => f.service.removeUser('b'));
		await step('final places', places);
		await step('final place of a, b', () => placeOf('a', 'b'));
		return { log, published: f.published };
	}

	test('join, leave and sweep give the same result as the memory store', async () => {
		const memory = await scenario(new MemoryPresenceStore());
		const { store } = await redisStore();
		const redis = await scenario(store);
		expect(redis).toEqual(memory);
		// 同じ結果になったうえで、記録が空でないこと（何も起きなくて同じ、ではないこと）
		expect(memory.published.filter(p => p.type === 'left').length).toBeGreaterThan(0);
	});

	test('rooms emptied by leave and sweep are removed from Redis', async () => {
		const { store } = await redisStore();
		const f = presenceFixture(store);
		await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
		await f.service.join(user('h'), 'h1', { floor: 1, hidden: true });
		await f.service.leave('a', 'a1');
		expect(await store.listRooms()).toHaveLength(1); // 姿を見せない人がまだ見ている
		await f.service.sweep(T0 + 60_000);
		expect(await store.listRooms()).toEqual([]);
		expect(await store.staleSessions(Number.MAX_SAFE_INTEGER)).toEqual([]);
	});

	test.each([1, 3] as const)('two workers sharing Redis never overfill a room or seat one person twice on floor %i', async floor => {
		const first = await redisStore();
		const second = await redisStore(first.prefix);
		const w1 = presenceFixture(first.store, { roomIdPrefix: 'w1-' });
		const w2 = presenceFixture(second.store, { roomIdPrefix: 'w2-' });
		const joins = Array.from({ length: 20 }, (_, i) =>
			(i % 2 === 0 ? w1 : w2).service.join(user(`u${i}`), `c${i}`, { floor, hidden: false }));
		// 同じ人の 2 つの画面が、別々の処理で同時に join する
		joins.push(
			w1.service.join(user('dup'), 'd1', { floor, hidden: false }),
			w2.service.join(user('dup'), 'd2', { floor, hidden: false }),
		);
		await Promise.all(joins);

		const rooms = await first.store.listRooms();
		expect(rooms.every(r => r.floor === floor)).toBe(true);
		const members = rooms.flatMap(r => r.members);
		expect(new Set(members).size).toBe(members.length);
		expect(members).toHaveLength(21);
		expect(rooms.map(r => r.members.length)).toEqual([7, 7, 7]);
		expect((await w2.service.listUiVPlaces()).size).toBe(21);
	});
});
