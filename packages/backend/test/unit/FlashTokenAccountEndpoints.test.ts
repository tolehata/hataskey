/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import CreateAccount from '@/server/api/endpoints/admin/accounts/create.js';
import RevokeToken from '@/server/api/endpoints/i/revoke-token.js';

const me = { id: 'admin1', host: null };
const flashToken = { permissions: ['read:account'] };

describe('Play のトークンで、アカウントとトークンを操作させない', () => {
	function createAccount(rootUserId: string | null) {
		const signup = vi.fn(async () => ({ account: { id: 'new' }, secret: 'secret' }));
		const endpoint = new CreateAccount({} as never, { rootUserId } as never,
			{ findOneByOrFail: async () => me } as never, { pack: async () => ({ id: 'new' }) } as never,
			{ signup } as never, { isAdministrator: async (user: unknown) => user != null } as never);
		return { endpoint, signup };
	}

	const params = { username: 'newuser', password: 'password' };

	test.each([['admin1'], [null]])('管理者の Play からはアカウントを作れない（rootUserId: %s）', async rootUserId => {
		const f = createAccount(rootUserId);
		await expect(f.endpoint.exec(params, me as never, null, flashToken as never)).rejects.toMatchObject({ code: 'ACCESS_DENIED' });
		expect(f.signup).not.toHaveBeenCalled();
	});

	test('管理者のログインと初回セットアップでは、これまでどおり作れる', async () => {
		const admin = createAccount('admin1');
		await expect(admin.endpoint.exec(params, me as never, null, null)).resolves.toMatchObject({ token: 'secret' });
		const setup = createAccount(null);
		await expect(setup.endpoint.exec(params, null, null, null)).resolves.toMatchObject({ token: 'secret' });
	});

	test('Play からは、本人のほかのアプリのトークンを失効できない', async () => {
		const repository = { findOneBy: vi.fn(async () => ({ id: 'token1' })), delete: vi.fn(async () => {}) };
		const events = { publishInternalEvent: vi.fn() };
		const endpoint = new RevokeToken(repository as never, events as never);
		await expect(endpoint.exec({ tokenId: 'token1' }, me as never, null, flashToken as never)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
		expect(repository.delete).not.toHaveBeenCalled();
		await endpoint.exec({ tokenId: 'token1' }, me as never, null, null);
		expect(repository.delete).toHaveBeenCalledWith({ id: 'token1' });
		expect(events.publishInternalEvent).toHaveBeenCalled();
	});
});
