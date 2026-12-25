/* SPDX-License-Identifier: AGPL-3.0-only */
import { EventEmitter } from 'node:events';
import { describe, expect, test, vi } from 'vitest';
import { HatadyTimelineChannel } from '@/server/api/stream/channels/hatady-timeline.js';

// This test exercises timeline sync only; re2 is loaded transitively but no regex behavior is used.
vi.mock('re2', () => ({ default: RegExp }));

function fixture(scope: 'mine' | 'recent' | 'following' = 'recent') {
	const subscriber = new EventEmitter();
	const sent: { type: string; body: Record<string, unknown> }[] = [];
	const logs = new Map<string, Record<string, unknown>>();
	const logRepository = {
		findOneBy: vi.fn(async ({ id }: { id: string }) => logs.get(id) ?? null),
		// 並びは DB まかせなので、頼んだ順とは変えて返す
		findBy: vi.fn(async ({ id }: { id: { value: string[] } }) => id.value.flatMap(x => logs.get(x) ?? []).reverse()),
	};
	const hatady = {
		canAppearInTimeline: vi.fn(async () => true),
		canViewLog: vi.fn(async (log: { visibility: string }) => log.visibility === 'public'),
		isFollowing: vi.fn(async () => true),
	};
	const activity = { packActivities: vi.fn(async (candidates: { id: string }[]) => candidates.map(candidate => ({ id: candidate.id }))) };
	const connection = {
		user: { id: 'viewer' }, subscriber,
		userIdsWhoMeMuting: new Set<string>(), userIdsWhoBlockingMe: new Set<string>(),
		sendMessageToWs: (_type: string, data: { type: string; body: Record<string, unknown> }) => sent.push({ type: data.type, body: data.body }),
	};
	const channel = new HatadyTimelineChannel(activity as never, hatady as never, { canViewSession: vi.fn() } as never, logRepository as never, { findOneBy: vi.fn(async () => null) } as never, { findOneBy: vi.fn(async () => null) } as never, 'channel', connection as never);
	channel.init({ scope });
	return { channel, logs, sent, logRepository, hatady, activity, subscriber, connection };
}

function visibleLog(id: string) {
	return { id, userId: 'owner', kind: 'study', visibility: 'public', isPublic: true, studiedAt: new Date(), reactionsCount: 0 };
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>(done => { resolve = done; });
	return { promise, resolve };
}

describe('Hatady timeline channel sync', () => {
	test('only packs currently visible records and removes requested missing or private IDs identically', async () => {
		const f = fixture();
		f.logs.set('visible', { id: 'visible', userId: 'owner', kind: 'study', visibility: 'public', isPublic: true, studiedAt: new Date(), reactionsCount: 0 });
		f.logs.set('private', { id: 'private', userId: 'owner', kind: 'study', visibility: 'private', isPublic: false, studiedAt: new Date(), reactionsCount: 0 });
		await f.channel.onMessage('sync', { ids: ['log:visible', 'log:private', 'log:missing'], seenThrough: 0, requestId: 1 });
		expect(f.sent.filter(event => event.type === 'activity').map(event => event.body.key)).toEqual(['log:visible']);
		expect(f.sent.filter(event => event.type === 'removed').map(event => event.body)).toEqual([
			expect.objectContaining({ key: 'log:private', id: 'private' }),
			expect.objectContaining({ key: 'log:missing', id: 'missing' }),
		]);
		expect(f.activity.packActivities).toHaveBeenCalledTimes(1);
		f.channel.dispose();
		expect(f.subscriber.listenerCount('hatadyTimelineStream')).toBe(0);
	});

	test('rejects oversized and stale sync without repository access', async () => {
		const f = fixture();
		await f.channel.onMessage('sync', { ids: Array.from({ length: 501 }, (_, i) => `log:${i}`), seenThrough: 0, requestId: 1 });
		await f.channel.onMessage('sync', { ids: [], seenThrough: 1, requestId: 2 });
		expect(f.logRepository.findOneBy).not.toHaveBeenCalled();
		expect(f.sent).toEqual([]);
		f.channel.dispose();
	});

	test('an empty sync completes and a later sync starts a new worker', async () => {
		const f = fixture();
		await f.channel.onMessage('sync', { ids: [], seenThrough: 0, requestId: 1 });
		f.logs.set('later', visibleLog('later'));
		await f.channel.onMessage('sync', { ids: ['log:later'], seenThrough: 1, requestId: 2 });
		expect(f.sent.filter(event => event.type === 'synced').map(event => event.body.requestId)).toEqual([1, 2]);
		expect(f.sent.filter(event => event.type === 'activity').map(event => event.body.key)).toEqual(['log:later']);
		f.channel.dispose();
	});

	test('an older sync cannot restore an ID after a newer sync has completed', async () => {
		const f = fixture();
		const old = deferred<Record<string, unknown> | null>();
		f.logRepository.findOneBy.mockImplementation(async ({ id }) => id === 'old' ? old.promise : f.logs.get(id) ?? null);
		f.logs.set('new', visibleLog('new'));
		const first = f.channel.onMessage('sync', { ids: ['log:old'], seenThrough: 0, requestId: 1 });
		await vi.waitFor(() => expect(f.logRepository.findOneBy).toHaveBeenCalledWith({ id: 'old' }));
		const second = f.channel.onMessage('sync', { ids: ['log:new'], seenThrough: 0, requestId: 2 });
		expect(second).toBe(first);
		expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1);
		old.resolve(visibleLog('old'));
		await Promise.all([first, second]);
		expect(f.sent.filter(event => event.type === 'activity').map(event => event.body.key)).toEqual(['log:new']);
		expect(f.sent.filter(event => event.type === 'synced').map(event => event.body.requestId)).toEqual([2]);
		f.channel.dispose();
	});

	test('a deletion during a pending sync prevents packing the old row', async () => {
		const f = fixture();
		const old = deferred<Record<string, unknown> | null>();
		f.logRepository.findOneBy.mockImplementation(async () => old.promise);
		const sync = f.channel.onMessage('sync', { ids: ['log:gone'], seenThrough: 0, requestId: 1 });
		await vi.waitFor(() => expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1));
		f.subscriber.emit('hatadyTimelineStream', { type: 'changed', body: { source: 'log', id: 'gone' } });
		old.resolve(visibleLog('gone'));
		await sync;
		expect(f.activity.packActivities).not.toHaveBeenCalled();
		f.channel.dispose();
	});

	test('an unacknowledged ID remains watched until its deletion is sent', async () => {
		const f = fixture();
		f.logs.set('unacked', visibleLog('unacked'));
		await f.channel.onMessage('sync', { ids: ['log:unacked'], seenThrough: 0, requestId: 1 });
		await f.channel.onMessage('sync', { ids: [], seenThrough: 0, requestId: 2 });
		f.logs.delete('unacked');
		f.subscriber.emit('hatadyTimelineStream', { type: 'changed', body: { source: 'log', id: 'unacked' } });
		await vi.waitFor(() => expect(f.sent.filter(event => event.type === 'removed').map(event => event.body.key)).toContain('log:unacked'));
		f.channel.dispose();
	});

	test('dirty tracking is capped and only the affected viewer receives relationship refresh', async () => {
		const f = fixture();
		for (let i = 0; i < 501; i++) f.subscriber.emit('hatadyTimelineStream', { type: 'changed', body: { source: 'log', id: `id${i}` } });
		expect(f.sent.filter(event => event.type === 'resyncRequired')).toHaveLength(1);
		expect((f.channel as unknown as { dirty: Set<string> }).dirty.size).toBe(0);
		await f.channel.onMessage('sync', { ids: [], seenThrough: 0, requestId: 1 });
		f.subscriber.emit('hatadyTimelineStream', { type: 'refresh', body: { viewerId: 'another' } });
		expect(f.sent.filter(event => event.type === 'resyncRequired')).toHaveLength(1);
		f.subscriber.emit('hatadyTimelineStream', { type: 'refresh', body: { viewerId: 'viewer' } });
		expect(f.sent.filter(event => event.type === 'resyncRequired')).toHaveLength(2);
		f.channel.dispose();
	});

	test('dispose does not requeue or publish an in-flight sync', async () => {
		const f = fixture();
		const old = deferred<Record<string, unknown> | null>();
		f.logRepository.findOneBy.mockImplementation(async () => old.promise);
		const sync = f.channel.onMessage('sync', { ids: ['log:old'], seenThrough: 0, requestId: 1 });
		await vi.waitFor(() => expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1));
		const queued = f.channel.onMessage('sync', { ids: ['log:later'], seenThrough: 0, requestId: 2 });
		f.channel.dispose();
		old.resolve(visibleLog('old'));
		await Promise.all([sync, queued]);
		expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1);
		expect(f.sent).toEqual([]);
		expect((f.channel as unknown as { dirty: Set<string> }).dirty.size).toBe(0);
	});

	test('sync keeps a real change that arrived before its coalescing timer fired', async () => {
		const f = fixture();
		f.logs.set('fresh', visibleLog('fresh'));
		f.subscriber.emit('hatadyTimelineStream', { type: 'changed', body: { source: 'log', id: 'fresh' } });
		await f.channel.onMessage('sync', { ids: [], seenThrough: 0, requestId: 1 });
		await vi.waitFor(() => expect(f.sent.filter(event => event.type === 'activity').map(event => event.body.key)).toContain('log:fresh'));
		f.channel.dispose();
	});

	test('sync keeps a live change whose reconciliation is already in flight', async () => {
		const f = fixture();
		const held = deferred<Record<string, unknown> | null>();
		f.logs.set('fresh', visibleLog('fresh'));
		f.logRepository.findOneBy.mockImplementationOnce(async () => held.promise);
		f.subscriber.emit('hatadyTimelineStream', { type: 'changed', body: { source: 'log', id: 'fresh' } });
		try {
			await vi.waitFor(() => expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1));
			await f.channel.onMessage('sync', { ids: [], seenThrough: 0, requestId: 1 });
			held.resolve(visibleLog('fresh'));
			await vi.waitFor(() => expect(f.sent.filter(event => event.type === 'activity').map(event => event.body.key)).toContain('log:fresh'));
		} finally {
			held.resolve(visibleLog('fresh'));
			f.channel.dispose();
		}
	});

	test('a same-key sync flood keeps one lookup active and only reconciles the latest request', async () => {
		const f = fixture();
		const held = deferred<Record<string, unknown> | null>();
		let active = 0;
		let peakActive = 0;
		f.logRepository.findOneBy.mockImplementation(async () => {
			active++;
			peakActive = Math.max(peakActive, active);
			try {
				return await (active === 1 && f.logRepository.findOneBy.mock.calls.length === 1 ? held.promise : visibleLog('same'));
			} finally {
				active--;
			}
		});
		const requests = [f.channel.onMessage('sync', { ids: ['log:same'], seenThrough: 0, requestId: 1 })];
		await vi.waitFor(() => expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1));
		for (let requestId = 2; requestId <= 501; requestId++) requests.push(f.channel.onMessage('sync', { ids: ['log:same'], seenThrough: 0, requestId }));
		expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1);
		held.resolve(visibleLog('same'));
		await Promise.all(requests);
		expect(peakActive).toBe(1);
		expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(2);
		expect(f.sent.filter(event => event.type === 'activity').map(event => event.body.key)).toEqual(['log:same']);
		expect(f.sent.filter(event => event.type === 'synced').map(event => event.body.requestId)).toEqual([501]);
		f.channel.dispose();
	});

	test('distinct overlapping IDs retain only the newest pending sync without forcing resync', async () => {
		const f = fixture();
		const held = deferred<Record<string, unknown> | null>();
		f.logRepository.findOneBy.mockImplementation(async ({ id }) => id === 'id0' ? held.promise : visibleLog(id));
		const requests = [f.channel.onMessage('sync', { ids: ['log:id0'], seenThrough: 0, requestId: 1 })];
		await vi.waitFor(() => expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1));
		for (let i = 1; i <= 500; i++) requests.push(f.channel.onMessage('sync', { ids: [`log:id${i}`], seenThrough: 0, requestId: i + 1 }));
		const state = f.channel as unknown as { watched: Set<string>; dirty: Set<string>; processing: Set<string>; inflight: Map<string, number>; generations: Map<string, number> };
		const known = new Set([...state.watched, ...state.dirty, ...state.processing, ...state.inflight.keys()]);
		expect(known.size).toBeLessThanOrEqual(500);
		expect(state.generations.size).toBeLessThanOrEqual(500);
		expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(1);
		expect(f.sent.filter(event => event.type === 'resyncRequired')).toHaveLength(0);
		held.resolve(null);
		await Promise.all(requests);
		expect(f.logRepository.findOneBy).toHaveBeenCalledTimes(2);
		expect(f.sent.filter(event => event.type === 'activity').map(event => event.body.key)).toEqual(['log:id500']);
		expect(f.sent.filter(event => event.type === 'synced').map(event => event.body.requestId)).toEqual([501]);
		f.channel.dispose();
	});

	test('reconnected sync trusts the current policy when connection relation cache is stale', async () => {
		const f = fixture();
		f.logs.set('visible', visibleLog('visible'));
		f.connection.userIdsWhoMeMuting.add('owner');
		f.connection.userIdsWhoBlockingMe.add('owner');
		await f.channel.onMessage('sync', { ids: ['log:visible'], seenThrough: 0, requestId: 1 });
		expect(f.sent.filter(event => event.type === 'activity').map(event => event.body.key)).toEqual(['log:visible']);
		f.channel.dispose();
	});

	const keysOf = (sent: { type: string; body: Record<string, unknown> }[], type: string) => sent.filter(event => event.type === type).map(event => event.body.key);
	const changed = (f: ReturnType<typeof fixture>, id: string) => f.subscriber.emit('hatadyTimelineStream', { type: 'changed', body: { source: 'log', id } });

	test('reads a sync in batches of 50 and answers in the requested order', async () => {
		const f = fixture();
		const ids = Array.from({ length: 120 }, (_, i) => `id${i}`);
		for (const id of ids) if (!id.endsWith('7')) f.logs.set(id, visibleLog(id));
		await f.channel.onMessage('sync', { ids: ids.map(id => `log:${id}`), seenThrough: 0, requestId: 1 });
		expect(f.logRepository.findOneBy).not.toHaveBeenCalled();
		expect(f.logRepository.findBy.mock.calls.map(([where]) => where.id.value.length)).toEqual([50, 50, 20]);
		expect(f.activity.packActivities).toHaveBeenCalledTimes(3);
		expect(f.sent.map(event => [event.type, event.body.seq, event.body.key])).toEqual([
			...ids.map((id, i) => [id.endsWith('7') ? 'removed' : 'activity', i + 1, `log:${id}`]),
			['synced', 121, undefined],
		]);
		for (const event of f.sent) if (event.type === 'activity') expect(event.body.key).toBe(`log:${(event.body.activity as { id: string }).id}`);
		f.channel.dispose();
	});

	test('a change during a batch never sends the old content of that record', async () => {
		const f = fixture();
		for (const id of ['a', 'edited', 'hidden', 'b']) f.logs.set(id, { ...visibleLog(id), title: 'old' });
		const held = deferred<void>();
		f.activity.packActivities.mockImplementation(async (candidates: any[]) => {
			const packed = candidates.map(({ id, log }) => ({ id, title: log.title }));
			if (f.activity.packActivities.mock.calls.length === 1) await held.promise;
			return packed;
		});
		const sync = f.channel.onMessage('sync', { ids: ['log:a', 'log:edited', 'log:hidden', 'log:b'], seenThrough: 0, requestId: 1 });
		await vi.waitFor(() => expect(f.activity.packActivities).toHaveBeenCalledTimes(1));
		f.logs.set('edited', { ...visibleLog('edited'), title: 'new' });
		f.logs.set('hidden', { ...visibleLog('hidden'), visibility: 'private', isPublic: false });
		changed(f, 'edited');
		changed(f, 'hidden');
		held.resolve();
		await sync;
		expect(keysOf(f.sent, 'activity')).toEqual(['log:a', 'log:b']);
		await vi.waitFor(() => expect(keysOf(f.sent, 'removed')).toEqual(['log:hidden']));
		expect(f.sent.filter(event => event.body.key === 'log:edited').map(event => event.body.activity)).toEqual([{ id: 'edited', title: 'new' }]);
		expect(keysOf(f.sent, 'activity')).not.toContain('log:hidden');
		f.channel.dispose();
	});

	test('a record removed by the live path during a batch is not brought back', async () => {
		const f = fixture();
		for (const id of ['a', 'gone', 'b']) f.logs.set(id, visibleLog(id));
		const held = deferred<void>();
		f.activity.packActivities.mockImplementationOnce(async (candidates: { id: string }[]) => {
			await held.promise;
			return candidates.map(({ id }) => ({ id }));
		});
		const sync = f.channel.onMessage('sync', { ids: ['log:a', 'log:gone', 'log:b'], seenThrough: 0, requestId: 1 });
		await vi.waitFor(() => expect(f.activity.packActivities).toHaveBeenCalledTimes(1));
		f.logs.delete('gone');
		changed(f, 'gone');
		await vi.waitFor(() => expect(keysOf(f.sent, 'removed')).toEqual(['log:gone']));
		held.resolve();
		await sync;
		expect(keysOf(f.sent, 'activity')).toEqual(['log:a', 'log:b']);
		expect(keysOf(f.sent, 'removed')).toEqual(['log:gone']);
		f.channel.dispose();
	});

	test('a newer sync or a relationship refresh stops the rest of the older sync', async () => {
		for (const interrupt of ['sync', 'refresh'] as const) {
			const f = fixture();
			const ids = Array.from({ length: 60 }, (_, i) => `id${i}`);
			for (const id of [...ids, 'new1', 'new2']) f.logs.set(id, visibleLog(id));
			const held = deferred<void>();
			f.activity.packActivities.mockImplementationOnce(async (candidates: { id: string }[]) => {
				await held.promise;
				return candidates.map(({ id }) => ({ id }));
			});
			const first = f.channel.onMessage('sync', { ids: ids.map(id => `log:${id}`), seenThrough: 0, requestId: 1 });
			await vi.waitFor(() => expect(f.activity.packActivities).toHaveBeenCalledTimes(1));
			if (interrupt === 'sync') void f.channel.onMessage('sync', { ids: ['log:new1', 'log:new2'], seenThrough: 0, requestId: 2 });
			else f.subscriber.emit('hatadyTimelineStream', { type: 'refresh', body: { viewerId: 'viewer' } });
			held.resolve();
			await first;
			expect(f.sent.map(event => event.body.key ?? event.type)).toEqual(interrupt === 'sync' ? ['log:new1', 'log:new2', 'synced'] : ['resyncRequired']);
			expect(f.logRepository.findBy).toHaveBeenCalledTimes(interrupt === 'sync' ? 2 : 1);
			f.channel.dispose();
		}
	});

	test('a failed batch falls back to one-by-one, and stops only at the record that really fails', async () => {
		const f = fixture();
		const ids = ['a', 'b', 'c'];
		for (const id of ids) f.logs.set(id, visibleLog(id));
		f.logRepository.findBy.mockRejectedValueOnce(new Error('batch'));
		await f.channel.onMessage('sync', { ids: [...ids, 'missing'].map(id => `log:${id}`), seenThrough: 0, requestId: 1 });
		expect(f.sent.map(event => [event.type, event.body.key])).toEqual([['activity', 'log:a'], ['activity', 'log:b'], ['activity', 'log:c'], ['removed', 'log:missing'], ['synced', undefined]]);
		f.sent.length = 0;

		f.activity.packActivities.mockImplementation(async (candidates: { id: string }[]) => {
			if (candidates.some(({ id }) => id === 'b')) throw new Error('broken');
			return candidates.map(({ id }) => ({ id }));
		});
		await f.channel.onMessage('sync', { ids: ids.map(id => `log:${id}`), seenThrough: 5, requestId: 2 });
		expect(f.sent.map(event => [event.type, event.body.key ?? event.body.requestId])).toEqual([['activity', 'log:a'], ['resyncRequired', 2]]);
		f.channel.dispose();
	});

	test('the 500 record cap still forces a resync while a full sync is being read', async () => {
		const f = fixture();
		const ids = Array.from({ length: 500 }, (_, i) => `id${i}`);
		for (const id of ids) f.logs.set(id, visibleLog(id));
		const held = deferred<void>();
		f.activity.packActivities.mockImplementationOnce(async (candidates: { id: string }[]) => {
			await held.promise;
			return candidates.map(({ id }) => ({ id }));
		});
		const sync = f.channel.onMessage('sync', { ids: ids.map(id => `log:${id}`), seenThrough: 0, requestId: 1 });
		await vi.waitFor(() => expect(f.activity.packActivities).toHaveBeenCalledTimes(1));
		changed(f, 'another');
		held.resolve();
		await sync;
		expect(f.sent.map(event => event.type)).toEqual(['resyncRequired']);
		f.channel.dispose();
	});

	test('asks each relationship once per batch, and asks again in the next one', async () => {
		const f = fixture('following');
		const ids = Array.from({ length: 100 }, (_, i) => `id${i}`);
		for (const id of ids) f.logs.set(id, visibleLog(id));
		f.hatady.isFollowing.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
		await f.channel.onMessage('sync', { ids: ids.map(id => `log:${id}`), seenThrough: 0, requestId: 1 });
		expect(f.hatady.isFollowing).toHaveBeenCalledTimes(2);
		expect(keysOf(f.sent, 'activity')).toEqual(ids.slice(0, 50).map(id => `log:${id}`));
		expect(keysOf(f.sent, 'removed')).toEqual(ids.slice(50).map(id => `log:${id}`));
		f.channel.dispose();
	});
});
