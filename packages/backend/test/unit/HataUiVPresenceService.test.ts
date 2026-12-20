/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI V の「同じ火を囲む人」の居場所（設計 6.7.2〜6.7.4）。保存はメモリで確かめる。

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { UiVJoinDeniedError } from '@/core/HataUiVPresenceService.js';
import { MemoryPresenceStore } from '@/core/hata-ui-v/presence-store.js';
import { flush, ids, lite, presenceFixture, user } from '../misc/hata-ui-v-presence.js';

const T0 = Date.parse('2026-12-07T00:00:00Z');
const fixture = () => presenceFixture(new MemoryPresenceStore());

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(T0);
});
afterEach(() => {
	vi.useRealTimers();
});

test('join seats a visible user and tells the room', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	expect(a).toMatchObject({ floor: 1, revoked: false });
	expect(ids(a.members)).toEqual(['a']);
	expect(f.of('joined')).toEqual([{ channel: `hataUiVRoom:${a.roomId}`, type: 'joined', body: { roomId: a.roomId, user: lite('a') } }]);

	const b = await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	expect(b.roomId).toBe(a.roomId);
	expect(ids(b.members)).toEqual(['a', 'b']); // 来た順
	expect(f.of('joined')[1]).toEqual({ channel: `hataUiVRoom:${a.roomId}`, type: 'joined', body: { roomId: a.roomId, user: lite('b') } });
	expect(await f.service.listUiVPlaces()).toEqual(new Map([
		['a', { floor: 1, roomId: a.roomId }],
		['b', { floor: 1, roomId: a.roomId }],
	]));
});

test('hidden user watches a room but takes no place', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	const h = await f.service.join(user('h'), 'h1', { floor: 1, hidden: true });
	expect(h).toMatchObject({ roomId: a.roomId, floor: 1, revoked: false });
	expect(ids(h.members)).toEqual(['a']);
	expect(f.of('joined').map(p => (p.body.user as { id: string }).id)).toEqual(['a']);

	// あとから来た人の集まりにも、姿を見せない人は入らない
	const b = await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	expect(ids(b.members)).toEqual(['a', 'b']);
});

test('suspended user cannot join', async () => {
	const f = fixture();
	await expect(f.service.join(user('s', { isSuspended: true }), 's1', { floor: 1, hidden: false })).rejects.toBeInstanceOf(UiVJoinDeniedError);
	await expect(f.service.join(user('d', { isDeleted: true }), 'd1', { floor: 1, hidden: true })).rejects.toBeInstanceOf(UiVJoinDeniedError);
	expect(f.published).toEqual([]);
	expect(await f.service.getPlace('s')).toBeNull();
	expect(await f.service.getPlace('d')).toBeNull();
});

test('floor 2 without the policy falls back to floor 1 and revokes', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 2, hidden: false });
	expect(a).toMatchObject({ floor: 1, revoked: true });
	expect((await f.service.listUiVPlaces()).get('a')).toEqual({ floor: 1, roomId: a.roomId });

	f.upper.add('b');
	const b = await f.service.join(user('b'), 'b1', { floor: 2, hidden: false });
	expect(b).toMatchObject({ floor: 2, revoked: false });
	expect(b.roomId).not.toBe(a.roomId); // 階ごとに集まりが分かれる
	expect(ids(b.members)).toEqual(['b']);
});

test('the rooftop is public, keeps its own seven seats and sends waves only to that room', async () => {
	const f = fixture();
	const lounge = await f.service.join(user('lounge'), 'l', { floor: 1, hidden: false });
	const roof = await f.service.join(user('a'), 'a1', { floor: 3, hidden: false });
	expect(roof).toMatchObject({ floor: 3, revoked: false });
	expect(roof.roomId).not.toBe(lounge.roomId);
	const hidden = await f.service.join(user('hidden'), 'h1', { floor: 3, hidden: true });
	expect(ids(hidden.members)).toEqual(['a']);
	expect(await f.service.wave('hidden', 'h1')).toBe(false);
	for (const id of ['b', 'c', 'd', 'e', 'f', 'g']) {
		const neighbour = await f.service.join(user(id), id, { floor: 3, hidden: false });
		expect(neighbour.roomId).toBe(roof.roomId);
	}
	const next = await f.service.join(user('other'), 'o', { floor: 3, hidden: false });
	expect(next.roomId).not.toBe(roof.roomId);
	expect(ids(next.members)).toEqual(['other']);
	expect(await f.service.wave('a', 'a1')).toBe(true);
	expect(f.of('waved')).toEqual([{ channel: `hataUiVRoom:${roof.roomId}`, type: 'waved', body: { roomId: roof.roomId, userId: 'a' } }]);
	expect((await f.service.listUiVPlaces()).get('a')).toEqual({ floor: 3, roomId: roof.roomId });
});

test('revoking the study in another tab preserves the rooftop seat and the existing block separation', async () => {
	const f = fixture();
	f.upper.add('a');
	f.blocks.push(['a', 'b']);
	await f.service.join(user('a'), 'study', { floor: 2, hidden: false });
	const roof = await f.service.join(user('a'), 'roof', { floor: 3, hidden: false });
	const other = await f.service.join(user('b'), 'blocked', { floor: 3, hidden: false });
	expect(other.roomId).not.toBe(roof.roomId);
	f.upper.delete('a');
	await f.service.revokeUpper('a');
	expect(await f.service.getPlace('a')).toEqual({ floor: 3, roomId: roof.roomId, hidden: false });
	expect(await f.service.wave('a', 'study')).toBe(false);
	const resumed = await f.service.resume(user('a'), 'roof', { floor: 3, hidden: false });
	expect(resumed).toMatchObject({ floor: 3, roomId: roof.roomId, revoked: false });
	expect(ids(resumed!.members)).toEqual(['a']);
});

test('wave is limited to once per 4 seconds', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	expect(await f.service.wave('a', 'a1')).toBe(true);
	vi.setSystemTime(T0 + 3999);
	expect(await f.service.wave('a', 'a1')).toBe(false);
	vi.setSystemTime(T0 + 4000);
	expect(await f.service.wave('a', 'a1')).toBe(true);
	const waved = { channel: `hataUiVRoom:${a.roomId}`, type: 'waved', body: { roomId: a.roomId, userId: 'a' } };
	expect(f.of('waved')).toEqual([waved, waved]);
});

test('wave on floor 2 is ignored', async () => {
	const f = fixture();
	f.upper.add('a');
	await f.service.join(user('a'), 'a1', { floor: 2, hidden: false });
	expect(await f.service.wave('a', 'a1')).toBe(false);
	expect(f.of('waved')).toEqual([]);
});

test('a hidden user cannot wave', async () => {
	const f = fixture();
	await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('h'), 'h1', { floor: 1, hidden: true });
	expect(await f.service.wave('h', 'h1')).toBe(false);
	expect(f.of('waved')).toEqual([]);
});

test('hidden users are excluded from listUiVPlaces', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('h'), 'h1', { floor: 1, hidden: true });
	expect(await f.service.listUiVPlaces()).toEqual(new Map([['a', { floor: 1, roomId: a.roomId }]]));

	// 一覧に出ない人も、自分の居場所は getPlace で分かる（R15）
	expect(await f.service.getPlace('h')).toEqual({ floor: 1, roomId: a.roomId, hidden: true });
	expect(await f.service.getPlace('a')).toEqual({ floor: 1, roomId: a.roomId, hidden: false });
	expect(await f.service.getPlace('nobody')).toBeNull();
});

test('turning hidden on gives up the seat but keeps watching the same fire', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	const hidden = await f.service.join(user('a'), 'a1', { floor: 1, hidden: true });
	expect(hidden.roomId).toBe(a.roomId);
	expect(ids(hidden.members)).toEqual(['b']);
	expect(f.of('left')).toEqual([{ channel: `hataUiVRoom:${a.roomId}`, type: 'left', body: { roomId: a.roomId, userId: 'a' } }]);
	expect((await f.service.listUiVPlaces()).has('a')).toBe(false);
});

test('a blocked pair is never seated in the same room', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	f.blocks.push(['b', 'a']); // b が a をブロックしている
	f.blocks.push(['a', 'c']); // a が c をブロックしている
	const b = await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	const c = await f.service.join(user('c'), 'c1', { floor: 1, hidden: false });
	const d = await f.service.join(user('d'), 'd1', { floor: 1, hidden: false });
	expect(b.roomId).not.toBe(a.roomId);
	expect(c.roomId).not.toBe(a.roomId);
	expect(d.roomId).toBe(a.roomId);

	const places = await f.service.listUiVPlaces();
	const roomOf = (id: string) => places.get(id)?.roomId;
	expect(roomOf('a')).not.toBe(roomOf('b'));
	expect(roomOf('a')).not.toBe(roomOf('c'));
	expect(roomOf('a')).toBe(roomOf('d'));
});

test('a full room sends the next person to a new room', async () => {
	const f = fixture();
	const first = await f.service.join(user('u0'), 'c0', { floor: 1, hidden: false });
	for (let i = 1; i < 7; i++) await f.service.join(user(`u${i}`), `c${i}`, { floor: 1, hidden: false });
	const eighth = await f.service.join(user('u7'), 'c7', { floor: 1, hidden: false });
	expect(eighth.roomId).not.toBe(first.roomId);
	expect(ids(eighth.members)).toEqual(['u7']);
	expect([...(await f.service.listUiVPlaces()).values()].filter(p => p.roomId === first.roomId)).toHaveLength(7);
});

test('latest join wins across two screens of the same user', async () => {
	const f = fixture();
	f.upper.add('a');
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	const screenA = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	const screenB = await f.service.join(user('a'), 'a2', { floor: 2, hidden: false });
	expect(screenB.floor).toBe(2);
	expect(ids(screenB.members)).toEqual(['a']);

	// 2F の集まりにだけいる
	expect((await f.service.listUiVPlaces()).get('a')).toEqual({ floor: 2, roomId: screenB.roomId });
	expect(f.of('left')).toEqual([{ channel: `hataUiVRoom:${screenA.roomId}`, type: 'left', body: { roomId: screenA.roomId, userId: 'a' } }]);

	// A は 1F の集まりを見るだけ。席は取らず、手も振れない
	const c = await f.service.join(user('c'), 'c1', { floor: 1, hidden: false });
	expect(c.roomId).toBe(screenA.roomId);
	expect(ids(c.members)).toEqual(['b', 'c']);
	expect(await f.service.wave('a', 'a1')).toBe(false);

	// A でもう一度 join すると、また A が勝つ
	const again = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	expect(again.roomId).toBe(screenA.roomId);
	expect(ids(again.members)).toEqual(['b', 'c', 'a']);
	expect((await f.service.listUiVPlaces()).get('a')).toEqual({ floor: 1, roomId: screenA.roomId });
	expect(f.of('left').at(-1)).toEqual({ channel: `hataUiVRoom:${screenB.roomId}`, type: 'left', body: { roomId: screenB.roomId, userId: 'a' } });
});

test('closing every screen leaves the room', async () => {
	const f = fixture();
	const one = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	const two = await f.service.join(user('a'), 'a2', { floor: 1, hidden: false });
	expect(two.roomId).toBe(one.roomId);
	expect(f.of('joined')).toHaveLength(1); // 2 つ目の画面で座り直さない

	await f.service.leave('a', 'a2');
	expect(f.of('left')).toEqual([]);
	expect((await f.service.listUiVPlaces()).get('a')).toEqual({ floor: 1, roomId: one.roomId });

	await f.service.leave('a', 'a1');
	expect(f.of('left')).toEqual([{ channel: `hataUiVRoom:${one.roomId}`, type: 'left', body: { roomId: one.roomId, userId: 'a' } }]);
	expect(await f.service.listUiVPlaces()).toEqual(new Map());
	expect(await f.service.getPlace('a')).toBeNull();
});

test('closing the winning screen hands the place to the newest remaining screen', async () => {
	const f = fixture();
	f.upper.add('a');
	const low = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	const up = await f.service.join(user('a'), 'a2', { floor: 2, hidden: false });
	await f.service.leave('a', 'a2');
	expect(f.of('left').at(-1)).toEqual({ channel: `hataUiVRoom:${up.roomId}`, type: 'left', body: { roomId: up.roomId, userId: 'a' } });
	expect(f.of('joined').at(-1)).toEqual({ channel: `hataUiVRoom:${low.roomId}`, type: 'joined', body: { roomId: low.roomId, user: lite('a') } });
	expect(await f.service.getPlace('a')).toEqual({ floor: 1, roomId: low.roomId, hidden: false });
});

test('a screen silent for 60 seconds is swept', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	vi.setSystemTime(T0 + 30_000);
	await f.service.ping('b', 'b1');

	await f.service.sweep(T0 + 59_999);
	expect(f.of('left')).toEqual([]);

	await f.service.sweep(T0 + 60_000);
	expect(f.of('left')).toEqual([{ channel: `hataUiVRoom:${a.roomId}`, type: 'left', body: { roomId: a.roomId, userId: 'a' } }]);
	expect(await f.service.getPlace('a')).toBeNull();
	expect((await f.service.listUiVPlaces()).has('b')).toBe(true);

	await f.service.sweep(T0 + 90_000);
	expect(f.of('left').map(p => p.body.userId)).toEqual(['a', 'b']);
	expect(await f.service.listUiVPlaces()).toEqual(new Map());

	// 外されたあとの ping で居場所が生き返らない
	await f.service.ping('a', 'a1');
	expect(await f.service.getPlace('a')).toBeNull();
});

test('removes suspended user immediately', async () => {
	const f = fixture();
	await f.service.join(user('a'), 'a2', { floor: 1, hidden: true }); // 先に開いた、見るだけの画面
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	expect(f.of('left')).toEqual([]);

	// 凍結の内部の知らせを受けたら、期限（60 秒）を待たずに外す。時計は進めない
	f.internal('userChangeSuspendedState', { id: 'a', isSuspended: true });
	await flush();
	expect(f.of('left')).toEqual([{ channel: `hataUiVRoom:${a.roomId}`, type: 'left', body: { roomId: a.roomId, userId: 'a' } }]);
	expect(await f.service.getPlace('a')).toBeNull(); // 見るだけの画面も残らない
	expect([...(await f.service.listUiVPlaces()).keys()]).toEqual(['b']);

	// 直接 removeUser を呼んでも同じ
	await f.service.removeUser('b');
	expect(f.of('left').map(p => p.body.userId)).toEqual(['a', 'b']);
	expect(await f.service.listUiVPlaces()).toEqual(new Map());
});

test('a deleted user is removed like a suspended one', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });

	f.internal('userChangeDeletedState', { id: 'a', isDeleted: true });
	await flush();
	expect(f.of('left')).toEqual([{ channel: `hataUiVRoom:${a.roomId}`, type: 'left', body: { roomId: a.roomId, userId: 'a' } }]);
	expect(await f.service.getPlace('a')).toBeNull();

	// 凍結を解いた知らせでは誰も外さない
	f.internal('userChangeSuspendedState', { id: 'b', isSuspended: false });
	await flush();
	expect(f.of('left')).toHaveLength(1);
	expect((await f.service.listUiVPlaces()).has('b')).toBe(true);
});

test('revokeUpper moves the user out of floor 2 and sends floorRevoked', async () => {
	const f = fixture();
	f.upper.add('a');
	f.upper.add('z');
	const up = await f.service.join(user('a'), 'a1', { floor: 2, hidden: false });
	await f.service.join(user('z'), 'z1', { floor: 2, hidden: false });

	await f.service.revokeUpper('a');
	expect(f.of('left')).toEqual([{ channel: `hataUiVRoom:${up.roomId}`, type: 'left', body: { roomId: up.roomId, userId: 'a' } }]);
	expect(f.of('floorRevoked')).toEqual([{ channel: 'hataUiVUser:a', type: 'floorRevoked', body: { userId: 'a' } }]);
	expect(await f.service.getPlace('a')).toBeNull();
	expect([...(await f.service.listUiVPlaces()).keys()]).toEqual(['z']);
	expect(await f.service.wave('a', 'a1')).toBe(false);

	// 1F の画面があれば、その画面の集まりに戻る。1F にしかいない人には送らない
	const low = await f.service.join(user('a'), 'a2', { floor: 1, hidden: false });
	await f.service.join(user('a'), 'a3', { floor: 2, hidden: false });
	await f.service.revokeUpper('a');
	expect(f.of('floorRevoked')).toHaveLength(2);
	expect(await f.service.getPlace('a')).toEqual({ floor: 1, roomId: low.roomId, hidden: false });
	await f.service.revokeUpper('a');
	expect(f.of('floorRevoked')).toHaveLength(2);
});

test('sweeps every 15 seconds from start and stops on shutdown', async () => {
	vi.useRealTimers();
	vi.useFakeTimers(); // setInterval も止める
	const f = fixture();
	const sweep = vi.spyOn(f.service, 'sweep').mockResolvedValue();
	expect(f.subscriber.listenerCount('message')).toBe(1);

	f.service.onApplicationBootstrap();
	vi.advanceTimersByTime(14_999);
	expect(sweep).not.toHaveBeenCalled();
	vi.advanceTimersByTime(1);
	expect(sweep).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(15_000);
	expect(sweep).toHaveBeenCalledTimes(2);

	f.service.onApplicationShutdown();
	vi.advanceTimersByTime(60_000);
	expect(sweep).toHaveBeenCalledTimes(2);
	expect(f.subscriber.listenerCount('message')).toBe(0);
});

test('listUiVHiddenUserIds lists users whose latest screen is hidden (latest join wins)', async () => {
	const f = fixture();
	await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('h'), 'h1', { floor: 1, hidden: true });
	// 古い画面が hidden でも、一番新しい画面が見える設定なら hidden ではない
	await f.service.join(user('x'), 'x1', { floor: 1, hidden: true });
	await f.service.join(user('x'), 'x2', { floor: 1, hidden: false });
	// 古い画面が見えていても、一番新しい画面が hidden なら hidden
	await f.service.join(user('y'), 'y1', { floor: 1, hidden: false });
	await f.service.join(user('y'), 'y2', { floor: 1, hidden: true });
	expect(await f.service.listUiVHiddenUserIds()).toEqual(new Set(['h', 'y']));
	const places = await f.service.listUiVPlaces();
	expect([...places.keys()].sort()).toEqual(['a', 'x']); // listUiVPlaces は変えない
	await f.service.leave('h', 'h1');
	expect(await f.service.listUiVHiddenUserIds()).toEqual(new Set(['y']));
});

test('blocking someone you already sit with moves the blocker to another room', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	const before = f.published.length;

	f.blocks.push(['a', 'b']); // a が b をブロックした
	f.internal('blockingCreated', { blockerId: 'a', blockeeId: 'b' });
	await flush();

	const place = await f.service.getPlace('a');
	expect(place?.roomId).not.toBe(a.roomId);
	expect(place?.hidden).toBe(false);
	const sent = f.published.slice(before);
	expect(sent).toEqual([
		{ channel: `hataUiVRoom:${a.roomId}`, type: 'left', body: { roomId: a.roomId, userId: 'a' } },
		{ channel: `hataUiVRoom:${place?.roomId}`, type: 'joined', body: { roomId: place?.roomId, user: lite('a') } },
		{ channel: 'hataUiVUser:a', type: 'reseated', body: { userId: 'a', connId: 'a1' } },
	]);
	// される人は動かず、何も知らされない
	expect((await f.service.getPlace('b'))?.roomId).toBe(a.roomId);
	// 後の ping・leave でも新しい集まりのまま、元の集まりに戻らない
	await f.service.ping('a', 'a1');
	await f.service.leave('a', 'a1');
	expect(f.of('left').at(-1)?.body).toEqual({ roomId: place?.roomId, userId: 'a' });
	expect([...(await f.service.listUiVPlaces()).keys()]).toEqual(['b']);
});

test('blocking works even when the block cache has not caught up', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	f.internal('blockingCreated', { blockerId: 'a', blockeeId: 'b' }); // blocks は空のまま
	await flush();
	expect((await f.service.getPlace('a'))?.roomId).not.toBe(a.roomId);
});

test('blocking someone in another room does nothing', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	f.blocks.push(['c', 'a']);
	const c = await f.service.join(user('c'), 'c1', { floor: 1, hidden: false });
	expect(c.roomId).not.toBe(a.roomId);
	const before = f.published.length;
	f.blocks.push(['a', 'c']);
	f.internal('blockingCreated', { blockerId: 'a', blockeeId: 'c' });
	await flush();
	expect(f.published.length).toBe(before);
	expect((await f.service.getPlace('a'))?.roomId).toBe(a.roomId);
});

test('blocking moves a hidden watcher out of the room, but does nothing across floors', async () => {
	const f = fixture();
	f.upper.add('u');
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('h'), 'h1', { floor: 1, hidden: true });
	await f.service.join(user('u'), 'u1', { floor: 2, hidden: false });
	const before = f.published.length;
	for (const [blockerId, blockeeId] of [['a', 'h'], ['h', 'a'], ['a', 'u'], ['u', 'a']]) {
		f.internal('blockingCreated', { blockerId, blockeeId });
	}
	await flush();
	// 見ている h の画面だけが別の集まりへ移る（席は動かないので、入退室の知らせはだれにも出ない）
	expect(f.published.slice(before)).toEqual([{ channel: 'hataUiVUser:h', type: 'reseated', body: { userId: 'h', connId: 'h1' } }]);
	expect((await f.service.getPlace('a'))?.roomId).toBe(a.roomId);
	const h = await f.service.getPlace('h');
	expect(h).toMatchObject({ floor: 1, hidden: true });
	expect(h?.roomId).not.toBe(a.roomId);
	expect((await f.service.getPlace('u'))?.floor).toBe(2);
});

test('someone watching without a seat keeps out anyone in a block relation with them (A-I1)', async () => {
	const f = fixture();
	f.upper.add('w');
	const r = await f.service.join(user('c'), 'c1', { floor: 1, hidden: false });
	await f.service.join(user('a'), 'a1', { floor: 1, hidden: true }); // a は姿を見せずに R を見ている
	f.blocks.push(['b', 'a']); // b が a をブロックしている
	f.blocks.push(['a', 'd']); // a が d をブロックしている（姿を見せずに見ている人がした側）
	const b = await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	const d = await f.service.join(user('d'), 'd1', { floor: 1, hidden: false });
	expect(b.roomId).not.toBe(r.roomId);
	expect(d.roomId).not.toBe(r.roomId);
	// 姿を見せずに見る人どうしも同じ。ブロックの関係のある人が見ている集まりは選ばない
	f.blocks.push(['g', 'a']);
	const g = await f.service.join(user('g'), 'g1', { floor: 1, hidden: true });
	expect(g.roomId).not.toBe(r.roomId);
	// 見るだけの画面（別の画面が 2F で勝っている）も、見ている人として数える
	const wLow = await f.service.join(user('w'), 'w1', { floor: 1, hidden: false });
	expect(wLow.roomId).toBe(r.roomId);
	await f.service.join(user('w'), 'w2', { floor: 2, hidden: false });
	f.blocks.push(['x', 'w']);
	const x = await f.service.join(user('x'), 'x1', { floor: 1, hidden: false });
	expect(x.roomId).not.toBe(r.roomId);
	// 関係のない人は入れる。見ている人は定員に数えない
	const e = await f.service.join(user('e'), 'e1', { floor: 1, hidden: false });
	expect(e.roomId).toBe(r.roomId);
	expect(ids(e.members)).toEqual(['c', 'e']);
});

test.each([
	['the blocked person watches', 'b', 'a'],
	['the blocker watches', 'a', 'b'],
])('blocking between a hidden watcher and someone seated moves the watcher\'s screen, silently (%s)', async (_label, blockerId, blockeeId) => {
	const f = fixture();
	const r = await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	await f.service.join(user('a'), 'a1', { floor: 1, hidden: true }); // a は姿を見せずに R を見ている
	const before = f.published.length;
	f.blocks.push([blockerId, blockeeId]);
	f.internal('blockingCreated', { blockerId, blockeeId });
	await flush();
	const place = await f.service.getPlace('a');
	expect(place).toMatchObject({ floor: 1, hidden: true });
	expect(place?.roomId).not.toBe(r.roomId);
	// 動かした画面に reseated だけ。b の集まりには何も出ない（ブロックに気づかせない）
	expect(f.published.slice(before)).toEqual([{ channel: 'hataUiVUser:a', type: 'reseated', body: { userId: 'a', connId: 'a1' } }]);
	expect(await f.service.getPlace('b')).toEqual({ floor: 1, roomId: r.roomId, hidden: false });
});

test('an older watch-only screen in the blockee\'s room is moved too, without taking over the place', async () => {
	const store = new MemoryPresenceStore();
	const f = presenceFixture(store);
	f.upper.add('a');
	const low = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	const up = await f.service.join(user('a'), 'a2', { floor: 2, hidden: false }); // a2 が勝ち、a1 は 1F の R を見るだけ
	const b = await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	expect(b.roomId).toBe(low.roomId);
	const before = f.published.length;
	f.blocks.push(['b', 'a']);
	f.internal('blockingCreated', { blockerId: 'b', blockeeId: 'a' });
	await flush();
	expect(f.published.slice(before)).toEqual([{ channel: 'hataUiVUser:a', type: 'reseated', body: { userId: 'a', connId: 'a1' } }]);
	const a1 = (await store.listSessions('a')).find(s => s.connId === 'a1');
	expect(a1?.roomId).not.toBe(low.roomId);
	expect((await store.getRoom(low.roomId))?.viewers).toEqual(['b:b1']);
	// 居場所（2F）は変わらない
	expect(await f.service.getPlace('a')).toEqual({ floor: 2, roomId: up.roomId, hidden: false });
});

test('the new room never holds someone else in a block relation, and blockingDeleted does nothing', async () => {
	const f = fixture();
	const a = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	// a と c は別の集まり（c は a をブロックしている）。a が b をブロックすると、a は c の集まりには入れない
	f.blocks.push(['c', 'a']);
	const c = await f.service.join(user('c'), 'c1', { floor: 1, hidden: false });
	expect(c.roomId).not.toBe(a.roomId);
	f.blocks.push(['a', 'b']);
	f.internal('blockingCreated', { blockerId: 'a', blockeeId: 'b' });
	await flush();
	const roomA = (await f.service.getPlace('a'))?.roomId;
	expect(roomA).not.toBe(a.roomId);
	expect(roomA).not.toBe(c.roomId);

	const before = f.published.length;
	f.internal('blockingDeleted', { blockerId: 'a', blockeeId: 'b' });
	await flush();
	expect(f.published.length).toBe(before);
});

test('older screens of the blocker follow to the new room, so closing the newest one keeps the blocker apart', async () => {
	const f = fixture();
	const first = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	await f.service.join(user('a'), 'a2', { floor: 1, hidden: false }); // 新しい画面。a1 は見るだけ
	await f.service.join(user('b'), 'b1', { floor: 1, hidden: false });
	f.blocks.push(['a', 'b']);
	f.internal('blockingCreated', { blockerId: 'a', blockeeId: 'b' });
	await flush();
	const moved = (await f.service.getPlace('a'))?.roomId;
	expect(moved).not.toBe(first.roomId);
	// 動かした画面には、どれにも reseated を送る（古い画面も新しい集まりを見直す）
	expect(f.of('reseated').map(p => p.body.connId).sort()).toEqual(['a1', 'a2']);

	f.blocks.length = 0; // 別のプロセスのキャッシュが古い場合を真似る
	await f.service.leave('a', 'a2');
	expect(await f.service.getPlace('a')).toEqual({ floor: 1, roomId: moved, hidden: false });
	expect((await f.service.listUiVPlaces()).get('b')?.roomId).toBe(first.roomId);
});

test('ping tells whether the screen is still there (A-I2)', async () => {
	const f = fixture();
	await f.service.join(user('a'), 'a1', { floor: 1, hidden: true });
	expect(await f.service.ping('a', 'a1')).toBe(true);
	await f.service.sweep(T0 + 60_000);
	expect(await f.service.ping('a', 'a1')).toBe(false);
	expect(await f.service.ping('nobody', 'x')).toBe(false);
});

test('a resumed screen comes back without taking the place from a newer screen (A-I2)', async () => {
	const store = new MemoryPresenceStore();
	const f = presenceFixture(store);
	const first = await f.service.join(user('a'), 'a1', { floor: 1, hidden: true });
	await f.service.join(user('a'), 'a2', { floor: 1, hidden: false }); // a2 が勝つ（座る）
	vi.setSystemTime(T0 + 30_000);
	await f.service.ping('a', 'a2');
	await f.service.sweep(T0 + 60_000); // a1 だけ外れる
	expect((await store.listSessions('a')).map(s => s.connId)).toEqual(['a2']);
	const back = await f.service.resume(user('a'), 'a1', { floor: 1, hidden: true });
	expect(back?.roomId).toBe(first.roomId);
	expect((await store.listSessions('a')).map(s => s.connId).sort()).toEqual(['a1', 'a2']);
	// 勝っているのは a2 のまま（姿を見せる設定で座っている）。入り直しで隠れた人にならない
	expect(await f.service.getPlace('a')).toEqual({ floor: 1, roomId: first.roomId, hidden: false });
	expect(await f.service.listUiVHiddenUserIds()).toEqual(new Set());
	// 画面が 1 つだけなら、戻った画面がその人の居場所を決める（姿を見せない人は、また一覧から外れる）
	await f.service.join(user('h'), 'h1', { floor: 1, hidden: true });
	await f.service.sweep(T0 + 90_000);
	expect(await f.service.listUiVHiddenUserIds()).toEqual(new Set());
	await f.service.resume(user('h'), 'h1', { floor: 1, hidden: true });
	expect(await f.service.listUiVHiddenUserIds()).toEqual(new Set(['h']));
});

test('the ninth screen of the same person drops the oldest one (A-I3)', async () => {
	const store = new MemoryPresenceStore();
	const f = presenceFixture(store);
	const first = await f.service.join(user('a'), 'a1', { floor: 1, hidden: false });
	for (let i = 2; i <= 8; i++) await f.service.join(user('a'), `a${i}`, { floor: 1, hidden: false });
	expect(await store.listSessions('a')).toHaveLength(8);
	await f.service.join(user('a'), 'a9', { floor: 1, hidden: false });
	const rest = ['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9'];
	expect((await store.listSessions('a')).map(s => s.connId)).toEqual(rest);
	expect((await store.getRoom(first.roomId))?.viewers).not.toContain('a:a1');
	expect(await f.service.ping('a', 'a1')).toBe(false);
	// 席はそのまま（勝っている画面の集まり）。外した画面のために入退室の知らせは出ない
	expect(await f.service.getPlace('a')).toEqual({ floor: 1, roomId: first.roomId, hidden: false });
	expect(f.of('left')).toEqual([]);
	// 外した画面の入り直しは、満ちている間は戻らない（ほかの画面を押し出し合わない）
	expect(await f.service.resume(user('a'), 'a1', { floor: 1, hidden: false })).toBeNull();
	expect((await store.listSessions('a')).map(s => s.connId)).toEqual(rest);
});
