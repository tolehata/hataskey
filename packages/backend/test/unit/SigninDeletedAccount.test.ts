/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as argon2 from 'argon2';
import { describe, expect, test, vi } from 'vitest';
import { SigninApiService } from '@/server/api/SigninApiService.js';
import { SigninWithPasskeyApiService } from '@/server/api/SigninWithPasskeyApiService.js';

const HASH = await argon2.hash('password', { memoryCost: 1024, timeCost: 2, parallelism: 1 });

function fixture(isDeleted: boolean) {
	const users = { findOneBy: async () => ({ id: 'alice', isSuspended: false, isDeleted }) };
	const profiles = { findOneByOrFail: async () => ({ userId: 'alice', password: HASH, twoFactorEnabled: false, usePasswordLessLogin: true }) };
	const signin = vi.fn(() => ({ finished: true }));
	const limiter = { limit: async () => null };
	const reply = { code: vi.fn(), header: vi.fn() };
	const config = { url: 'https://hata.example' };
	return {
		signin, reply,
		password: new SigninApiService(config as never, {} as never, users as never, profiles as never, { countBy: async () => 0 } as never, {} as never,
			{} as never, limiter as never, { signin } as never, {} as never, {} as never, {} as never),
		passkey: new SigninWithPasskeyApiService(config as never, users as never, profiles as never, {} as never, {} as never, limiter as never,
			{ signin } as never, { verifySignInWithPasskeyAuthentication: async () => 'alice' } as never, { getLogger: () => ({ debug: () => {}, info: () => {}, warn: () => {} }) } as never),
	};
}

describe('削除の途中のアカウントのサインイン', () => {
	test.each([false, true])('パスワード（削除の途中 %j）', async isDeleted => {
		const f = fixture(isDeleted);
		const result = await f.password.signin({ ip: '127.0.0.1', body: { username: 'alice', password: 'password' } } as never, f.reply as never);
		expect(f.signin).toHaveBeenCalledTimes(isDeleted ? 0 : 1);
		// いない利用者と同じ応答
		if (isDeleted) {
			expect(result).toEqual({ error: { id: '6cc579cc-885d-43d8-95c2-b8c7fc963280' } });
			expect(f.reply.code).toHaveBeenCalledWith(404);
		}
	});

	test.each([false, true])('パスキー（削除の途中 %j）', async isDeleted => {
		const f = fixture(isDeleted);
		const body = { context: '882042b6-bb28-4d79-8d63-f869488ef4ef', credential: { id: 'key' } };
		const result = await f.passkey.signin({ ip: '127.0.0.1', body } as never, f.reply as never);
		expect(f.signin).toHaveBeenCalledTimes(isDeleted ? 0 : 1);
		if (isDeleted) {
			expect(result).toEqual({ error: { id: '652f899f-66d4-490e-993e-6606c8ec04c3' } });
			expect(f.reply.code).toHaveBeenCalledWith(403);
		}
	});
});
