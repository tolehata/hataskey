/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { FEDERATED_PROFILE_KEYS, FEDERATED_USER_KEYS, hasFederatedChange } from '@/misc/profile-federation.js';
import type { MiUser } from '@/models/User.js';
import type { MiUserProfile } from '@/models/UserProfile.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 試し用の差し替えだけ any にする。 */

describe('hasFederatedChange', () => {
	const user = { name: 'a', emojis: [], tags: ['x'], isLocked: false, noteCharm: null, avatarDecorations: [] } as unknown as MiUser;
	const profile = { description: null, fields: [{ name: 'n', value: 'v' }], mutedWords: [], followingVisibility: 'public', followersVisibility: 'public' } as unknown as MiUserProfile;
	const changed = (u: Partial<MiUser>, p: Partial<MiUserProfile> = {}) => hasFederatedChange(user, u, profile, p);

	test('相手に見えない列（ミュート・noteCharm）だけの変更は変更なし', () => {
		expect(changed({ emojis: [], tags: ['x'] }, { mutedWords: [['y']] })).toBe(false);
		expect(changed({ noteCharm: { fileId: 'f' } as never })).toBe(false);
	});

	test('同じ値は変更なし、違う値は変更あり', () => {
		expect(changed({ name: 'a' })).toBe(false);
		expect(changed({ name: 'b' })).toBe(true);
		expect(changed({ isLocked: true })).toBe(true);
	});

	test('undefined と null は値なしとして同じ扱い', () => {
		expect(changed({}, { description: undefined })).toBe(false);
		expect(changed({}, { description: null })).toBe(false);
		expect(changed({}, { description: 'あ' })).toBe(true);
	});

	test('オブジェクトは鍵の順番が違うだけなら変更なし', () => {
		expect(changed({}, { fields: [{ value: 'v', name: 'n' }] as never })).toBe(false);
		expect(changed({}, { fields: [] })).toBe(true);
	});

	test('Person に無くても相手が取り直す列（アバターデコレーション・フォロー一覧の公開範囲）は、変わったら変更あり', () => {
		const decoration = { id: 'd', angle: 0, flipH: false, offsetX: 0, offsetY: 0, scale: 1, opacity: 1 };
		expect(changed({ avatarDecorations: [] })).toBe(false);
		expect(changed({ avatarDecorations: [decoration] })).toBe(true);
		expect(changed({}, { followingVisibility: 'public' })).toBe(false);
		expect(changed({}, { followingVisibility: 'private' })).toBe(true);
		expect(changed({}, { followersVisibility: 'public' })).toBe(false);
		expect(changed({}, { followersVisibility: 'followers' })).toBe(true);
	});

	test('自己紹介のタグが減ったら変更あり', () => {
		expect(changed({ tags: [] })).toBe(true);
	});
});

describe('相手に見える列の一覧と renderPerson のずれ', () => {
	test('renderPerson が読む列が一覧と一致する', async () => {
		const readUserKeys = new Set<string>();
		const readProfileKeys = new Set<string>();
		const spy = <T extends object>(target: T, keys: Set<string>): T => new Proxy(target, {
			get(t, key, receiver) {
				if (typeof key === 'string' && key !== 'then') keys.add(key);
				return Reflect.get(t, key, receiver);
			},
		});

		const filledUser = {
			id: 'u1',
			username: 'alice',
			avatarId: 'a1',
			bannerId: 'b1',
			name: 'Alice',
			emojis: [],
			tags: [],
			isBot: false,
			isCat: false,
			isLocked: false,
			isExplorable: true,
			requireSigninToViewContents: false,
			makeNotesFollowersOnlyBefore: null,
			makeNotesHiddenBefore: null,
			setFederationAvatarShape: null,
			isSquareAvatars: null,
			alsoKnownAs: ['https://remote.example/users/a'],
			movedToUri: 'https://remote.example/users/b',
		};
		const emptyUser = { ...filledUser, avatarId: null, bannerId: null, alsoKnownAs: null, movedToUri: null };
		const filledProfile = {
			fields: [{ name: 'n', value: 'v' }],
			description: 'desc',
			followedMessage: 'hello',
			birthday: '2000-01-01',
			location: 'Tokyo',
		};
		const emptyProfile = { fields: [], description: null, followedMessage: null, birthday: null, location: null };

		// 差し替えた関数は引数を見ず固定の値を返し、user の別の鍵を読まないようにする。
		const build = (profile: object) => {
			const service: any = Object.create(ApRendererService.prototype);
			service.driveFilesRepository = { findOneBy: async () => ({ url: 'https://local.example/f', type: 'image/png', isSensitive: false, comment: null }) };
			service.userProfilesRepository = { findOneByOrFail: async () => profile };
			service.roleService = { getUserPolicies: async () => ({ chatAvailability: 'available' }) };
			service.userEntityService = { genLocalUserUri: () => 'https://local.example/users/u1' };
			service.userKeypairService = { getUserKeypair: async () => ({}) };
			service.mfmService = { toHtml: () => '' };
			service.config = { url: 'https://local.example' };
			Object.defineProperty(service, 'getEmojis', { value: async () => [] }); // @bindThis は getter なので代入できない
			Object.defineProperty(service, 'renderHashtag', { value: () => ({}) });
			Object.defineProperty(service, 'renderImage', { value: () => ({}) });
			Object.defineProperty(service, 'renderIdenticon', { value: () => ({}) });
			Object.defineProperty(service, 'renderKey', { value: () => ({}) });
			return service;
		};

		// 値が空の呼び出しと、値が入った呼び出しの両方で読んだ列を集める（if (user.x) の中だけで読む列も拾う）。
		await build(spy(emptyProfile, readProfileKeys)).renderPerson(spy(emptyUser, readUserKeys));
		await build(spy(filledProfile, readProfileKeys)).renderPerson(spy(filledUser, readUserKeys));
		const FIXED_USER_KEYS = ['id', 'username', 'movedToUri']; // i/update では変わらない
		expect([...readUserKeys].sort()).toEqual([...FEDERATED_USER_KEYS, ...FIXED_USER_KEYS].sort());
		expect([...readProfileKeys].sort()).toEqual([...FEDERATED_PROFILE_KEYS].sort());
	});
});
