/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Readable } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import { DEFAULT_POLICIES } from '@/core/RoleService.js';
import Update, { FEDERATED_PROFILE_UPDATE_RATE_LIMIT, meta } from '@/server/api/endpoints/i/update.js';

type Options = {
	user?: Record<string, unknown>;
	profile?: Record<string, unknown>;
	policies?: Record<string, unknown>;
	limited?: boolean;
	packRejects?: boolean;
	acceptRejects?: boolean;
};

// i/update を、依存を差し替えて直接作る
function fixture(options: Options = {}) {
	const stored: Record<string, unknown> = {
		id: 'owner', host: null, username: 'owner', name: 'あ', emojis: [], tags: [], avatarId: null, bannerId: null,
		isLocked: false, isCat: false, isBot: false, alsoKnownAs: null, noteCharm: null, avatarDecorations: [], ...options.user,
	};
	const profile: Record<string, unknown> = {
		fields: [{ name: 'サイト', value: 'https://example.test/' }],
		verifiedLinks: ['https://example.test/'],
		description: null, followedMessage: null, location: null, birthday: null, hataConsentNoteCharm: true,
		followingVisibility: 'public', followersVisibility: 'public', ...options.profile,
	};
	const users = { findOneByOrFail: vi.fn(async () => stored), update: vi.fn() };
	const profiles = { findOneByOrFail: vi.fn(async () => profile), update: vi.fn() };
	const global = { publishInternalEvent: vi.fn(), publishMainStream: vi.fn() };
	let acceptSettled = false;
	const acceptAll = vi.fn(async () => {
		await new Promise(resolve => setTimeout(resolve, 5)); // 後の tick で終わる
		if (options.acceptRejects) throw new Error('accept failed');
		acceptSettled = true;
	});
	const sentAfterAccept: boolean[] = [];
	const federation = { publishToFollowers: vi.fn(() => { sentAfterAccept.push(acceptSettled); }) };
	const hashtags = { updateUsertags: vi.fn() };
	const resolveUser = vi.fn(async () => ({ id: 'remote' }));
	const getPage = vi.fn(async () => ({ body: Readable.from(['<html></html>']) }));
	const limit = vi.fn(async () => options.limited ? { code: 'x', info: { remaining: 0, resetMs: 1000, fullResetMs: 1000 } } : null);
	const cacheSet = vi.fn();
	const decorations = [{ id: 'deco1' }, { id: 'deco2' }];
	const avatarDecorationService = {
		getAll: vi.fn(async () => decorations),
		getAvailability: vi.fn(async () => new Map(decorations.map(d => [d.id, null]))),
	};
	const roles = {
		getUserPolicies: vi.fn(async () => ({ ...DEFAULT_POLICIES, rateLimitFactor: 1, ...options.policies })),
		isModerator: vi.fn(async () => false),
	};
	const endpoint = new Update(
		{ url: 'https://local.test' } as never, { prohibitedWordsForNameOfUser: [] } as never, users as never, profiles as never,
		{} as never, {} as never,
		{ pack: async () => { if (options.packRejects) throw new Error('pack failed'); return {}; }, getUserUri: () => 'https://remote.test/users/a' } as never, {} as never, global as never,
		{ acceptAllFollowRequests: acceptAll } as never, federation as never,
		{ resolveUser } as never, { logger: { warn: vi.fn(), error: vi.fn() } } as never, hashtags as never, roles as never,
		{ userProfileCache: { set: cacheSet } } as never, { send: getPage } as never, avatarDecorationService as never,
		{ isKeyWordIncluded: () => false } as never, { create: vi.fn() } as never,
		{ limit } as never,
	);
	return {
		users, profiles, global, hashtags, resolveUser, limit, federation, cacheSet, acceptAll, sentAfterAccept, profile,
		save: async (ps: Record<string, unknown>) => {
			const result = await endpoint.exec(ps as never, stored as never, null, null);
			await new Promise(resolve => setImmediate(resolve));
			return result;
		},
		published: () => federation.publishToFollowers.mock.calls.length,
		verified: () => getPage.mock.calls.length,
	};
}

describe('i/update の送信条件', () => {
	test.each([
		['ミュート', { mutedWords: [['x']] }],
		['通知の相手', { notificationRecieveConfig: { note: { type: 'never' } } }],
		['ノートチャーム', { noteCharm: null }],
		['バッジ', { showHataskFlowerCount: true }],
		['同じ名前', { name: 'あ' }],
		['前後の空白だけ違う名前', { name: ' あ ' }],
	])('%s だけでは送らない', async (_, ps) => {
		const f = fixture();
		await f.save(ps);
		expect(f.published()).toBe(0);
		expect(f.verified()).toBe(0);
		expect(f.limit).not.toHaveBeenCalled();
		if ('name' in ps || 'noteCharm' in ps) expect(f.profiles.update).not.toHaveBeenCalled(); // 空の更新は TypeORM が例外にする
		for (const [, values] of f.profiles.update.mock.calls) expect(values).not.toHaveProperty('verifiedLinks');
	});

	test.each([
		['名前', { name: 'い' }], ['鍵', { isLocked: true }], ['ネコ', { isCat: true }],
		['自己紹介', { description: '#タグ' }], ['過去のノート', { makeNotesHiddenBefore: -3600 }], ['アイコンを外す', { avatarId: null }],
	])('%s を変えると 1 回だけ送る', async (_, ps) => {
		const f = fixture({ user: { avatarId: 'old' } });
		await f.save(ps);
		expect(f.published()).toBe(1);
		expect(f.limit).toHaveBeenCalledTimes(1);
		expect(f.limit).toHaveBeenCalledWith(FEDERATED_PROFILE_UPDATE_RATE_LIMIT, 'owner', 1);
	});

	const deco = { id: 'deco1', angle: 0, flipH: false, offsetX: 0, offsetY: 0, scale: 1, opacity: 1 };
	test.each([
		['デコレーションを足す', { avatarDecorations: [{ id: 'deco1' }] }, {}, { user: { avatarDecorations: [deco] } }],
		['デコレーションを全部外す', { avatarDecorations: [] }, { user: { avatarDecorations: [deco] } }, {}],
		['フォロー一覧を非公開にする', { followingVisibility: 'private' }, {}, { profile: { followingVisibility: 'private' } }],
		['フォロワー一覧を非公開にする', { followersVisibility: 'private' }, {}, { profile: { followersVisibility: 'private' } }],
	])('%s と 1 回だけ送り、保存済みと同じ値なら送らない', async (_, ps, before, after) => {
		const f = fixture(before as Options);
		await f.save(ps);
		expect(f.published()).toBe(1);
		expect(f.limit).toHaveBeenCalledTimes(1);

		const same = fixture(after as Options);
		await same.save(ps);
		expect(same.published()).toBe(0);
		expect(same.limit).not.toHaveBeenCalled();
	});

	test('鍵を外すと、承認待ちのフォローを承認してから送る', async () => {
		const f = fixture({ user: { isLocked: true } });
		await f.save({ isLocked: false });
		expect(f.acceptAll).toHaveBeenCalledTimes(1);
		expect(f.published()).toBe(1);
		expect(f.acceptAll.mock.invocationCallOrder[0]).toBeLessThan(f.federation.publishToFollowers.mock.invocationCallOrder[0]);
		expect(f.sentAfterAccept).toEqual([true]);
	});

	test('承認に失敗しても、更新は送る', async () => {
		const f = fixture({ user: { isLocked: true }, acceptRejects: true });
		await expect(f.save({ isLocked: false })).rejects.toThrow('accept failed');
		expect(f.published()).toBe(1);
	});

	test('承認の前に、プロフィールのキャッシュを新しくする', async () => {
		const f = fixture({ user: { isLocked: true } });
		await f.save({ isLocked: false, followedMessage: 'よろしく' });
		expect(f.cacheSet).toHaveBeenCalledWith('owner', f.profile);
		expect(f.cacheSet.mock.invocationCallOrder[0]).toBeLessThan(f.acceptAll.mock.invocationCallOrder[0]);
	});

	test('保存のあとで pack が失敗しても、フォロワーへの送信は 1 回済んでいる', async () => {
		const f = fixture({ packRejects: true });
		await expect(f.save({ name: 'い' })).rejects.toThrow('pack failed');
		expect(f.published()).toBe(1);
	});

	test('追加情報を送ると、確認済みの印を消してリンクを確認し直す', async () => {
		const f = fixture();
		await f.save({ fields: [{ name: 'サイト', value: 'https://example.test/' }] });
		expect(f.published()).toBe(0);
		expect(f.verified()).toBe(1);
		expect(f.profiles.update).toHaveBeenCalledWith('owner', expect.objectContaining({ verifiedLinks: [] }));
		expect(f.limit).toHaveBeenCalledTimes(1);
	});

	test('上限に達したら何も保存しない', async () => {
		const f = fixture({ limited: true });
		await expect(f.save({ name: 'い', mutedWords: [['x']] })).rejects.toMatchObject({ code: 'RATE_LIMIT_EXCEEDED', httpStatusCode: 429, info: { remaining: 0, resetMs: 1000, fullResetMs: 1000 } });
		expect(f.users.update).not.toHaveBeenCalled();
		expect(f.profiles.update).not.toHaveBeenCalled();
		expect(f.cacheSet).not.toHaveBeenCalled();
		expect(f.global.publishInternalEvent).not.toHaveBeenCalled();
		expect(f.hashtags.updateUsertags).not.toHaveBeenCalled();
		expect(f.global.publishMainStream).not.toHaveBeenCalled();
		expect(f.federation.publishToFollowers).not.toHaveBeenCalled();
	});

	test('移行元は、問い合わせの前に数える', async () => {
		const f = fixture({ limited: true });
		await expect(f.save({ alsoKnownAs: ['@a@remote.test'] })).rejects.toMatchObject({ code: 'RATE_LIMIT_EXCEEDED', httpStatusCode: 429 });
		expect(f.resolveUser).not.toHaveBeenCalled();
	});

	test('移行元と名前を同時に変えても、数えるのは 1 回', async () => {
		const f = fixture();
		await f.save({ alsoKnownAs: ['@a@remote.test'], name: 'い' });
		expect(f.limit).toHaveBeenCalledTimes(1);
		expect(f.published()).toBe(1);
	});

	test('rateLimitFactor が 0 の人は数えない', async () => {
		const f = fixture({ policies: { rateLimitFactor: 0 } });
		await f.save({ name: 'い' });
		expect(f.published()).toBe(1);
		expect(f.limit).not.toHaveBeenCalled();
	});

	test('送信しない更新は 1 時間 120 回、送信する更新は 20 回', () => {
		expect(meta.limit.max).toBe(120);
		expect(FEDERATED_PROFILE_UPDATE_RATE_LIMIT.max).toBe(20);
		expect(FEDERATED_PROFILE_UPDATE_RATE_LIMIT.duration).toBe(3600000);
	});
});
