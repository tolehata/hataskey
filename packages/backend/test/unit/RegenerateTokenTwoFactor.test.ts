/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { UserAuthService } from '@/core/UserAuthService.js';
import RegenerateToken from '@/server/api/endpoints/i/regenerate-token.js';
import { FakeRedis } from './helpers/fake-redis.js';

const PASSWORD = 'correct-horse-battery';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const BACKUP = 'BACKUPCODE0000000000000000000001';
const OLD_TOKEN = 'nativealice00000';
// 試しのたびに作ると遅いので、軽い設定で 1 回だけ作る
const HASH = await argon2.hash(PASSWORD, { memoryCost: 1024, timeCost: 2, parallelism: 1 });

const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(SECRET), digits: 6, period: 30 });
const validCode = () => totp.generate();
/** 前後の周期も含めて、どの正しいコードとも違う 6 桁 */
const wrongCode = () => {
	const accepted = [-30, 0, 30].map(s => totp.generate({ timestamp: Date.now() + s * 1000 }));
	return ['000000', '111111', '222222', '333333'].find(code => !accepted.includes(code))!;
};

describe('i/regenerate-token', () => {
	let user: { id: string; token: string };
	let profile: { userId: string; password: string; twoFactorEnabled: boolean; twoFactorSecret: string | null; twoFactorBackupSecret: string[] | null };
	let endpoint: RegenerateToken;
	let redis: FakeRedis;
	const events = { publishInternalEvent: vi.fn(), publishMainStream: vi.fn() };

	beforeEach(() => {
		events.publishInternalEvent.mockReset();
		events.publishMainStream.mockReset();
		user = { id: 'alice', token: OLD_TOKEN };
		profile = { userId: 'alice', password: HASH, twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupSecret: null };
		const usersRepository = {
			findOneByOrFail: async () => ({ ...user }),
			update: async (_id: string, values: object) => { Object.assign(user, values); },
		};
		const userProfilesRepository = {
			findOneByOrFail: async () => ({ ...profile }),
			update: async (_where: object, values: object) => { Object.assign(profile, values); },
		};
		redis = new FakeRedis();
		const userAuthService = new UserAuthService(redis as never, usersRepository as never, userProfilesRepository as never);
		endpoint = new RegenerateToken(usersRepository as never, userProfilesRepository as never, userAuthService, events as never);
	});

	const enable2fa = () => Object.assign(profile, { twoFactorEnabled: true, twoFactorSecret: SECRET, twoFactorBackupSecret: [BACKUP] });
	const call = async (params: object) => await endpoint.exec(params as never, { id: 'alice' } as never, null, null);

	const expectRegenerated = () => {
		expect(user.token).not.toBe(OLD_TOKEN);
		expect(events.publishInternalEvent).toHaveBeenCalledWith('userTokenRegenerated', { id: 'alice', oldToken: OLD_TOKEN, newToken: user.token });
		expect(events.publishMainStream).toHaveBeenCalledWith('alice', 'myTokenRegenerated');
		// 内部の知らせで古いトークンのストリームが止まるので、画面への知らせが先
		expect(events.publishMainStream.mock.invocationCallOrder[0]).toBeLessThan(events.publishInternalEvent.mock.invocationCallOrder[0]);
	};
	const expectUnchanged = () => {
		expect(user.token).toBe(OLD_TOKEN);
		expect(events.publishInternalEvent).not.toHaveBeenCalled();
		expect(events.publishMainStream).not.toHaveBeenCalled();
	};

	test.each([{}, { token: null }])('二段階認証なし：パスワードだけで作り直す（%j）', async extra => {
		await call({ password: PASSWORD, ...extra });
		expectRegenerated();
	});

	test.each([{}, { token: null }, { token: '' }])('二段階認証あり：コードがなければ断る（%j）', async extra => {
		enable2fa();
		await expect(call({ password: PASSWORD, ...extra })).rejects.toMatchObject({ code: 'INCORRECT_TOTP', kind: 'client' });
		expectUnchanged();
	});

	test('二段階認証あり：誤ったコードでは断る', async () => {
		enable2fa();
		await expect(call({ password: PASSWORD, token: wrongCode() })).rejects.toMatchObject({ code: 'INCORRECT_TOTP', kind: 'client' });
		expectUnchanged();
	});

	test('二段階認証あり：正しいコードなら作り直す', async () => {
		enable2fa();
		await call({ password: PASSWORD, token: validCode() });
		expectRegenerated();
	});

	test('二段階認証あり：バックアップコードでも作り直せ、そのコードは使い切りになる', async () => {
		enable2fa();
		await call({ password: PASSWORD, token: BACKUP });
		expectRegenerated();
		expect(profile.twoFactorBackupSecret).toEqual([]);
	});

	test('二段階認証あり：照合の途中の Redis の失敗は、コード違いにせず、作り直しもしない', async () => {
		enable2fa();
		vi.spyOn(redis, 'set').mockRejectedValue(new Error('redis is down'));
		await expect(call({ password: PASSWORD, token: validCode() })).rejects.toThrow('redis is down');
		expectUnchanged();
	});

	test.each([false, true])('パスワードが違えば、内部エラーではなく INCORRECT_PASSWORD で断る（二段階認証 %j）', async twoFactor => {
		if (twoFactor) enable2fa();
		await expect(call({ password: 'wrong-horse-battery', token: twoFactor ? validCode() : null })).rejects.toMatchObject({ code: 'INCORRECT_PASSWORD', kind: 'client' });
		expectUnchanged();
	});
});
