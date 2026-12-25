/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AuthenticateService, AuthenticationError } from '@/server/api/AuthenticateService.js';

const MINUTE = 60 * 1000;

describe('アプリのトークンの lastUsedAt を間引く', () => {
	let row: { id: string; userId: string; appId: null; permission: string[]; lastUsedAt: Date | null } | null;
	const findOne = vi.fn();
	const update = vi.fn();
	let service: AuthenticateService;

	beforeEach(() => {
		vi.useFakeTimers({ now: new Date('2026-12-25T00:00:00Z') });
		row = { id: 'token', userId: 'user', appId: null, permission: ['read:account'], lastUsedAt: null };
		findOne.mockReset().mockImplementation(async () => row && { ...row });
		update.mockReset().mockImplementation(async (_id: string, patch: { lastUsedAt: Date }) => { Object.assign(row!, patch); });
		service = new AuthenticateService({} as never, { findOne, update } as never, {} as never,
			{ localUserByIdCache: { fetch: async () => ({ id: 'user' }) }, flashAccessTokensCache: { get: async () => null } } as never);
	});
	afterEach(() => {
		service.dispose();
		vi.useRealTimers();
	});

	const call = () => service.authenticate('app-token-that-is-not-native');

	test('続けて呼んでも UPDATE は 5 分に 1 回で、照合の SELECT は毎回行う', async () => {
		for (let i = 0; i < 5; i++) {
			await call();
			vi.advanceTimersByTime(MINUTE);
		}
		expect(findOne).toHaveBeenCalledTimes(5);
		expect(update).toHaveBeenCalledTimes(1);
		// 最初に書いてから、ちょうど 5 分
		await call();
		expect(update).toHaveBeenCalledTimes(2);
		expect(row!.lastUsedAt).toEqual(new Date('2026-12-25T00:05:00Z'));
	});

	test('時計のずれで未来の日時が入っていたら書き直す', async () => {
		row!.lastUsedAt = new Date('2027-01-01T00:00:00Z');
		await call();
		expect(row!.lastUsedAt).toEqual(new Date('2026-12-25T00:00:00Z'));
	});

	test('間引いている間も、権限の変更と失効は次の要求から効く', async () => {
		await call();
		row!.permission = [];
		expect((await call())[1]?.permission).toEqual([]);
		row = null;
		await expect(call()).rejects.toBeInstanceOf(AuthenticationError);
	});
});
