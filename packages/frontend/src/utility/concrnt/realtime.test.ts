/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createConcrntTimelineStream } from './realtime.js';
import type { ConcrntService } from './service.js';

type Listener = (event: { type: string; uri: string; source: string; documents: Record<string, { document: string }> }) => void;

const fake = vi.hoisted(() => ({
	consent: true,
	sockets: [] as Array<{
		api: unknown; host: string | undefined; open: boolean; disposed: boolean; ws?: { close: () => void };
		subscriptions: Map<string, Set<Listener>>; openListeners: Set<() => void>;
		connect: ReturnType<typeof vi.fn>; listen: ReturnType<typeof vi.fn>; unlisten: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>;
		readonly isOpen: boolean; addOpenListener(listener: () => void): void; removeOpenListener(listener: () => void): void;
	}>,
	connect: (): Promise<void> => Promise.resolve(),
}));

vi.mock('./consent.js', () => ({ hasConcrntConsent: () => fake.consent }));
vi.mock('@concrnt/client', async importOriginal => {
	// 実物の Socket はつくった時点でつなぎに行くので、同じ形の偽物に替える。
	class Socket {
		open = false;
		disposed = false;
		subscriptions = new Map<string, Set<Listener>>();
		openListeners = new Set<() => void>();
		ws?: { close: () => void };
		pending?: Promise<void>;
		// 実物と同じく、走っている connect があればそれを返す（1 本だけ）。
		connect = vi.fn(() => this.pending ??= fake.connect().finally(() => { this.pending = undefined; }));
		listen = vi.fn((prefixes: string[], callback: Listener) => {
			for (const prefix of prefixes) {
				if (!this.subscriptions.has(prefix)) this.subscriptions.set(prefix, new Set());
				this.subscriptions.get(prefix)!.add(callback);
			}
		});

		unlisten = vi.fn((prefixes: string[], callback: Listener) => {
			for (const prefix of prefixes) {
				this.subscriptions.get(prefix)?.delete(callback);
				if (this.subscriptions.get(prefix)?.size === 0) this.subscriptions.delete(prefix);
			}
		});

		dispose = vi.fn(() => { this.disposed = true; this.open = false; });
		constructor(public api: unknown, public host?: string) { fake.sockets.push(this as never); }
		get isOpen() { return this.open; }
		addOpenListener(listener: () => void) { this.openListeners.add(listener); }
		removeOpenListener(listener: () => void) { this.openListeners.delete(listener); }
	}
	return { ...await importOriginal<object>(), Socket };
});

const HOME = 'cckv://con1self/concrnt.world/profiles/main/home-timeline';
const COMMUNITY = 'cckv://con1owner/concrnt.world/communities/photo';
const post = (id: string) => `cckv://con1author/concrnt.world/profiles/main/posts/${id}`;

function openSocket(index = -1) {
	const socket = fake.sockets.at(index)!;
	socket.open = true;
	for (const listener of [...socket.openListeners]) listener();
}

function emit(event: { type: string; uri: string; source?: string; documents?: Record<string, { document: string }> }, index = -1) {
	const socket = fake.sockets.at(index)!;
	const full = { source: HOME, documents: {}, ...event };
	for (const [prefix, callbacks] of socket.subscriptions) if (full.source.startsWith(prefix)) callbacks.forEach(callback => callback(full));
}

function setup(timelines = [HOME, COMMUNITY]) {
	const service = { api: { defaultHost: 'social.example' }, domain: 'social.example', getRecentTimelineUris: vi.fn(async (_timelines: string[]) => [] as string[]) };
	const onNew = vi.fn();
	const onDeleted = vi.fn();
	const onUpdated = vi.fn();
	const onState = vi.fn();
	const stream = createConcrntTimelineStream({ service: service as unknown as ConcrntService, timelines, onNew, onDeleted, onUpdated, onState });
	return { service, stream, onNew, onDeleted, onUpdated, onState };
}

beforeEach(() => {
	vi.useFakeTimers();
	fake.consent = true;
	fake.sockets.length = 0;
	fake.connect = () => Promise.resolve();
});
afterEach(() => { vi.useRealTimers(); });

describe('CTL realtime stream', () => {
	test('listens to the given timelines on the home server and forwards created and deleted posts', async () => {
		const { service, stream, onNew, onDeleted, onState } = setup();
		expect(fake.sockets).toHaveLength(1);
		expect(fake.sockets[0].host).toBe('social.example');
		expect(fake.sockets[0].api).toBe(service.api);
		expect(fake.sockets[0].listen).toHaveBeenCalledWith([HOME, COMMUNITY], expect.any(Function));
		openSocket();
		expect(onState).toHaveBeenLastCalledWith('live');
		await vi.advanceTimersByTimeAsync(0);

		emit({ type: 'created', uri: post('one') });
		expect(onNew).toHaveBeenLastCalledWith([post('one')]);
		// A community timeline carries a reference; the post is where it points.
		emit({ type: 'created', uri: 'cckv://con1owner/concrnt.world/communities/photo/ref-1', source: COMMUNITY, documents: {
			'cckv://con1owner/concrnt.world/communities/photo/ref-1': { document: JSON.stringify({ schema: 'https://schema.concrnt.net/reference.json', value: { href: post('two') } }) },
		} });
		expect(onNew).toHaveBeenLastCalledWith([post('two')]);
		// The same post arriving twice (home and a community) is announced once.
		emit({ type: 'created', uri: post('one'), source: COMMUNITY });
		expect(onNew).toHaveBeenCalledTimes(2);

		emit({ type: 'deleted', uri: post('one') });
		expect(onDeleted).toHaveBeenCalledWith(post('one'));
		stream.dispose();
	});

	test('reactions and replies on a shown post are forwarded as updates of that post', () => {
		const { stream, onUpdated, onNew } = setup();
		openSocket();
		emit({ type: 'associated', uri: post('one') });
		emit({ type: 'unassociated', uri: post('one') });
		expect(onUpdated).toHaveBeenCalledTimes(2);
		expect(onUpdated).toHaveBeenCalledWith(post('one'));
		expect(onNew).not.toHaveBeenCalled();
		stream.dispose();
	});

	test('a socket that cannot connect falls back to reading the timelines every 30 seconds and passes only new posts', async () => {
		fake.connect = () => Promise.reject(new Error('offline'));
		const { service, stream, onNew, onState } = setup();
		await vi.advanceTimersByTimeAsync(0);
		expect(onState).toHaveBeenLastCalledWith('polling');
		expect(service.getRecentTimelineUris).not.toHaveBeenCalled();

		service.getRecentTimelineUris.mockResolvedValueOnce([post('b'), post('a')]);
		await vi.advanceTimersByTimeAsync(30000);
		expect(service.getRecentTimelineUris).toHaveBeenCalledTimes(1);
		expect(service.getRecentTimelineUris).toHaveBeenLastCalledWith([HOME, COMMUNITY]);
		expect(onNew).toHaveBeenLastCalledWith([post('b'), post('a')]);

		service.getRecentTimelineUris.mockResolvedValueOnce([post('c'), post('b'), post('a')]);
		await vi.advanceTimersByTimeAsync(30000);
		expect(onNew).toHaveBeenLastCalledWith([post('c')]);

		service.getRecentTimelineUris.mockResolvedValueOnce([post('c'), post('b')]);
		await vi.advanceTimersByTimeAsync(30000);
		expect(onNew).toHaveBeenCalledTimes(2);
		stream.dispose();
	});

	test('a socket that never opens falls back to polling, and opening later stops it', async () => {
		fake.connect = () => new Promise(() => {});
		const { service, stream, onState } = setup();
		await vi.advanceTimersByTimeAsync(9000);
		expect(onState).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2000);
		expect(onState).toHaveBeenLastCalledWith('polling');
		await vi.advanceTimersByTimeAsync(30000);
		expect(service.getRecentTimelineUris).toHaveBeenCalledTimes(1);

		openSocket();
		expect(onState).toHaveBeenLastCalledWith('live');
		await vi.advanceTimersByTimeAsync(0);
		const afterOpen = service.getRecentTimelineUris.mock.calls.length;
		await vi.advanceTimersByTimeAsync(120000);
		expect(service.getRecentTimelineUris).toHaveBeenCalledTimes(afterOpen);
		stream.dispose();
	});

	test('a dropped socket reports reconnecting and polls; reopening returns to live, catches up once and stops polling', async () => {
		const { service, stream, onNew, onState } = setup();
		openSocket();
		await vi.advanceTimersByTimeAsync(0);
		expect(onState).toHaveBeenLastCalledWith('live');

		fake.sockets[0].open = false;
		await vi.advanceTimersByTimeAsync(1000);
		expect(onState).toHaveBeenLastCalledWith('reconnecting');
		const beforePoll = service.getRecentTimelineUris.mock.calls.length;
		service.getRecentTimelineUris.mockResolvedValueOnce([post('during')]);
		await vi.advanceTimersByTimeAsync(30000);
		expect(service.getRecentTimelineUris).toHaveBeenCalledTimes(beforePoll + 1);
		expect(onNew).toHaveBeenLastCalledWith([post('during')]);

		service.getRecentTimelineUris.mockResolvedValueOnce([post('gap'), post('during')]);
		openSocket();
		expect(onState).toHaveBeenLastCalledWith('live');
		await vi.advanceTimersByTimeAsync(0);
		// Posts written while the socket was away are read once when it opens again.
		expect(onNew).toHaveBeenLastCalledWith([post('gap')]);
		const afterOpen = service.getRecentTimelineUris.mock.calls.length;
		await vi.advanceTimersByTimeAsync(90000);
		expect(service.getRecentTimelineUris).toHaveBeenCalledTimes(afterOpen);
		expect(onState.mock.calls.map(call => call[0])).toEqual(['live', 'reconnecting', 'live']);
		stream.dispose();
	});

	test('pause neither listens nor polls; resume listens again and catches up', async () => {
		fake.connect = () => Promise.reject(new Error('offline'));
		const { service, stream, onNew } = setup();
		await vi.advanceTimersByTimeAsync(0);
		stream.pause();
		const socket = fake.sockets[0];
		expect(socket.dispose).toHaveBeenCalled();
		expect(socket.subscriptions.size).toBe(0);
		emit({ type: 'created', uri: post('ignored') }, 0);
		await vi.advanceTimersByTimeAsync(120000);
		expect(service.getRecentTimelineUris).not.toHaveBeenCalled();
		expect(onNew).not.toHaveBeenCalled();

		fake.connect = () => Promise.resolve();
		stream.resume();
		expect(fake.sockets).toHaveLength(2);
		expect(fake.sockets[1].listen).toHaveBeenCalledWith([HOME, COMMUNITY], expect.any(Function));
		service.getRecentTimelineUris.mockResolvedValueOnce([post('while-hidden')]);
		openSocket();
		await vi.advanceTimersByTimeAsync(0);
		expect(onNew).toHaveBeenLastCalledWith([post('while-hidden')]);
		stream.dispose();
		expect(fake.sockets[1].dispose).toHaveBeenCalled();
	});

	test('a connect still waiting when paused closes the WebSocket it creates afterwards', async () => {
		let release!: () => void;
		fake.connect = () => new Promise<void>(resolve => { release = resolve; });
		const { stream } = setup();
		stream.pause();
		const socket = fake.sockets[0];
		expect(socket.dispose).toHaveBeenCalled();
		// The real Socket's doConnect creates the WebSocket after getServer resolves, even when disposed meanwhile.
		const ws = { close: vi.fn() };
		socket.ws = ws;
		release();
		await vi.advanceTimersByTimeAsync(0);
		expect(ws.close).toHaveBeenCalled();
		stream.dispose();
	});

	test('a poll answered after pause is dropped', async () => {
		fake.connect = () => Promise.reject(new Error('offline'));
		const { service, stream, onNew } = setup();
		await vi.advanceTimersByTimeAsync(0);
		let answer!: (uris: string[]) => void;
		service.getRecentTimelineUris.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
		await vi.advanceTimersByTimeAsync(30000);
		stream.pause();
		answer([post('late')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(onNew).not.toHaveBeenCalled();
		stream.dispose();
	});

	test('setTimelines replaces what the socket listens to and what polling reads', async () => {
		const { service, stream, onNew } = setup();
		openSocket();
		await vi.advanceTimersByTimeAsync(0);
		const socket = fake.sockets[0];
		stream.setTimelines([COMMUNITY]);
		expect(socket.unlisten).toHaveBeenCalledWith([HOME, COMMUNITY], expect.any(Function));
		expect([...socket.subscriptions.keys()]).toEqual([COMMUNITY]);
		emit({ type: 'created', uri: post('home-only'), source: HOME });
		expect(onNew).not.toHaveBeenCalled();

		socket.open = false;
		await vi.advanceTimersByTimeAsync(31000);
		expect(service.getRecentTimelineUris).toHaveBeenLastCalledWith([COMMUNITY]);
		stream.dispose();
	});

	test('without consent nothing connects and nothing is read', async () => {
		fake.consent = false;
		const { service, stream, onState } = setup();
		stream.resume();
		await vi.advanceTimersByTimeAsync(120000);
		expect(fake.sockets).toHaveLength(0);
		expect(service.getRecentTimelineUris).not.toHaveBeenCalled();
		expect(onState).not.toHaveBeenCalled();
		stream.dispose();
	});

	test('withdrawing consent while running stops listening and polling', async () => {
		fake.connect = () => Promise.reject(new Error('offline'));
		const { service, stream, onState } = setup();
		await vi.advanceTimersByTimeAsync(0);
		expect(onState).toHaveBeenLastCalledWith('polling');
		fake.consent = false;
		await vi.advanceTimersByTimeAsync(120000);
		expect(fake.sockets[0].dispose).toHaveBeenCalled();
		expect(service.getRecentTimelineUris).not.toHaveBeenCalled();
		// The shared state must not keep showing the dot after stopping.
		expect(onState).toHaveBeenLastCalledWith('idle');
		stream.dispose();
	});

	test('events arriving after consent is withdrawn are not forwarded, even before the next check', () => {
		const { stream, onNew, onUpdated } = setup();
		openSocket();
		fake.consent = false;
		emit({ type: 'created', uri: post('after') });
		emit({ type: 'associated', uri: post('after') });
		expect(onNew).not.toHaveBeenCalled();
		expect(onUpdated).not.toHaveBeenCalled();
		stream.dispose();
	});

	test('the seen set used for polling diffs is capped at the newest 500 posts', async () => {
		fake.connect = () => Promise.reject(new Error('offline'));
		const { service, stream, onNew } = setup();
		await vi.advanceTimersByTimeAsync(0);
		const many = Array.from({ length: 600 }, (_, index) => post(`p${599 - index}`)); // newest first
		service.getRecentTimelineUris.mockResolvedValueOnce(many);
		await vi.advanceTimersByTimeAsync(30000);
		expect(onNew).toHaveBeenLastCalledWith(many);
		// The newest 500 stay known; the oldest 100 were forgotten and count as unseen again.
		service.getRecentTimelineUris.mockResolvedValueOnce(many);
		await vi.advanceTimersByTimeAsync(30000);
		expect(onNew).toHaveBeenLastCalledWith(many.slice(500));
		stream.dispose();
	});
});

describe('取りに行くだけ（Hataskey の「リアルタイム」を切っている間）', () => {
	test('socket をつくらず、間隔ごとに先頭を読んで新しい投稿だけを知らせ、点の状態は知らせない', async () => {
		const { service, stream, onNew, onState } = setup();
		stream.dispose();
		const poll = vi.fn(async (_timelines: string[]) => [post('a')]);
		const onNew2 = vi.fn();
		const onState2 = vi.fn();
		const polling = createConcrntTimelineStream({ service: { ...service, getRecentTimelineUris: poll } as unknown as ConcrntService, timelines: [HOME], onNew: onNew2, onDeleted: vi.fn(), onState: onState2, socket: false, pollIntervalMs: 15000 });
		const before = fake.sockets.length;
		await vi.advanceTimersByTimeAsync(14999);
		expect(poll).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(poll).toHaveBeenCalledTimes(1);
		expect(onNew2).toHaveBeenCalledWith([post('a')]);
		await vi.advanceTimersByTimeAsync(15000);
		expect(poll).toHaveBeenCalledTimes(2);
		expect(onNew2).toHaveBeenCalledTimes(1);
		expect(fake.sockets.length).toBe(before);
		expect(onState2).not.toHaveBeenCalled();
		expect(onNew).not.toHaveBeenCalled();
		expect(onState).not.toHaveBeenCalled();
		polling.dispose();
	});

	test('pause の間は取りに行かず、resume で再開する。socket に戻せば socket をつくる', async () => {
		const { service, stream } = setup();
		stream.dispose();
		const poll = vi.fn(async (_timelines: string[]) => [] as string[]);
		const polling = createConcrntTimelineStream({ service: { ...service, getRecentTimelineUris: poll } as unknown as ConcrntService, timelines: [HOME], onNew: vi.fn(), onDeleted: vi.fn(), onState: vi.fn(), socket: false, pollIntervalMs: 10000 });
		polling.pause();
		await vi.advanceTimersByTimeAsync(30000);
		expect(poll).not.toHaveBeenCalled();
		polling.resume();
		await vi.advanceTimersByTimeAsync(10000);
		expect(poll).toHaveBeenCalledTimes(1);
		const before = fake.sockets.length;
		polling.setSocket(true);
		expect(fake.sockets.length).toBe(before + 1);
		polling.setSocket(false, 22500);
		poll.mockClear();
		await vi.advanceTimersByTimeAsync(22499);
		expect(poll).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(poll).toHaveBeenCalledTimes(1);
		polling.dispose();
	});
});
