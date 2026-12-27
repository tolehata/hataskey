/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { describe, expect, test, vi } from 'vitest';
import { getValidator } from '../../../../../test/prelude/get-api-validator.js';
import ShowEndpoint, { MAX_USER_IDS, MAX_USER_IDS_FOR_VISITOR, paramDef } from './show.js';

const VALID = true;
const INVALID = false;

const ids = (n: number) => Array.from({ length: n }, (_, i) => `id${i}`);

describe('api:users/show', () => {
	describe('validation', () => {
		const v = getValidator(paramDef);

		test('Reject empty', () => expect(v({})).toBe(INVALID));
		test('Reject host only', () => expect(v({ host: 'cherrypick.test' })).toBe(INVALID));
		test('Accept userId only', () => expect(v({ userId: '1' })).toBe(VALID));
		test('Accept userIds up to the limit', () => expect(v({ userIds: ids(MAX_USER_IDS) })).toBe(VALID));
		test('Reject too many userIds', () => expect(v({ userIds: ids(MAX_USER_IDS + 1) })).toBe(INVALID));
		test('Accept username and host', () => expect(v({ username: 'alice', host: 'cherrypick.test' })).toBe(VALID));
	});

	// 旗鯖fork: 件数の上限と並べ替え
	describe('userIds', () => {
		function setup() {
			const findBy = vi.fn(async () => [{ id: 'b' }, { id: 'a' }]);
			const packMany = vi.fn(async (users: { id: string }[]) => users.map(u => ({ id: u.id })));
			const endpoint = new ShowEndpoint({ ugcVisibilityForVisitor: 'all' } as never, { findBy } as never, { packMany } as never,
				{} as never, { isModerator: async () => false } as never, {} as never, {} as never);
			return { endpoint, findBy };
		}

		test('頼まれた順に返し、見つからない人は飛ばす', async () => {
			const { endpoint } = setup();
			expect(await endpoint.exec({ userIds: ['a', 'missing', 'b'] }, null, null, null)).toEqual([{ id: 'a' }, { id: 'b' }]);
		});

		test('ほかの指定と一緒に渡しても、上限を超えたら引かずに断る', async () => {
			const { endpoint, findBy } = setup();
			await expect(endpoint.exec({ userId: 'a', userIds: ids(MAX_USER_IDS + 1) }, null, null, null)).rejects.toMatchObject({ code: 'TOO_MANY_USER_IDS' });
			expect(findBy).not.toHaveBeenCalled();
		});

		test('未ログインでは 100 件まで、ログイン中は 500 件まで引ける', async () => {
			const { endpoint, findBy } = setup();
			await endpoint.exec({ userIds: ids(MAX_USER_IDS_FOR_VISITOR) }, null, null, null);
			expect(findBy).toHaveBeenCalledTimes(1);
			await expect(endpoint.exec({ userIds: ids(MAX_USER_IDS_FOR_VISITOR + 1) }, null, null, null)).rejects.toMatchObject({ code: 'TOO_MANY_USER_IDS' });
			expect(findBy).toHaveBeenCalledTimes(1);
			await endpoint.exec({ userIds: ids(MAX_USER_IDS) }, { id: 'me' } as never, null, null);
			expect(findBy).toHaveBeenCalledTimes(2);
		});
	});
});
