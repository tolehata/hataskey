/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { setImmediate } from 'node:timers/promises';
import { describe, expect, test, vi } from 'vitest';
import { ApInboxService } from '@/core/activitypub/ApInboxService.js';
import type { IAnnounce, IUpdate } from '@/core/activitypub/type.js';
import { UtilityService } from '@/core/UtilityService.js';
import type { MiRemoteUser } from '@/models/User.js';
import type { MiNote } from '@/models/Note.js';

const actorUri = 'https://remote.example/users/alice';

// 旗鯖fork: 終わるたびにやり直すのをやめ、Redis の鍵がある間（6 時間）は試さない
test('stale actor refreshes coalesce while pending and wait for the cooldown after either outcome', async () => {
	const refresh = Promise.withResolvers<void>();
	const refreshActor = vi.fn().mockReturnValueOnce(refresh.promise)
		.mockRejectedValueOnce(new Error('fetch failed')).mockResolvedValue(undefined);
	const updatePerson = vi.fn((uri: string, resolver?: object) => resolver ? Promise.resolve() : refreshActor(uri));
	const person = { type: 'Person', id: actorUri };
	const resolver = { resolve: vi.fn().mockResolvedValue(person) };
	const error = vi.fn();
	const keys = new Set<string>();
	const set = vi.fn(async (key: string, ..._: unknown[]) => keys.has(key) ? null : (keys.add(key), 'OK'));
	const latest: { lastFetchedAt: Date | null } = { lastFetchedAt: null };
	// 裏の更新は DB と Redis を待ってから始まる
	const settle = async () => { for (let i = 0; i < 3; i++) await setImmediate(); };
	const service: ApInboxService = Object.assign(Object.create(ApInboxService.prototype), {
		staleActorRefreshes: new Set(),
		apResolverService: { createResolver: () => resolver },
		apPersonService: { updatePerson },
		usersRepository: { findOne: async () => latest },
		redisClient: { set },
		logger: { error, debug: vi.fn() },
	});
	const actor = { id: 'alice', uri: actorUri, lastFetchedAt: null } as MiRemoteUser;
	const deliver = () => service.performActivity(actor, { type: 'Unknown' });

	await Promise.all(Array.from({ length: 50 }, deliver));
	await settle();
	expect(refreshActor.mock.calls).toEqual([[actorUri]]);
	// 旗鯖fork: Hataskey の Update の処理はノートの編集のために活動の id を読む
	const update: IUpdate = { type: 'Update', id: `${actorUri}#update`, actor: actorUri, object: person };
	await expect(service.performActivity(actor, update)).resolves.toBe('ok: Person updated');
	expect(updatePerson).toHaveBeenLastCalledWith(actorUri, resolver, person);
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(1);

	refresh.resolve();
	await settle();
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(1);
	expect(set).toHaveBeenLastCalledWith('stale-actor-refresh:alice', '1', 'EX', 60 * 60 * 6, 'NX');

	// 待ち時間が過ぎると 1 回だけ試し、失敗しても次の待ち時間まで試さない
	keys.clear();
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(2);
	expect(error).toHaveBeenCalledWith(new Error('fetch failed'));
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(2);

	keys.clear();
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(3);

	// DB ではもう新しくなっているなら、鍵も使わずにやめる
	keys.clear();
	latest.lastFetchedAt = new Date();
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(3);
	expect(keys.size).toBe(0);
});

describe('Announce', () => {
	const noteUri = 'https://remote.example/notes/1';

	const createService = (renote: Partial<MiNote>, relays: { inbox: string }[] = []) => {
		const create = vi.fn().mockResolvedValue(undefined);
		const publishNotesStream = vi.fn();
		const service: ApInboxService = Object.assign(Object.create(ApInboxService.prototype), {
			staleActorRefreshes: new Set([actorUri]),
			config: { url: 'https://local.example' },
			logger: { info: vi.fn(), error: vi.fn(), debug: vi.fn() },
			apResolverService: { createResolver: () => ({ resolve: vi.fn().mockResolvedValue({ type: 'Note', id: noteUri }) }) },
			relayService: { getAcceptedRelays: async () => relays },
			utilityService: { isFederationAllowedUri: () => true },
			appLockService: { getApLock: async () => () => {} },
			apNoteService: {
				fetchNote: vi.fn().mockResolvedValue(null),
				resolveNote: vi.fn().mockResolvedValue({
					id: 'renote', userHost: 'remote.example', localOnly: false, text: null, cw: null, replyId: null, hasPoll: false, fileIds: [], ...renote,
				}),
			},
			noteEntityService: { isVisibleForMe: async () => true, pack: async (note: MiNote) => note },
			apAudienceService: { parseAudience: async () => ({ visibility: 'public', visibleUsers: [] }) },
			idService: { parse: () => ({ date: new Date(0) }) },
			noteCreateService: { create },
			globalEventService: { publishNotesStream },
		});
		return { service, create, publishNotesStream };
	};

	const announce = (service: ApInboxService) => {
		const activity: IAnnounce = { type: 'Announce', id: 'https://remote.example/activities/1', actor: actorUri, object: noteUri };
		return service.performActivity({ uri: actorUri, inbox: `${actorUri}/inbox`, lastFetchedAt: new Date(), isSuspended: false } as MiRemoteUser, activity);
	};

	test.each([['ふつうの投稿', {}], ['引用', { renoteId: 'quoted', text: 'quote' }], ['添付だけの引用', { renoteId: 'quoted', fileIds: ['file'] }]])('%sはリノートになる', async (_, renote) => {
		const { service, create } = createService(renote);
		await announce(service);
		expect(create).toHaveBeenCalledTimes(1);
	});

	test('引用でないリノートは、もう一度リノートできない', async () => {
		const { service, create } = createService({ renoteId: 'renoted' });
		await expect(announce(service)).resolves.toBe('skip: cannot renote pure renote');
		expect(create).not.toHaveBeenCalled();
	});

	test('リレーから届いた投稿は、これまでどおりタイムラインに流す', async () => {
		const { service, create, publishNotesStream } = createService({ text: 'hello' }, [{ inbox: `${actorUri}/inbox` }]);
		await announce(service);
		expect(publishNotesStream).toHaveBeenCalledTimes(1);
		expect(create).not.toHaveBeenCalled();
	});
});

describe('チャットのメッセージの受信', () => {
	type Row = { uri: string; fromUserId: string; host: string };
	const recipientUri = 'https://local.example/users/bob';
	const publicUri = 'https://www.w3.org/ns/activitystreams#Public';
	const person = (host: string) => ({ id: `user@${host}`, uri: `https://${host}/users/u`, host, lastFetchedAt: new Date(), isSuspended: false }) as MiRemoteUser;

	const createService = (rows: Row[] = [], recipientCanChat = true) => {
		const createNote = vi.fn();
		const unlock = vi.fn();
		const createMessageToUser = vi.fn(async (from: MiRemoteUser, _to: unknown, params: { uri: string }) => {
			rows.push({ uri: params.uri, fromUserId: from.id, host: from.host });
		});
		const service: ApInboxService = Object.assign(Object.create(ApInboxService.prototype), {
			staleActorRefreshes: new Set(),
			logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
			utilityService: new UtilityService({ host: 'local.example', url: 'https://local.example' } as never, {} as never),
			apResolverService: { createResolver: () => ({ resolve: async (value: unknown) => value }) },
			appLockService: { getApLock: async () => unlock },
			chatMessagesRepository: {
				findOneBy: async ({ uri }: { uri: string }) => rows.find(row => row.uri === uri) ?? null,
				exists: async ({ where }: { where: { uri: string; fromUserId?: string; fromUser?: { host: string } } }) => rows.some(row => row.uri === where.uri
					&& (where.fromUserId === undefined || row.fromUserId === where.fromUserId)
					&& (where.fromUser === undefined || row.host === where.fromUser.host)),
			},
			apPersonService: {
				resolvePerson: async (uri: string) => {
					if (uri !== recipientUri) throw new Error('not a person');
					return { id: 'bob', host: null, username: 'bob' };
				},
			},
			apNoteService: { fetchNote: async () => null, createNote, extractEmojis: async () => [] },
			apMfmService: { htmlToMfm: (html: string) => html },
			roleService: { getUserPolicies: async () => ({ chatAvailability: recipientCanChat ? 'available' : 'unavailable' }) },
			userEntityService: { isLocalUser: (user: { host: string | null }) => user.host == null },
			chatService: { createMessageToUser },
		});
		const deliver = (actor: MiRemoteUser, object: Record<string, unknown>, to = [recipientUri]) => service.performActivity(actor, {
			type: 'Create', id: `https://${actor.host}/activities/1`, actor: actor.uri, to, object: { type: 'Note', content: 'hi', to, ...object },
		} as never);
		return { deliver, createNote, createMessageToUser, unlock, rows };
	};

	test('本人のサーバーの id を持つメッセージは届く（attributedTo の無い古い形も）', async () => {
		const f = createService();
		const alice = person('a.example');
		await f.deliver(alice, { id: 'https://a.example/chat/messages/1', _misskey_talk: true, attributedTo: alice.uri });
		await f.deliver(alice, { id: 'https://a.example/chat/messages/2', _misskey_talk: true });
		expect(f.createMessageToUser.mock.calls.map(([, , params]) => params.uri)).toEqual(['https://a.example/chat/messages/1', 'https://a.example/chat/messages/2']);
		expect(f.unlock).toHaveBeenCalledTimes(2);
	});

	test('ポート番号の付いたサーバーのメッセージも届き、ポート違いは受け取らない', async () => {
		const f = createService();
		const alice = person('a.example:8443');
		await f.deliver(alice, { id: 'https://a.example:8443/chat/messages/1', _misskey_talk: true });
		await f.deliver(alice, { id: 'https://a.example:9443/chat/messages/1', _misskey_talk: true });
		expect(f.rows.map(row => row.uri)).toEqual(['https://a.example:8443/chat/messages/1']);
	});

	test.each([
		['ほかのサーバーの id', { id: 'https://local.example/notes/popular' }],
		['ほかの人の attributedTo', { id: 'https://evil.example/chat/messages/1', attributedTo: 'https://a.example/users/u' }],
		['URL でない id', { id: 'nothing' }],
	])('%s のメッセージは保存しない', async (_, object) => {
		const f = createService();
		await f.deliver(person('evil.example'), { _misskey_talk: true, ...object });
		expect(f.createMessageToUser).not.toHaveBeenCalled();
		expect(f.createNote).not.toHaveBeenCalled();
	});

	test('同じメッセージが再び届いても、増えるのは 1 件だけ', async () => {
		const f = createService();
		for (let i = 0; i < 3; i++) await f.deliver(person('a.example'), { id: 'https://a.example/chat/messages/1', _misskey_talk: true });
		expect(f.createMessageToUser).toHaveBeenCalledTimes(1);
	});

	test('メッセージへの返信は、_misskey_talk が無くてもチャットに入る', async () => {
		const f = createService([{ uri: 'https://a.example/chat/messages/1', fromUserId: 'user@a.example', host: 'a.example' }]);
		await f.deliver(person('a.example'), { id: 'https://a.example/notes/2', inReplyTo: 'https://a.example/chat/messages/1' });
		await f.deliver(person('a.example'), { id: 'https://a.example/notes/3', inReplyTo: 'https://local.example/chat/messages/9' });
		expect(f.createMessageToUser).toHaveBeenCalledTimes(2);
		expect(f.createNote).not.toHaveBeenCalled();
	});

	test.each(['https://local.example/notes/popular', 'https://b.example/notes/popular'])('ほかのサーバーの投稿の URL（%s）を名乗る行が残っていても、その投稿への返信は投稿として届く', async target => {
		const f = createService([{ uri: target, fromUserId: 'user@evil.example', host: 'evil.example' }]);
		await f.deliver(person('a.example'), { id: 'https://a.example/notes/1', inReplyTo: target }, [publicUri]);
		expect(f.createNote).toHaveBeenCalledTimes(1);
		expect(f.createMessageToUser).not.toHaveBeenCalled();
	});

	test('宛先がチャットを使えないときは、これまでどおりダイレクトの投稿にする', async () => {
		const f = createService([], false);
		await f.deliver(person('a.example'), { id: 'https://a.example/chat/messages/1', _misskey_talk: true });
		expect(f.createNote).toHaveBeenCalledTimes(1);
		expect(f.createMessageToUser).not.toHaveBeenCalled();
	});
});
