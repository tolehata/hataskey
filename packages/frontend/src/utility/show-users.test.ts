/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, expect, test, vi } from 'vitest';
import { showUsers } from './show-users.js';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));

beforeEach(() => {
	api.mockReset();
	api.mockImplementation(async (_endpoint: string, { userIds }: { userIds: string[] }) => userIds.map(id => ({ id })));
});

test('100 件ずつに分け、渡した順のまま 1 つにまとめる', async () => {
	const ids = Array.from({ length: 250 }, (_, i) => `u${i}`);
	expect((await showUsers(ids)).map(user => user.id)).toEqual(ids);
	expect(api.mock.calls.map(([endpoint, params]) => [endpoint, params.userIds.length])).toEqual([['users/show', 100], ['users/show', 100], ['users/show', 50]]);
});

test('100 件までは 1 回で済ませ、重複は除き、空なら要求しない', async () => {
	await showUsers(Array.from({ length: 100 }, (_, i) => `u${i}`));
	expect(api).toHaveBeenCalledOnce();
	api.mockClear();
	await showUsers(['a', 'b', 'a']);
	expect(api).toHaveBeenCalledExactlyOnceWith('users/show', { userIds: ['a', 'b'] });
	api.mockClear();
	expect(await showUsers([])).toEqual([]);
	expect(api).not.toHaveBeenCalled();
});

test('途中で失敗したら、取得できた分だけを返さない', async () => {
	api.mockResolvedValueOnce([{ id: 'u0' }]).mockRejectedValueOnce(new Error('failed'));
	await expect(showUsers(Array.from({ length: 101 }, (_, i) => `u${i}`))).rejects.toThrow('failed');
});
