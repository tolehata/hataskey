/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 同じ火を囲む人のつなぎ（usePresence。設計 6.7）を、送ったものを記録する偽のストリームで確かめる。
// 偽のストリームは cherrypick-js の Stream と同じ順で動く:
//   - 切れている間に送ったものは reconnecting-websocket がため、開いたときに「チャンネルのつなぎ直しより先に」流す
//   - 開いたときは _connected_ を出してから、切れたチャンネルの connect を送り直す
// サーバーは、つないだ（connect した）あとのチャンネルへの ch だけを受け取り、切れたらチャンネルを全部捨てる。
import { EventEmitter } from 'eventemitter3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { personLook } from '../person-look.js';
import { initialHidden, usePresence } from './presence.js';
import type * as Misskey from 'cherrypick-js';
import type { VFloor, VPerson } from '../world-types.js';

type PresenceChannel = Misskey.Channels['hataUiVPresence'];
type Wire =
	| { kind: 'connect'; id: string }
	| { kind: 'disconnect'; id: string }
	| { kind: 'ch'; id: string; type: string; body: unknown }
	| { kind: 'closed' };
type ChWire = Extract<Wire, { kind: 'ch' }>;

class FakeConnection extends EventEmitter<PresenceChannel['events']> {
	public inCount = 0;
	public outCount = 0;
	/** サーバーの側でつながっているか（ストリームが切れたら false。Stream が開き直したときにつなぎ直す） */
	public linked = true;
	public disposed = false;

	constructor(private stream: FakeStream, public channel: string, public id: string) {
		super();
	}

	public send<T extends keyof PresenceChannel['receives']>(type: T, body: PresenceChannel['receives'][T]): void {
		this.stream.put({ kind: 'ch', id: this.id, type, body });
		this.outCount++;
	}

	public dispose(): void {
		this.disposed = true;
		this.removeAllListeners();
		this.stream.put({ kind: 'disconnect', id: this.id });
		this.stream.forget(this);
	}
}

class FakeStream extends EventEmitter<Misskey.StreamEvents> {
	/** 線に出た順（サーバーに届く順） */
	public wire: Wire[] = [];
	/** 切れている間に送ったもの（開いたとき、チャンネルのつなぎ直しより先に流れる） */
	public pending: Wire[] = [];
	public connections: FakeConnection[] = [];
	private nextId = 0;

	constructor(public state: Misskey.IStream['state'] = 'connected') {
		super();
	}

	public put(w: Wire): void {
		(this.state === 'connected' ? this.wire : this.pending).push(w);
	}

	public forget(c: FakeConnection): void {
		this.connections = this.connections.filter(x => x !== c);
	}

	public useChannel(channel: string): FakeConnection {
		const c = new FakeConnection(this, channel, String(++this.nextId));
		this.connections.push(c);
		this.put({ kind: 'connect', id: c.id });
		return c;
	}

	/** つながりが切れた（サーバーはこのつなぎのチャンネルを全部捨てる） */
	public drop(): void {
		this.state = 'reconnecting';
		this.wire.push({ kind: 'closed' });
		for (const c of this.connections) c.linked = false;
		this.emit('_disconnected_');
	}

	/** 開いた（Stream の onOpen と同じ順） */
	public reopen(): void {
		const isReconnect = this.state === 'reconnecting';
		this.wire.push(...this.pending);
		this.pending = [];
		this.state = 'connected';
		this.emit('_connected_');
		if (!isReconnect) return;
		for (const c of this.connections) {
			if (c.linked) continue;
			c.linked = true;
			this.wire.push({ kind: 'connect', id: c.id });
		}
	}

	/** 送った ch（from は wire の位置） */
	public sent(type: string, from = 0): ChWire[] {
		return this.wire.slice(from).filter((w): w is ChWire => w.kind === 'ch' && w.type === type);
	}

	/** サーバーのチャンネルが受け取った ch（そのチャンネルを connect したあとに届いたものだけ） */
	public accepted(type: string, from = 0): ChWire[] {
		const known = new Set<string>();
		const out: ChWire[] = [];
		this.wire.forEach((w, i) => {
			if (w.kind === 'closed') known.clear();
			else if (w.kind === 'connect') known.add(w.id);
			else if (w.kind === 'disconnect') known.delete(w.id);
			else if (known.has(w.id) && w.type === type && i >= from) out.push(w);
		});
		return out;
	}
}

const ME = { id: 'me' };

function user(id: string, o: Partial<Misskey.entities.UserLite> = {}): Misskey.entities.UserLite {
	return { id, username: id, name: null, host: null, avatarUrl: `https://example.test/${id}.webp`, ...o } as Misskey.entities.UserLite;
}

const ids = (people: readonly VPerson[]) => people.map(p => p.id);

/** 監視（flush: 'pre'）と、つながり直しのあとの送り（マイクロタスク）を流す */
async function settle() {
	await Promise.resolve();
	await nextTick();
}

const made: Array<ReturnType<typeof usePresence>> = [];

function setup(o: { floor?: VFloor; hidden?: boolean; muted?: (id: string) => boolean; state?: Misskey.IStream['state'] } = {}) {
	const stream = new FakeStream(o.state);
	const floor = ref<VFloor>(o.floor ?? 1);
	const hidden = ref(o.hidden ?? false);
	const p = usePresence({ stream: stream as unknown as Misskey.IStream, me: ME, floor, hidden, muted: o.muted ?? (() => false) });
	made.push(p);
	return { stream, floor, hidden, p, ch: stream.connections[0] };
}

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	for (const p of made.splice(0)) p.dispose();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('initialHidden', () => {
	test('starts hidden only when the real setting hides the online status', () => {
		expect(initialHidden({ hideOnlineStatus: true })).toBe(true);
		expect(initialHidden({ hideOnlineStatus: false })).toBe(false);
		expect(initialHidden({})).toBe(false);
	});
});

describe('usePresence', () => {
	test('opens the hataUiVPresence channel and sends join on start and again when floor or hidden changes', async () => {
		const { stream, floor, hidden } = setup({ floor: 2, hidden: true });
		expect(stream.connections.map(c => c.channel)).toEqual(['hataUiVPresence']);
		expect(stream.sent('join').map(w => w.body)).toEqual([{ floor: 2, hidden: true }]);

		floor.value = 1;
		await settle();
		hidden.value = false;
		await settle();
		// 同じ時に両方変わったら 1 回だけ
		floor.value = 2;
		hidden.value = true;
		await settle();
		expect(stream.sent('join').map(w => w.body)).toEqual([
			{ floor: 2, hidden: true },
			{ floor: 1, hidden: true },
			{ floor: 1, hidden: false },
			{ floor: 2, hidden: true },
		]);
		expect(stream.accepted('join')).toHaveLength(4);
	});

	test('room fills others in arrival order without me; joined appends once; left removes; room replaces', () => {
		const { p, ch } = setup();
		ch.emit('room', { roomId: 'r1', floor: 1, members: [user('a'), user('me'), user('b')] });
		expect(ids(p.others.value)).toEqual(['a', 'b']);

		ch.emit('joined', { user: user('c') });
		// 同じ人の joined が room と重なって届いても、二人にしない
		ch.emit('joined', { user: user('a') });
		// 自分の joined・left は others に入らない
		ch.emit('joined', { user: user('me') });
		expect(ids(p.others.value)).toEqual(['a', 'b', 'c']);

		ch.emit('left', { userId: 'b' });
		ch.emit('left', { userId: 'me' });
		ch.emit('left', { userId: 'nobody' });
		expect(ids(p.others.value)).toEqual(['a', 'c']);

		ch.emit('room', { roomId: 'r2', floor: 1, members: [user('d'), user('a'), user('d')] });
		expect(ids(p.others.value)).toEqual(['d', 'a']);
	});

	test('builds each VPerson from the UserLite with the made-up face of personLook, muted ones marked', () => {
		const { p, ch } = setup({ muted: id => id === 'b' });
		ch.emit('room', { roomId: 'r', floor: 1, members: [
			user('a', { name: 'Ann' }),
			user('b', { name: null, host: 'remote.example' }),
		] });
		expect(p.others.value).toEqual([
			{ id: 'a', name: 'Ann', handle: '@a', avatarUrl: 'https://example.test/a.webp', muted: false, ...personLook('a') },
			{ id: 'b', name: 'b', handle: '@b@remote.example', avatarUrl: 'https://example.test/b.webp', muted: true, ...personLook('b') },
		]);
	});

	test('follows a muted() that reads reactive state', () => {
		const mutedIds = ref(new Set<string>());
		const { p, ch } = setup({ muted: id => mutedIds.value.has(id) });
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a'), user('b')] });
		expect(p.others.value.map(x => x.muted)).toEqual([false, false]);
		mutedIds.value = new Set(['b']);
		expect(p.others.value.map(x => x.muted)).toEqual([false, true]);
	});

	test('roomFloor is the floor of the room the server put this screen in', () => {
		const { p, ch, floor } = setup({ floor: 2 });
		expect(p.roomFloor.value).toBeNull();
		// 2F を求めたが方針がなく、1F に入れられた
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a')] });
		expect(p.roomFloor.value).toBe(1);
		expect(floor.value).toBe(2);
	});

	test('waved of others reaches waves; my own waved does not', () => {
		const { p, ch } = setup();
		const seen: string[] = [];
		p.waves.on('waved', w => seen.push(w.userId));
		ch.emit('waved', { userId: 'a' });
		ch.emit('waved', { userId: 'me' });
		expect(seen).toEqual(['a']);
	});

	test('floorRevoked is passed on to revoked and does not touch the floor', async () => {
		const { stream, p, ch, floor } = setup({ floor: 2 });
		let n = 0;
		p.revoked.on('floorRevoked', v => {
			expect(v).toEqual({});
			n++;
		});
		ch.emit('floorRevoked');
		await settle();
		expect(n).toBe(1);
		expect(floor.value).toBe(2);
		expect(stream.sent('join')).toHaveLength(1);
	});

	test('屋上への移動中、取り消された2Fには再接続でも参加しない', async () => {
		const { stream, ch, floor, hidden } = setup({ floor: 2 });
		ch.emit('floorRevoked');
		stream.drop();
		stream.reopen();
		await settle();
		hidden.value = true;
		await settle();
		expect(stream.sent('join')).toHaveLength(1);
		floor.value = 3;
		await settle();
		floor.value = 2; // 権限が戻り、改めて選んだ場合
		await settle();
		expect(stream.sent('join').map(w => w.body)).toEqual([
			{ floor: 2, hidden: false }, { floor: 3, hidden: true }, { floor: 2, hidden: true },
		]);
	});

	test('rejoins after reconnect', async () => {
		const { stream, p, ch } = setup();
		ch.emit('room', { roomId: 'r1', floor: 1, members: [user('a'), user('me'), user('b')] });
		stream.drop();
		// 切れている間は送らない（送っても、開いたときにチャンネルより先に流れて捨てられる）
		await vi.advanceTimersByTimeAsync(45000);
		expect(stream.pending).toEqual([]);
		// 切れている間も、椅子は消さない
		expect(ids(p.others.value)).toEqual(['a', 'b']);

		const mark = stream.wire.length;
		stream.reopen();
		await settle();
		const joins = stream.sent('join', mark);
		expect(joins.map(w => w.body)).toEqual([{ floor: 1, hidden: false }]);
		// つなぎ直したチャンネルに届く
		expect(stream.accepted('join', mark)).toHaveLength(1);

		// 入り直した集まりの room と、それに重なった joined で、二重にならない
		ch.emit('room', { roomId: 'r1', floor: 1, members: [user('a'), user('b'), user('me')] });
		ch.emit('joined', { user: user('b') });
		expect(ids(p.others.value)).toEqual(['a', 'b']);

		await vi.advanceTimersByTimeAsync(60000);
		expect(stream.sent('join', mark)).toHaveLength(1);
		expect(stream.accepted('ping', mark)).toHaveLength(3);
	});

	test('a change of floor while disconnected is sent once, with the latest values, after reconnect', async () => {
		const { stream, floor, hidden } = setup();
		stream.drop();
		floor.value = 2;
		await settle();
		hidden.value = true;
		await settle();
		expect(stream.pending).toEqual([]);
		const mark = stream.wire.length;
		stream.reopen();
		await settle();
		expect(stream.accepted('join', mark).map(w => w.body)).toEqual([{ floor: 2, hidden: true }]);
		expect(stream.sent('join', mark)).toHaveLength(1);
	});

	test('a screen opened while the stream is reconnecting joins exactly once', async () => {
		const { stream } = setup({ state: 'reconnecting' });
		stream.reopen();
		await settle();
		expect(stream.sent('join')).toHaveLength(1);
		expect(stream.accepted('join')).toHaveLength(1);
	});

	test('pings every 20 s while connected', async () => {
		const { stream, p } = setup();
		await vi.advanceTimersByTimeAsync(19999);
		expect(stream.sent('ping')).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(1);
		expect(stream.sent('ping').map(w => w.body)).toEqual([null]);
		await vi.advanceTimersByTimeAsync(20000);
		expect(stream.sent('ping')).toHaveLength(2);

		stream.drop();
		await vi.advanceTimersByTimeAsync(40000);
		stream.reopen();
		await settle();
		await vi.advanceTimersByTimeAsync(20000);
		expect(stream.sent('ping')).toHaveLength(3);
		expect(stream.accepted('ping')).toHaveLength(3);

		p.dispose();
		await vi.advanceTimersByTimeAsync(60000);
		expect(stream.sent('ping')).toHaveLength(3);
	});

	test('wave() sends at most once per 4 s and returns false when throttled, hidden or on 2F', async () => {
		const { stream, p, ch, floor, hidden } = setup();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('me')] });
		expect(p.wave()).toBe(true);
		expect(p.wave()).toBe(false);
		await vi.advanceTimersByTimeAsync(3999);
		expect(p.wave()).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect(p.wave()).toBe(true);
		expect(stream.sent('wave').map(w => w.body)).toEqual([null, null]);

		hidden.value = true;
		await settle();
		await vi.advanceTimersByTimeAsync(4000);
		expect(p.wave()).toBe(false);

		hidden.value = false;
		floor.value = 2;
		await settle();
		ch.emit('room', { roomId: 'r2', floor: 2, members: [user('me')] });
		expect(p.wave()).toBe(false);
		expect(stream.sent('wave')).toHaveLength(2);
	});

	test('wave() returns false while disconnected and does not use up the 4 s', async () => {
		const { stream, p, ch } = setup();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('me')] });
		stream.drop();
		expect(p.wave()).toBe(false);
		stream.reopen();
		await settle();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('me')] });
		expect(p.wave()).toBe(true);
		expect(stream.accepted('wave')).toHaveLength(1);
	});

	test('a watch-only screen takes its seat back when used (reclaim)', async () => {
		const { stream, p, ch } = setup();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a'), user('me')] });
		const mark = stream.wire.length;
		// 座っている間は何も送らない
		p.reclaim();
		expect(stream.sent('join', mark)).toHaveLength(0);

		// あとから開いた画面が勝った（自分の left が届いた）。この画面は見るだけ
		ch.emit('left', { userId: 'me' });
		expect(ids(p.others.value)).toEqual(['a']);
		expect(p.wave()).toBe(true);
		const sent = stream.wire.slice(mark).filter((w): w is ChWire => w.kind === 'ch');
		expect(sent.map(w => [w.type, w.body])).toEqual([['join', { floor: 1, hidden: false }], ['wave', null]]);

		// 返事の room が来るまでは、続けて使っても join を重ねない（5 秒待っても来なければ送り直す）
		p.reclaim();
		expect(stream.sent('join', mark)).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(5000);
		p.reclaim();
		expect(stream.sent('join', mark)).toHaveLength(2);

		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a'), user('me')] });
		await vi.advanceTimersByTimeAsync(5000);
		p.reclaim();
		expect(stream.sent('join', mark)).toHaveLength(2);
	});

	test('a room without me means watch-only, my own joined means seated, and a hidden screen never reclaims', async () => {
		const { stream, p, ch, hidden } = setup();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a')] });
		const mark = stream.wire.length;
		p.reclaim();
		expect(stream.sent('join', mark)).toHaveLength(1);

		// 勝っていた画面を閉じて、席がこの画面に移った
		ch.emit('joined', { user: user('me') });
		await vi.advanceTimersByTimeAsync(5000);
		p.reclaim();
		expect(stream.sent('join', mark)).toHaveLength(1);

		hidden.value = true;
		await settle();
		expect(stream.sent('join', mark).map(w => w.body)).toEqual([{ floor: 1, hidden: false }, { floor: 1, hidden: true }]);
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a')] });
		ch.emit('joined', { user: user('me') });
		await vi.advanceTimersByTimeAsync(5000);
		p.reclaim();
		expect(p.wave()).toBe(false);
		expect(stream.sent('join', mark)).toHaveLength(2);
		expect(stream.sent('wave')).toHaveLength(0);
	});

	test('a hidden screen sends join once when the tab becomes visible again; a visible one takes its seat back the same way (A-I2)', async () => {
		let state: DocumentVisibilityState = 'visible';
		vi.spyOn(window.document, 'visibilityState', 'get').mockImplementation(() => state);
		const show = (next: DocumentVisibilityState) => {
			state = next;
			window.document.dispatchEvent(new Event('visibilitychange'));
		};
		const { stream, p, ch, hidden } = setup({ hidden: true });
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a')] });
		const mark = stream.wire.length;
		show('hidden');
		await vi.advanceTimersByTimeAsync(120000);
		expect(stream.sent('join', mark)).toHaveLength(0);
		// 姿を見せない画面は、席がなくても居場所が消えているかもしれないので、表に戻ったら 1 回送る
		show('visible');
		expect(stream.sent('join', mark).map(w => w.body)).toEqual([{ floor: 1, hidden: true }]);
		// 返事を待つ 5 秒の内は重ねない
		show('hidden');
		show('visible');
		expect(stream.sent('join', mark)).toHaveLength(1);
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a')] });

		// 見える設定で座っている画面は送らない。席を外されていれば（reclaim と同じく）送る
		hidden.value = false;
		await settle();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a'), user('me')] });
		const mark2 = stream.wire.length;
		await vi.advanceTimersByTimeAsync(5000);
		show('hidden');
		show('visible');
		expect(stream.sent('join', mark2)).toHaveLength(0);
		ch.emit('left', { userId: 'me' });
		show('hidden');
		show('visible');
		expect(stream.sent('join', mark2).map(w => w.body)).toEqual([{ floor: 1, hidden: false }]);

		// 外したあとは聞かない
		p.dispose();
		const mark3 = stream.wire.length;
		await vi.advanceTimersByTimeAsync(5000);
		show('hidden');
		show('visible');
		expect(stream.wire.slice(mark3)).toEqual([]);
	});

	test('dispose closes the channel, stops listening to the stream and sends nothing more', async () => {
		const { stream, p, ch, floor } = setup();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a')] });
		p.dispose();
		expect(ch.disposed).toBe(true);
		expect(stream.listenerCount('_connected_')).toBe(0);
		expect(stream.listenerCount('_disconnected_')).toBe(0);

		const mark = stream.wire.length;
		floor.value = 2;
		await settle();
		stream.drop();
		stream.reopen();
		await settle();
		await vi.advanceTimersByTimeAsync(60000);
		expect(p.wave()).toBe(false);
		p.reclaim();
		expect(stream.wire.slice(mark).filter(w => w.kind === 'ch')).toEqual([]);
		// 二度呼んでも投げない
		p.dispose();
	});
});
