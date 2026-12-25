/* SPDX-License-Identifier: AGPL-3.0-only */
import { EventEmitter } from 'node:events';
import { describe, expect, test, vi } from 'vitest';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { AvatarDecorationService } from '@/core/AvatarDecorationService.js';
import { hasCompletedHataskFlowerCollection, hasCompletedHataskFlowerCollectionMany } from '@/core/hatask-flower-completion.js';
import { HATASK_FLOWER_CATALOG } from '@/misc/hatask-flower-catalog.js';
import { flowerSeason } from '@/core/hatask-flower-v2.js';
import { NoteStreamingHidingService } from '@/server/api/stream/NoteStreamingHidingService.js';
import { StreamingChannelFanout } from '@/server/api/stream/StreamingChannelFanout.js';
import Connection from '@/server/api/stream/Connection.js';
import type { Packed } from '@/misc/json-schema.js';
import type { FindOperator } from 'typeorm';

vi.mock('@/core/RoleService.js', () => ({ RoleService: class {} }));
vi.mock('@/core/ReactionsBufferingService.js', () => ({ ReactionsBufferingService: class {} }));

/* eslint-disable @typescript-eslint/no-explicit-any -- Services are exercised with in-memory repositories. */
type Node = { id: string; userId: string; channelId: string | null; replyId: string | null; renoteId: string | null };

function visibilityFixture(nodes: Node[], privateChannelIds: string[] = [], members: string[] = []) {
	const byId = new Map(nodes.map(node => [node.id, node]));
	const notesRepository = { find: vi.fn(async ({ where }: { where: { id: FindOperator<string[]> } }) => where.id.value.flatMap(id => {
		const node = byId.get(id);
		return node ? [{ ...node }] : [];
	})) };
	const channelsRepository = { findBy: vi.fn(async ({ id }: { id: FindOperator<string[]> }) => id.value.map(key => ({ id: key, isPrivate: privateChannelIds.includes(key), userId: 'owner', moderatorUserIds: [] }))) };
	const channelMembersRepository = { findBy: vi.fn(async ({ channelId, userId }: { channelId: FindOperator<string[]>; userId: string }) => members.includes(userId) ? channelId.value.map(id => ({ channelId: id, userId })) : []) };
	const roleService = { isModerator: vi.fn(async () => false), isAdministrator: vi.fn(async () => false) };
	const service = Object.assign(Object.create(NoteEntityService.prototype), { notesRepository, channelsRepository, channelMembersRepository, roleService }) as NoteEntityService;
	return { service, notesRepository, channelsRepository };
}

// A deep public thread: leaf -> 7 -> ... -> 1 -> root.
const thread: Node[] = [
	{ id: 'root', userId: 'a', channelId: null, replyId: null, renoteId: null },
	...Array.from({ length: 8 }, (_, index) => ({ id: index === 7 ? 'leaf' : `n${index + 1}`, userId: 'a', channelId: null, replyId: index === 0 ? 'root' : `n${index}`, renoteId: null })),
];

describe('channel visibility reuses immutable ancestor data', () => {
	test('a repeated check of the same reply chain does not walk the database again', async () => {
		const f = visibilityFixture(thread);
		const leaf = { id: 'leaf', userId: 'a', channelId: null, replyId: 'n7', renoteId: null };
		expect(await f.service.isChannelVisibleForMe(leaf, 'viewer')).toBe(true);
		const firstWalk = f.notesRepository.find.mock.calls.length;
		expect(firstWalk).toBe(8);
		// Every subsequent reaction event for the same note (any viewer) is answered from memory.
		for (const viewer of ['viewer', 'other', null]) expect(await f.service.isChannelVisibleForMe(leaf, viewer)).toBe(true);
		expect(f.notesRepository.find).toHaveBeenCalledTimes(firstWalk);
	});

	test('cached ancestors still apply each viewer\'s current channel access', async () => {
		const nodes: Node[] = [
			{ id: 'secret', userId: 'a', channelId: 'private', replyId: null, renoteId: null },
			{ id: 'reply', userId: 'b', channelId: 'private', replyId: 'secret', renoteId: null },
		];
		const f = visibilityFixture(nodes, ['private'], ['member']);
		const reply = { id: 'reply', userId: 'b', channelId: 'private', replyId: 'secret', renoteId: null };
		expect(await f.service.isChannelVisibleForMe(reply, 'member')).toBe(true);
		expect(await f.service.isChannelVisibleForMe(reply, 'stranger')).toBe(false);
		expect(await f.service.isChannelVisibleForMe(reply, null)).toBe(false);
		// Access is never cached: the channel row is reread for every decision.
		expect(f.channelsRepository.findBy).toHaveBeenCalledTimes(3);
		expect(f.notesRepository.find).toHaveBeenCalledTimes(1);
	});

	test('the cache is per instance, so independent services never share stale graphs', async () => {
		const first = visibilityFixture(thread);
		const second = visibilityFixture(thread);
		const leaf = { id: 'leaf', userId: 'a', channelId: null, replyId: 'n7', renoteId: null };
		await first.service.isChannelVisibleForMe(leaf, null);
		await second.service.isChannelVisibleForMe(leaf, null);
		expect(second.notesRepository.find).toHaveBeenCalledTimes(8);
	});
});

// 旗鯖fork: 新着の配信は、受け取る接続の数だけ同時に filter() を呼ぶ。
describe('新着の配信の可視判定', () => {
	const viewers = Array.from({ length: 200 }, (_, index) => index === 0 ? 'member' : index === 1 ? null : `viewer${index}`);
	/** ストリームに流れる形。pack() はチャンネル外の channelId を省き、返信先のそのまた返信先も省く。 */
	const packed = (id: string, overrides: Record<string, unknown> = {}): Packed<'Note'> => JSON.parse(JSON.stringify({
		id, userId: 'a', user: { id: 'a', host: null }, createdAt: '2026-01-01T00:00:00.000Z', visibility: 'public', text: 'body', cw: null,
		fileIds: [], files: [], reactions: {}, channelId: undefined, replyId: null, renoteId: null, ...overrides,
	}));

	function streamFixture(nodes: Node[], followers: string[] = []) {
		const f = visibilityFixture(nodes, ['private'], ['member']);
		const followingsRepository = {
			exists: vi.fn(async ({ where }: { where: { followerId: string } }) => followers.includes(where.followerId)),
			find: vi.fn(async ({ where }: { where: { followerId: FindOperator<string[]> } }) => where.followerId.value.filter(id => followers.includes(id)).map(followerId => ({ followerId }))),
		};
		const exists = vi.fn(async ({ where }: { where: { id: string; userId: string } }) => nodes.some(node => node.id === where.id && node.userId === where.userId));
		Object.assign(f.service, { meta: { ugcVisibilityForVisitor: 'all' }, followingsRepository });
		Object.assign(f.notesRepository, { exists });
		const streaming = new NoteStreamingHidingService({ ugcVisibilityForVisitor: 'all' } as never, f.service);
		const deliver = (note: Packed<'Note'>, to: (string | null)[] = viewers) => Promise.all(to.map(viewer => streaming.filter(note, viewer)));
		return { ...f, exists, streaming, deliver, followingsRepository };
	}

	test.each([
		['返信も引用も無いノート', packed('new')],
		['返信', packed('new', { replyId: 'root', reply: packed('root') })],
		['引用とその返信先', packed('new', { renoteId: 'q', renote: packed('q', { replyId: 'root', reply: packed('root') }) })],
	])('%s: 200 人に配っても note を引かない', async (_, note) => {
		const f = streamFixture([]);
		expect((await f.deliver(note)).every(result => result === note)).toBe(true);
		expect(f.notesRepository.find).not.toHaveBeenCalled();
		expect(f.channelsRepository.findBy).not.toHaveBeenCalled();
	});

	test.each([
		['本体', packed('new', { channelId: 'private' })],
		['返信先', packed('new', { replyId: 'secret', reply: packed('secret', { channelId: 'private' }) })],
		['引用先', packed('new', { renoteId: 'secret', renote: packed('secret', { channelId: 'private' }) })],
		['引用先の返信先', packed('new', { renoteId: 'q', renote: packed('q', { replyId: 'secret', reply: packed('secret', { channelId: 'private' }) }) })],
	])('%sが非公開チャンネルの投稿なら、会員だけに届く', async (_, note) => {
		const f = streamFixture([]);
		expect((await f.deliver(note)).map(result => result != null)).toEqual(viewers.map(viewer => viewer === 'member'));
		// 会員かどうかは人ごとに今の値を引く（未ログインは引くまでもない）
		expect(f.channelsRepository.findBy).toHaveBeenCalledTimes(viewers.length);
	});

	test('省いた先祖は DB でたどるが、問い合わせは接続の数によらない', async () => {
		const f = streamFixture(thread);
		const note = packed('new', { replyId: 'leaf', reply: packed('leaf', { replyId: 'n7' }) });
		expect((await f.deliver(note)).every(result => result === note)).toBe(true);
		expect(f.notesRepository.find).toHaveBeenCalledTimes(8); // n7 から root まで
		await f.deliver(note);
		expect(f.notesRepository.find).toHaveBeenCalledTimes(8);
	});

	test('省いた先祖が非公開チャンネルの投稿なら、会員だけに届く', async () => {
		const f = streamFixture(thread.map(node => node.id === 'root' ? { ...node, channelId: 'private' } : node));
		const note = packed('new', { replyId: 'leaf', reply: packed('leaf', { replyId: 'n7' }) });
		expect((await f.deliver(note)).map(result => result != null)).toEqual(viewers.map(viewer => viewer === 'member'));
		expect(f.notesRepository.find).toHaveBeenCalledTimes(8);
	});

	test('返信先が削除済み（reply が null）でも、確認は 1 回にまとまる', async () => {
		const f = streamFixture([]);
		const note = packed('new', { replyId: 'deleted', reply: null });
		expect((await f.deliver(note)).every(result => result === note)).toBe(true);
		expect(f.notesRepository.find).toHaveBeenCalledTimes(1);
	});

	test('共有した問い合わせが失敗しても、待っていた人は自分で引き直し、失敗は残らない', async () => {
		const f = streamFixture([{ id: 'secret', userId: 'a', channelId: 'private', replyId: null, renoteId: null }]);
		f.notesRepository.find.mockRejectedValueOnce(new Error('connection lost'));
		const note = packed('new', { replyId: 'parent', reply: packed('parent', { replyId: 'secret' }) });
		const results = await Promise.allSettled(['x', 'member', 'y'].map(viewer => f.streaming.filter(note, viewer)));
		expect(results.map(result => result.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
		expect(results.slice(1).map(result => (result as PromiseFulfilledResult<unknown>).value)).toEqual([note, null]);
		expect(await f.streaming.filter(note, 'x')).toBeNull();
		expect(await f.streaming.filter(note, 'member')).toBe(note);
	});

	test('完全なノートと分からない写しの channelId の欠けは、null とみなさず DB で確かめる', async () => {
		const secret: Node = { id: 'secret', userId: 'a', channelId: 'private', replyId: null, renoteId: null };
		const f = streamFixture([secret]);
		// replyId・renoteId まで欠けた物は pack() の結果ではない
		expect(await f.streaming.filter(packed('secret', { replyId: undefined, renoteId: undefined }), 'x')).toBeNull();
		expect(await f.service.isChannelVisibleForMe({ id: 'secret', userId: 'a', replyId: null, renoteId: null }, 'x')).toBe(false);
		// noteStream の更新イベント（reacted・deleted など）の欠けは、今までどおり届けない
		const update = { id: 'secret', userId: 'a', userHost: null, replyId: null, renoteId: null, replyUserId: null, mentions: [], visibility: 'public', visibleUserIds: [], body: {} };
		expect(await f.streaming.canReceiveUpdates(update as never, 'member')).toBe(false);
		expect(await f.streaming.canReceiveUpdates({ ...update, channelId: 'private' } as never, 'x')).toBe(false);
	});

	test('reply を省いた返信先でも、「自分への返信なら見せる」は同じ判定になる', async () => {
		const mine: Node = { id: 'mine', userId: 'me', channelId: null, replyId: null, renoteId: null };
		const hidden = packed('parent', { visibility: 'followers', replyId: 'mine' });
		const note = packed('new', { replyId: 'parent', reply: hidden });
		const f = streamFixture([mine], ['follower']);
		const texts = async (g: typeof f) => (await g.deliver(note, ['me', 'follower', 'x', null, 'a'])).map(result => result?.reply?.text ?? null);
		expect(await texts(f)).toEqual(['body', 'body', null, null, 'body']);
		// 他人と分かっている人の分は、返信先を引かない
		expect(f.exists).toHaveBeenCalledTimes(1);
		// 返信先が消えていれば、前と同じく「自分への返信」とはみなさない
		expect(await texts(streamFixture([], ['follower']))).toEqual([null, 'body', null, null, 'body']);
	});
});

// 旗鯖fork: リアクションなどの更新イベントは、同じ物がそのノートを見ている全接続に渡る。
describe('更新イベントの投稿者', () => {
	type Author = { id: string; host: string | null; requireSigninToViewContents?: boolean; makeNotesHiddenBefore?: number | null; makeNotesFollowersOnlyBefore?: number | null };

	function updateFixture(privateChannelIds: string[] = []) {
		const f = visibilityFixture([], privateChannelIds, ['member']);
		const state: { author: Author | null } = { author: { id: 'author', host: null } };
		const usersRepository = {
			findOneBy: vi.fn(async (_where: { id: string }) => state.author && { ...state.author }),
			findOneByOrFail: vi.fn(async ({ id }: { id: string }) => ({ id, host: null })),
		};
		const followingsRepository = { count: vi.fn(async ({ where }: { where: { followerId: string } }) => where.followerId === 'follower' ? 1 : 0) };
		const roleService = { isModerator: async ({ id }: { id: string }) => id === 'admin', isAdministrator: async ({ id }: { id: string }) => id === 'admin' };
		Object.assign(f.service, { meta: { ugcVisibilityForVisitor: 'all' }, usersRepository, followingsRepository, roleService, idService: { parse: () => ({ date: new Date('2020-01-01') }) } });
		const streaming = new NoteStreamingHidingService({ ugcVisibilityForVisitor: 'all' } as never, f.service);
		return { ...f, state, usersRepository, streaming };
	}

	const event = (overrides: Record<string, unknown> = {}) => ({
		id: 'note', userId: 'author', userHost: null, channelId: null, replyId: null, renoteId: null, replyUserId: null,
		mentions: [], visibility: 'public', visibleUserIds: [], body: { reaction: '👍' }, ...overrides,
	});
	const viewers = [...Array.from({ length: 95 }, (_, index) => `viewer${index}`), 'author', 'admin', 'follower', 'member', null];

	/** 実際の接続につなぎ、Redis から来た 1 件を StreamingChannelFanout で配る。 */
	async function connectAll(streaming: NoteStreamingHidingService) {
		const fanout = new StreamingChannelFanout();
		const received = new Map<string | null, unknown[]>();
		const connections = await Promise.all(viewers.map(async viewer => {
			const connection = new Connection({} as never, {} as never, {} as never, {} as never, viewer == null ? null : { id: viewer } as never, null, streaming);
			const subscriber = new EventEmitter();
			fanout.attach(subscriber);
			const messages: unknown[] = [];
			received.set(viewer, messages);
			const socket = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, send: (data: string) => { messages.push(JSON.parse(data).body); } });
			await connection.listen(subscriber, socket as never);
			(connection as any).onSubscribeNote({ id: 'note' });
			return connection;
		}));
		const publish = async (body: unknown) => {
			for (const messages of received.values()) messages.length = 0;
			fanout.dispatch('noteStream:note', JSON.parse(JSON.stringify({ type: 'reacted', body })));
			await Promise.all(connections.map(connection => (connection as any).noteUpdateQueue(async () => {})));
			return viewers.filter(viewer => received.get(viewer)!.length > 0);
		};
		return { publish, dispose: () => connections.forEach(connection => connection.dispose()) };
	}

	test('見ている 100 人に配っても、投稿者は 1 回だけ引く。次のイベントでは引き直し、新しい設定で判定する', async () => {
		const f = updateFixture();
		const { publish, dispose } = await connectAll(f.streaming);
		try {
			expect(await publish(event())).toEqual(viewers);
			expect(f.usersRepository.findOneBy).toHaveBeenCalledTimes(1);
			f.state.author!.requireSigninToViewContents = true;
			expect(await publish(event())).toEqual(viewers.filter(viewer => viewer != null));
			f.state.author!.makeNotesFollowersOnlyBefore = 1900000000;
			expect(await publish(event())).toEqual(['author', 'admin', 'follower']);
			f.state.author!.makeNotesHiddenBefore = 1900000000;
			expect(await publish(event())).toEqual(['author', 'admin']);
			f.state.author = null; // 削除済み
			expect(await publish(event())).toEqual(['author', 'admin']);
			expect(f.usersRepository.findOneBy).toHaveBeenCalledTimes(5);
		} finally { dispose(); }
	});

	test('どの人の判定も、1 人ずつ調べた結果と同じ。人ごとの判定は共有しない', async () => {
		const settings: Partial<Author>[] = [{}, { requireSigninToViewContents: true }, { makeNotesHiddenBefore: 1900000000 }, { makeNotesFollowersOnlyBefore: 1900000000 }];
		const events = [event(), event({ visibility: 'followers' }), event({ visibility: 'followers', replyUserId: 'viewer1', mentions: ['viewer2'] }), event({ visibility: 'specified', visibleUserIds: ['viewer3'] }), event({ channelId: 'private' })];
		for (const setting of settings) {
			for (const body of events) {
				const f = updateFixture(['private']);
				Object.assign(f.state.author!, setting);
				const shared = await Promise.all(viewers.map(viewer => f.streaming.canReceiveUpdates(body as never, viewer)));
				expect(f.usersRepository.findOneBy).toHaveBeenCalledTimes(1);
				const alone = [];
				for (const viewer of viewers) alone.push(await f.service.isVisibleForMe(body as never, viewer));
				expect(shared).toEqual(alone);
			}
		}
	});

	test('見ているのが投稿者本人と管理者だけなら、引かない', async () => {
		const f = updateFixture();
		const body = event();
		expect(await Promise.all(['author', 'admin'].map(viewer => f.streaming.canReceiveUpdates(body as never, viewer)))).toEqual([true, true]);
		expect(f.usersRepository.findOneBy).not.toHaveBeenCalled();
	});

	test('失敗は、引いた人だけに留まり、残らない', async () => {
		const f = updateFixture();
		f.usersRepository.findOneBy.mockRejectedValueOnce(new Error('connection lost'));
		const body = event();
		const results = await Promise.allSettled(['x', 'y', 'z'].map(viewer => f.streaming.canReceiveUpdates(body as never, viewer)));
		expect(results.map(result => result.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
		expect(await f.streaming.canReceiveUpdates(body as never, 'x')).toBe(true);
	});
});

// 旗鯖fork: 同じノートの配信で閲覧者だけが違う問い合わせは、同じ処理の回の分だけ 1 本にまとめる。
describe('閲覧者をまとめた問い合わせ', () => {
	function batchFixture(followers: Set<string>, reactions: Map<string, string>) {
		const followingsRepository = {
			exists: vi.fn(async ({ where }: { where: { followeeId: string; followerId: string } }) => followers.has(`${where.followeeId}/${where.followerId}`)),
			find: vi.fn(async ({ where }: { where: { followeeId: string; followerId: FindOperator<string[]> } }) => where.followerId.value.filter(id => followers.has(`${where.followeeId}/${id}`)).reverse().map(followerId => ({ followerId }))),
		};
		const noteReactionsRepository = {
			findOneBy: vi.fn(async ({ noteId, userId }: { noteId: string; userId: string }) => reactions.has(`${noteId}/${userId}`) ? { reaction: reactions.get(`${noteId}/${userId}`)! } : null),
			find: vi.fn(async ({ where }: { where: { noteId: string; userId: FindOperator<string[]> } }) => where.userId.value.filter(id => reactions.has(`${where.noteId}/${id}`)).reverse().map(userId => ({ userId, reaction: reactions.get(`${where.noteId}/${userId}`)! }))),
		};
		const roleService = { isAdministrator: vi.fn(async ({ id }: { id: string }) => id === 'admin'), isModerator: vi.fn(async () => false) };
		const service = Object.assign(Object.create(NoteEntityService.prototype), {
			meta: { ugcVisibilityForVisitor: 'all' }, followingsRepository, noteReactionsRepository, roleService,
			reactionService: { convertLegacyReaction: (reaction: string) => reaction },
		}) as NoteEntityService;
		const streaming = new NoteStreamingHidingService({ ugcVisibilityForVisitor: 'all' } as never, service);
		return { service, streaming, followingsRepository, noteReactionsRepository, roleService };
	}

	const react = (f: ReturnType<typeof batchFixture>, noteId: string, viewer: string) => f.service.populateMyReaction({ id: noteId, reactions: {} }, viewer);
	const followersNote = (id: string, userId: string, overrides: Record<string, unknown> = {}) => ({
		id, userId, user: { id: userId, host: null }, createdAt: '2026-01-01T00:00:00.000Z', visibility: 'followers', text: id, cw: null,
		fileIds: [], files: [], reactions: {}, channelId: null, replyId: null, renoteId: null, ...overrides,
	}) as unknown as Packed<'Note'>;

	test('別のノート・別の人が混ざっても、取り違えない。相手ごとに 1 本', async () => {
		const viewers = Array.from({ length: 50 }, (_, index) => `v${index}`);
		const targets = ['a', 'b', 'c'];
		const reactions = new Map(viewers.flatMap((viewer, i) => targets.flatMap((target, j) => (i + j) % 3 === 0 ? [[`${target}/${viewer}`, `${target}-${viewer}`] as const] : [])));
		const followers = new Set(viewers.flatMap((viewer, i) => targets.flatMap((target, j) => (i * (j + 1)) % 4 === 0 ? [`${target}/${viewer}`] : [])));
		const f = batchFixture(followers, reactions);
		const pairs = viewers.flatMap(viewer => targets.map(target => [target, viewer] as const)).sort(([a, b], [c, d]) => (b + a).localeCompare(d + c));
		expect(await Promise.all(pairs.map(([target, viewer]) => react(f, target, viewer)))).toEqual(pairs.map(([target, viewer]) => reactions.get(`${target}/${viewer}`)));
		expect(f.noteReactionsRepository.find).toHaveBeenCalledTimes(3);
		expect(f.noteReactionsRepository.findOneBy).not.toHaveBeenCalled();
		const results = await Promise.all(pairs.map(([target, viewer]) => f.streaming.filter(followersNote(`note-${target}`, target), viewer)));
		expect(results.map(note => note!.isHidden !== true)).toEqual(pairs.map(([target, viewer]) => followers.has(`${target}/${viewer}`)));
		expect(f.followingsRepository.find).toHaveBeenCalledTimes(3);
		expect(f.followingsRepository.exists).not.toHaveBeenCalled();
	});

	test('結果を次の回へ持ち越さない（フォロー解除・リアクションの取り消しの直後）', async () => {
		const followers = new Set(['a/x', 'a/y']);
		const reactions = new Map([['a/x', '👍']]);
		const f = batchFixture(followers, reactions);
		const deliver = async () => [
			(await Promise.all(['x', 'y'].map(viewer => f.streaming.filter(followersNote('n', 'a'), viewer)))).map(note => note!.isHidden !== true),
			await Promise.all(['x', 'y'].map(viewer => react(f, 'a', viewer))),
		];
		expect(await deliver()).toEqual([[true, true], ['👍', undefined]]);
		followers.delete('a/x');
		reactions.clear();
		expect(await deliver()).toEqual([[false, true], [undefined, undefined]]);
	});

	test('問い合わせ中に来た人は、前の結果に相乗りせず次の 1 本で引く', async () => {
		const followers = new Set(['a/x']);
		const f = batchFixture(followers, new Map());
		let answer!: () => void;
		f.followingsRepository.exists.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve(true); }));
		const first = f.streaming.filter(followersNote('n', 'a'), 'x');
		await vi.waitFor(() => expect(f.followingsRepository.exists).toHaveBeenCalledOnce());
		followers.delete('a/x');
		const second = f.streaming.filter(followersNote('n', 'a'), 'x');
		expect((await second)?.isHidden).toBe(true);
		answer();
		expect((await first)?.isHidden).not.toBe(true);
	});

	test('まとめた問い合わせが失敗したら個別に引き直し、失敗は本人だけに留まる', async () => {
		const f = batchFixture(new Set(['a/x', 'a/z']), new Map([['a/x', '👍']]));
		f.followingsRepository.find.mockRejectedValue(new Error('connection lost'));
		f.followingsRepository.exists.mockImplementation(async ({ where }) => {
			if (where.followerId === 'y') throw new Error('connection lost');
			return where.followerId === 'x';
		});
		const results = await Promise.allSettled(['x', 'y', 'z'].map(viewer => f.streaming.filter(followersNote('n', 'a'), viewer)));
		expect(results.map(result => result.status === 'fulfilled' ? result.value!.isHidden !== true : 'rejected')).toEqual([true, 'rejected', false]);
		f.noteReactionsRepository.find.mockRejectedValue(new Error('connection lost'));
		expect(await Promise.all(['x', 'y'].map(viewer => react(f, 'a', viewer)))).toEqual(['👍', undefined]);
	});

	test('1 本に入れるのは 1,000 人まで。1 人だけなら今までと同じ問い合わせ', async () => {
		const reactions = new Map(Array.from({ length: 2500 }, (_, index) => [`a/v${index}`, `r${index}`] as const).filter((_, index) => index % 2 === 0));
		const f = batchFixture(new Set(), reactions);
		expect(await Promise.all(Array.from({ length: 2500 }, (_, index) => react(f, 'a', `v${index}`)))).toEqual(Array.from({ length: 2500 }, (_, index) => index % 2 === 0 ? `r${index}` : undefined));
		expect(f.noteReactionsRepository.find.mock.calls.map(([{ where }]) => where.userId.value.length)).toEqual([1000, 1000, 500]);
		expect(await react(f, 'a', 'v0')).toBe('r0');
		expect(f.noteReactionsRepository.findOneBy.mock.calls).toEqual([[{ userId: 'v0', noteId: 'a' }]]);
	});

	test('管理者かどうかは、付いているノートの数によらず 1 人 1 回だけ調べる', async () => {
		const f = batchFixture(new Set(), new Map());
		const note = followersNote('n', 'a', { replyId: 'r', reply: followersNote('r', 'b'), renoteId: 'q', renote: followersNote('q', 'c') });
		const [admin, other] = await Promise.all(['admin', 'other'].map(viewer => f.streaming.filter(note, viewer)));
		expect(admin).toBe(note);
		expect([other, other?.reply, other?.renote].map(x => x?.isHidden)).toEqual([true, true, true]);
		expect(f.roleService.isAdministrator.mock.calls.map(([{ id }]) => id).sort()).toEqual(['admin', 'other']);
		await f.streaming.filter(followersNote('n', 'other'), 'other'); // 自分のノートだけなら調べない
		expect(f.roleService.isAdministrator).toHaveBeenCalledTimes(2);
	});
});

describe('先祖をたどる前のスタッフの判定', () => {
	test('連合なども使う判定の入口は、今までどおりロールを先に調べない', async () => {
		const f = visibilityFixture(thread);
		const roleService = { isModerator: vi.fn(async () => true), isAdministrator: vi.fn(async () => true) };
		Object.assign(f.service, { roleService });
		const leaf = { id: 'leaf', userId: 'a', channelId: null, replyId: 'n7', renoteId: null };
		for (const viewer of [null, 'actor']) {
			Object.assign(f.service, { channelVisibilityNodes: undefined });
			f.notesRepository.find.mockClear();
			expect(await f.service.isChannelVisibleForMe(leaf, viewer)).toBe(true);
			expect(f.notesRepository.find).toHaveBeenCalledTimes(8);
		}
		expect(roleService.isModerator).not.toHaveBeenCalled();
		expect(roleService.isAdministrator).not.toHaveBeenCalled();
	});
});

describe('reward decoration completion is resolved once per page', () => {
	const season = flowerSeason(new Date());
	const speciesIds = HATASK_FLOWER_CATALOG.filter(flower => flower.season === season).map(flower => flower.id);

	function db(completedWallets: string[], harvested: Record<string, string[]>) {
		return {
			// EntityManager.query is generic (Promise<T>); the fake returns rows of several shapes.
			query: vi.fn(async (sql: string, params: unknown[] = []): Promise<any> => {
				if (sql.includes('hatask_drop_wallet') && sql.includes('ANY')) return (params[0] as string[]).filter(id => completedWallets.includes(id)).map(userId => ({ userId }));
				if (sql.includes('hatask_drop_wallet')) return [{ flowerCollectionCompletedAt: completedWallets.includes(params[0] as string) ? new Date() : null }];
				if (sql.includes('COUNT(DISTINCT')) return (params[0] as string[]).filter(id => id in harvested).map(userId => ({ userId, species: String(new Set(harvested[userId].filter(s => speciesIds.includes(s))).size) }));
				return (harvested[params[0] as string] ?? []).filter(s => speciesIds.includes(s)).map(speciesId => ({ speciesId }));
			}),
		};
	}

	test('the batched answer equals the per-user answer for every kind of collector', async () => {
		const harvested = { full: speciesIds, partial: speciesIds.slice(1), duplicate: [...speciesIds.slice(1), speciesIds[1]], none: [] as string[] };
		const users = ['wallet', 'full', 'partial', 'duplicate', 'none', 'unknown'];
		const batched = await hasCompletedHataskFlowerCollectionMany(db(['wallet'], harvested), users);
		for (const user of users) {
			expect(batched.get(user)).toBe(await hasCompletedHataskFlowerCollection(db(['wallet'], harvested), user));
		}
		expect([...batched.entries()].filter(([, done]) => done).map(([user]) => user).sort()).toEqual(['full', 'wallet']);
	});

	test('only local wearers of a reward decoration are looked up, in two queries total', async () => {
		const manager = db([], { a: speciesIds });
		const service = Object.assign(Object.create(AvatarDecorationService.prototype), { usersRepository: { manager } }) as AvatarDecorationService;
		// getAll is a @bindThis prototype getter; stub it on the instance.
		Object.defineProperty(service, 'getAll', { value: async () => [{ id: 'reward', requiresHataskFlowerCompletion: true }, { id: 'plain', requiresHataskFlowerCompletion: false }] });
		const completions = await service.getHataskFlowerCompletions([
			{ id: 'a', host: null, avatarDecorations: [{ id: 'reward' }] },
			{ id: 'b', host: null, avatarDecorations: [{ id: 'plain' }] },
			{ id: 'remote', host: 'remote.test', avatarDecorations: [{ id: 'reward' }] },
			{ id: 'bare', host: null, avatarDecorations: [] },
		] as any);
		expect([...completions.entries()]).toEqual([['a', true]]);
		expect(manager.query).toHaveBeenCalledTimes(2);
		expect((manager.query.mock.calls[0] as unknown as [string, string[][]])[1][0]).toEqual(['a']);
	});
});
