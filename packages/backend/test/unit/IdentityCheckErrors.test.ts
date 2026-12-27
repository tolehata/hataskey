/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { UserAuthService } from '@/core/UserAuthService.js';
import { WebAuthnService } from '@/core/WebAuthnService.js';
import { ApiError } from '@/server/api/error.js';
import ChangePassword from '@/server/api/endpoints/i/change-password.js';
import DeleteAccount from '@/server/api/endpoints/i/delete-account.js';
import Done from '@/server/api/endpoints/i/2fa/done.js';
import KeyDone from '@/server/api/endpoints/i/2fa/key-done.js';
import Register from '@/server/api/endpoints/i/2fa/register.js';
import RegisterKey from '@/server/api/endpoints/i/2fa/register-key.js';
import RemoveKey from '@/server/api/endpoints/i/2fa/remove-key.js';
import Unregister from '@/server/api/endpoints/i/2fa/unregister.js';
import { FakeRedis } from './helpers/fake-redis.js';

const PASSWORD = 'correct-horse-battery';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const HASH = await argon2.hash(PASSWORD, { memoryCost: 1024, timeCost: 2, parallelism: 1 });
const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(SECRET), digits: 6, period: 30 });
const validCode = () => totp.generate();
/** 前後の周期も含めて、どの正しいコードとも違う 6 桁 */
const wrongCode = () => {
	const accepted = Array.from({ length: 13 }, (_, i) => totp.generate({ timestamp: Date.now() + (i - 6) * 30 * 1000 }));
	return Array.from({ length: 14 }, (_, i) => String(i).padStart(6, '0')).find(code => !accepted.includes(code))!;
};

let profile: Record<string, unknown>;
let redis: FakeRedis;
const updates = vi.fn();
const deleteAccount = vi.fn();
const keys = { insert: vi.fn(), delete: vi.fn(), count: async () => 0 };
const me = { id: 'alice', username: 'alice' } as never;

const names = ['change-password', 'delete-account', '2fa/key-done', '2fa/register', '2fa/register-key', '2fa/remove-key', '2fa/unregister'] as const;

function call(name: typeof names[number], password: string, token: string | null) {
	const profiles = { findOneByOrFail: async () => ({ ...profile }), findOne: async () => ({ ...profile }), update: updates } as never;
	const auth = new UserAuthService(redis as never, {} as never, profiles);
	// verifyRegistration は get と del を使う
	const webAuthn = new WebAuthnService({ url: 'https://hata.example', hostname: 'hata.example' } as never, {} as never, redis as never, keys as never);
	const entity = { pack: async () => ({}) } as never;
	const events = { publishMainStream: () => {} } as never;
	const run = (endpoint: { exec: (...args: never[]) => Promise<unknown> }, extra: object = {}) =>
		endpoint.exec({ password, token, ...extra } as never, me, null as never, null as never);
	switch (name) {
		case 'change-password': return new ChangePassword(profiles, auth).exec({ currentPassword: password, newPassword: 'next', token }, me, null, null);
		case 'delete-account': return run(new DeleteAccount({ findOneByOrFail: async () => ({ isDeleted: false }) } as never, profiles, auth, { deleteAccount } as never));
		case '2fa/key-done': return run(new KeyDone(profiles, keys as never, webAuthn, auth, entity, events), { name: 'key', credential: {} });
		case '2fa/register': return run(new Register({ host: 'hata.example' } as never, profiles, auth));
		case '2fa/register-key': return run(new RegisterKey(profiles, webAuthn, auth));
		case '2fa/remove-key': return run(new RemoveKey(keys as never, profiles, entity, auth, events), { credentialId: 'key' });
		case '2fa/unregister': return run(new Unregister(profiles, entity, auth, events));
	}
}

const clientError = (code: string) => expect.objectContaining({ constructor: ApiError, code, kind: 'client' });

beforeEach(() => {
	vi.restoreAllMocks();
	for (const f of [updates, deleteAccount, keys.insert, keys.delete]) f.mockReset();
	profile = { userId: 'alice', password: HASH, twoFactorEnabled: true, twoFactorSecret: SECRET, twoFactorTempSecret: null, twoFactorBackupSecret: null };
	redis = new FakeRedis();
});

describe.each(names)('i/%s の本人確認の誤り', name => {
	const expectUntouched = () => {
		for (const f of [updates, deleteAccount, keys.insert, keys.delete]) expect(f).not.toHaveBeenCalled();
	};

	test('パスワード違いは、内部エラーではなく INCORRECT_PASSWORD', async () => {
		await expect(call(name, 'wrong', validCode())).rejects.toEqual(clientError('INCORRECT_PASSWORD'));
		expectUntouched();
	});

	test('確認コードが無い・違う・使用済みなら、内部エラーではなく INCORRECT_TOTP', async () => {
		await expect(call(name, PASSWORD, null)).rejects.toEqual(clientError('INCORRECT_TOTP'));
		await expect(call(name, PASSWORD, wrongCode())).rejects.toEqual(clientError('INCORRECT_TOTP'));
		const code = validCode();
		await call(name, 'wrong', code).catch(() => {});
		await expect(call(name, PASSWORD, code)).rejects.toEqual(clientError('INCORRECT_TOTP'));
		expectUntouched();
	});

	test('照合の途中の Redis の失敗は、コード違いにせず、内部のエラーのまま', async () => {
		vi.spyOn(redis, 'set').mockRejectedValue(new Error('redis is down'));
		await expect(call(name, PASSWORD, validCode())).rejects.toThrow('redis is down');
		expectUntouched();
	});
});

describe('i/2fa/key-done の登録の誤り', () => {
	test('チャレンジの期限切れと、検証できない登録は、内部エラーにしない', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		Object.assign(redis, { get: async () => null });
		await expect(call('2fa/key-done', PASSWORD, validCode())).rejects.toEqual(clientError('SECURITY_KEY_REGISTRATION_FAILED'));
		redis = new FakeRedis();
		Object.assign(redis, { get: async () => 'challenge', del: async () => 1 });
		await expect(call('2fa/key-done', PASSWORD, validCode())).rejects.toEqual(clientError('SECURITY_KEY_REGISTRATION_FAILED'));
		expect(keys.insert).not.toHaveBeenCalled();
	});

	test('Redis の失敗は、内部のエラーのまま', async () => {
		Object.assign(redis, { get: async () => { throw new Error('redis is down'); } });
		await expect(call('2fa/key-done', PASSWORD, validCode())).rejects.toThrow('redis is down');
	});
});

describe('i/2fa/done の誤り', () => {
	const done = (token: string, affected = 1) => new Done({ findOneByOrFail: async () => ({ ...profile }), update: updates.mockResolvedValue({ affected }) } as never, {} as never, {} as never)
		.exec({ token }, me, null, null);

	test('始めていない・もう終わっているなら TWO_FACTOR_SETUP_NOT_IN_PROGRESS', async () => {
		await expect(done(validCode())).rejects.toEqual(clientError('TWO_FACTOR_SETUP_NOT_IN_PROGRESS'));
		expect(updates).not.toHaveBeenCalled();
		// 照合のあいだに、ほかの要求が先に終えた
		profile.twoFactorTempSecret = SECRET;
		await expect(done(validCode(), 0)).rejects.toEqual(clientError('TWO_FACTOR_SETUP_NOT_IN_PROGRESS'));
	});

	test('コード違いは INCORRECT_TOTP', async () => {
		profile.twoFactorTempSecret = SECRET;
		await expect(done(wrongCode())).rejects.toEqual(clientError('INCORRECT_TOTP'));
		expect(updates).not.toHaveBeenCalled();
	});
});
