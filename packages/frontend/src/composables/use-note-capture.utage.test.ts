/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { EventEmitter } from 'eventemitter3';
import { emitRefreshedNotes, noteEvents, useNoteCapture } from './use-note-capture.js';
import type { entities } from 'cherrypick-js';
import { useStream } from '@/stream.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), intervals: [] as { tick: () => void; stop: ReturnType<typeof vi.fn> }[] }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@@/js/interval.js', () => ({ createVisibilityAwareInterval: (tick: () => void) => {
	const stop = vi.fn(); mocks.intervals.push({ tick, stop }); return stop;
} }));
vi.mock('@/stream.js', () => ({ useStream: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'viewer' } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { pollingInterval: 3 } } }));
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: false } } }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: vi.fn() } }));
vi.mock('@/utility/muted-reactions.js', () => ({ notifyMutedReactionSourceChanged: vi.fn(), reactionCountsChanged: () => true, shouldRevalidateMutedReactionActors: vi.fn() }));
const cleanups: (() => void)[] = [];
beforeEach(() => { mocks.intervals.length = 0; mocks.api.mockReset(); vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false); });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.restoreAllMocks(); });

function mount(id: string, status: entities.Note['utageStatus'] = 'running', realtime = false) {
	const note = reactive({ id, createdAt: new Date().toISOString(), reactions: {}, reactionCount: 0, reactionEmojis: {}, utageStatus: status, utageRevision: 1 } as entities.Note);
	let capture!: ReturnType<typeof useNoteCapture>;
	const host = window.document.createElement('div');
	const app = createApp({ setup() { capture = useNoteCapture({ note, parentNote: null }); return () => h('div'); } });
	app.provide('forceNoteRealtimeCapture', realtime);
	app.mount(host);
	let mounted = true;
	const unmount = () => { if (mounted) { app.unmount(); mounted = false; } };
	cleanups.push(unmount); return { note, get live() { return capture.$note; }, unmount };
}

const settle = async () => { for (let i = 0; i < 5; i++) await nextTick(); };
describe('編集イベントの本文・CWと連合絵文字', () => {
	test('同じ版の本文と辞書を適用し、遅れて届いた編集や別のノートを無視する', () => {
		const stream = Object.assign(new EventEmitter(), { send: vi.fn() });
		vi.mocked(useStream).mockReturnValue(stream as unknown as ReturnType<typeof useStream>);
		const { note } = mount('edit', 'succeeded', true);
		const body = { text: ':flower:', cw: ':rain:', updatedAt: '2026-01-02T00:00:00Z', emojis: { flower: 'https://b.example/flower', rain: 'https://b.example/rain' } };
		stream.emit('noteUpdated', { type: 'updated', id: 'edit', body });
		expect(note).toMatchObject(body);
		for (const [id, updatedAt] of [['edit', '2026-01-01T00:00:00Z'], ['another', '2026-01-03T00:00:00Z']]) {
			stream.emit('noteUpdated', { type: 'updated', id, body: { text: null, cw: null, emojis: {}, updatedAt } });
			expect(note).toMatchObject(body);
		}
		stream.emit('noteUpdated', { type: 'updated', id: 'edit', body: { text: null, cw: null, emojis: {}, updatedAt: '2026-01-03T00:00:00Z' } });
		expect(note.emojis).toEqual({});
		expect(note.text).toBeNull();
		expect(note.cw).toBeNull();
	});

	test('旧サーバーが辞書を省略したときは保持し、以後もサーバー時刻で編集を受け取る', () => {
		const stream = Object.assign(new EventEmitter(), { send: vi.fn() });
		vi.mocked(useStream).mockReturnValue(stream as unknown as ReturnType<typeof useStream>);
		const { note, unmount } = mount('legacy', 'succeeded', true);
		note.emojis = { flower: 'https://b.example/old' };
		stream.emit('noteUpdated', { type: 'updated', id: note.id, body: { text: 'legacy :flower:', cw: null } });
		expect(note.emojis).toEqual({ flower: 'https://b.example/old' });
		expect(note.text).toBe('legacy :flower:');
		const body = { text: ':flower:', cw: null, updatedAt: '2026-01-02T00:00:00Z', emojis: { flower: 'https://b.example/new' } };
		stream.emit('noteUpdated', { type: 'updated', id: note.id, body });
		expect(note).toMatchObject(body);
		unmount();
		stream.emit('noteUpdated', { type: 'updated', id: note.id, body: { text: null, cw: null, emojis: {} } });
		expect(note).toMatchObject(body);
	});
});

describe('宴の再取得と購読の寿命', () => {
	test('遅延したRESTが先に届いた復活イベントを上書きしない', async () => {
		let resolve!: (value: unknown) => void;
		mocks.api.mockImplementation(() => new Promise(done => { resolve = done; }));
		const view = mount('ordering');
		noteEvents.emit('utageStatusUpdated:ordering', { utageStatus: 'reviving', utageRevision: 3 });
		expect(mocks.api).toHaveBeenCalledWith('notes/show', { noteId: 'ordering' });
		resolve({ utageStatus: 'running', utageRevision: 1 }); await settle();
		expect(view.live.utageStatus).toBe('reviving'); expect(view.note.utageRevision).toBe(3);
	});
	test('通知を失っても再取得で確定し、終端状態でポーリングを解除する', async () => {
		mocks.api.mockResolvedValue({ utageStatus: 'succeeded', utageRevision: 4, utageSuccessMethod: 'revival' });
		const view = mount('recovery', 'reviving'); const interval = mocks.intervals[0]; interval.tick(); await settle();
		expect(view.live.utageStatus).toBe('succeeded'); expect(view.note.utageSuccessMethod).toBe('revival');
		expect(interval.stop).toHaveBeenCalledOnce();
	});
	test('複数列の同じノートは進行中の取得を共有し、破棄後は更新しない', async () => {
		let resolve!: (value: unknown) => void;
		mocks.api.mockImplementation(() => new Promise(done => { resolve = done; }));
		const first = mount('shared', 'reviving'), second = mount('shared', 'reviving');
		mocks.intervals.forEach(interval => interval.tick()); expect(mocks.api).toHaveBeenCalledTimes(1);
		first.unmount(); resolve({ utageStatus: 'failed', utageRevision: 4 }); await settle();
		expect(first.live.utageStatus).toBe('reviving'); expect(second.live.utageStatus).toBe('failed');
		expect(mocks.intervals.every(interval => interval.stop.mock.calls.length === 1)).toBe(true);
	});
});

describe('控えのノートへの、取り直した値の反映', () => {
	const fresh = (id: string, over: Partial<entities.Note>) => ({ id, reactions: {}, reactionCount: 0, reactionEmojis: {}, myReaction: null, ...over }) as entities.Note;

	test('要求を送ったあとに付けたリアクションは、遅れて届いた結果で消さない', () => {
		const { live } = mount('late', 'succeeded');
		const requestedAt = Date.now() - 100;
		noteEvents.emit('reacted:late', { userId: 'viewer', reaction: '👍' });
		emitRefreshedNotes([fresh('late', {})], requestedAt);
		expect(live.myReaction).toBe('👍');
		expect(live.reactionCount).toBe(1);
	});

	test('自分のリアクションを含む結果のあとに同じ知らせが届いても、二重に数えない', () => {
		const { live } = mount('own', 'succeeded');
		emitRefreshedNotes([fresh('own', { reactions: { '👍': 1 }, reactionCount: 1, myReaction: '👍' })], Date.now() + 1);
		noteEvents.emit('reacted:own', { userId: 'viewer', reaction: '👍' });
		expect(live.reactionCount).toBe(1);
		noteEvents.emit('reacted:own', { userId: 'someone', reaction: '👍' });
		expect(live.reactionCount).toBe(2);
	});

	test('要求のあとにほかの人のリアクションが届いても、控えの古い件数と自分のリアクションを残さない', () => {
		const { live } = mount('stale', 'succeeded');
		const requestedAt = Date.now() - 100;
		noteEvents.emit('reacted:stale', { userId: 'someone', reaction: '👍' });
		emitRefreshedNotes([fresh('stale', { reactions: { '👍': 11 }, reactionCount: 11, myReaction: '👍' })], requestedAt);
		expect(live.reactionCount).toBe(11);
		expect(live.myReaction).toBe('👍');
	});

	test('要求のあとの取り消しと付け替えを、届いた結果に重ねる', () => {
		const requestedAt = Date.now() - 100;
		const before = { reactions: { '👍': 3 }, reactionCount: 3, myReaction: '👍' };
		const removed = mount('removed', 'succeeded').live;
		noteEvents.emit('unreacted:removed', { userId: 'viewer', reaction: '👍' });
		emitRefreshedNotes([fresh('removed', before)], requestedAt);
		expect(removed).toMatchObject({ reactions: { '👍': 2 }, reactionCount: 2, myReaction: null });

		const changed = mount('changed', 'succeeded').live;
		noteEvents.emit('unreacted:changed', { userId: 'viewer', reaction: '👍' });
		noteEvents.emit('reacted:changed', { userId: 'viewer', reaction: '🎉' });
		emitRefreshedNotes([fresh('changed', before)], requestedAt);
		expect(changed).toMatchObject({ reactions: { '👍': 2, '🎉': 1 }, reactionCount: 3, myReaction: '🎉' });
	});

	test('要求のあとの自分の投票は、入っていないときだけ重ねる', () => {
		const requestedAt = Date.now() - 100;
		const poll = (votes: number, isVoted: boolean) => ({ poll: { multiple: false, expiresAt: null, choices: [{ text: 'a', votes, isVoted }] } }) as never;
		for (const [id, votes, isVoted] of [['before-vote', 4, false], ['after-vote', 5, true]] as const) {
			const { live } = mount(id, 'succeeded');
			live.pollChoices = [{ text: 'a', votes: 0, isVoted: false }];
			noteEvents.emit(`pollVoted:${id}`, { userId: 'viewer', choice: '0' });
			emitRefreshedNotes([fresh(id, poll(votes, isVoted))], requestedAt);
			expect(live.pollChoices[0]).toMatchObject({ votes: 5, isVoted: true });
		}
	});
});
