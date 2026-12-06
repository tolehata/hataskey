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

test('blocking does nothing when either side only watches or is on another floor', async () => {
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
	expect(f.published.length).toBe(before);
	expect((await f.service.getPlace('a'))?.roomId).toBe(a.roomId);
	expect((await f.service.getPlace('h'))?.roomId).toBe(a.roomId);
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
	expect(f.of('reseated')).toEqual([{ channel: 'hataUiVUser:a', type: 'reseated', body: { userId: 'a', connId: 'a2' } }]);

	f.blocks.length = 0; // 別のプロセスのキャッシュが古い場合を真似る
	await f.service.leave('a', 'a2');
	expect(await f.service.getPlace('a')).toEqual({ floor: 1, roomId: moved, hidden: false });
	expect((await f.service.listUiVPlaces()).get('b')?.roomId).toBe(first.roomId);
});
