/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import UnsetMfa from '@/server/api/endpoints/admin/unset-mfa.js';
import Done from '@/server/api/endpoints/i/2fa/done.js';
import Unregister from '@/server/api/endpoints/i/2fa/unregister.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import { ClearUsedTwoFactorTempSecret1798300100000 } from '../../migration/1798300100000-clear-used-two-factor-temp-secret.js';

const TEMP = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const HASH = await argon2.hash('password', { memoryCost: 1024, timeCost: 2, parallelism: 1 });
const code = () => new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(TEMP), digits: 6, period: 30 }).generate();

let profile: Record<string, unknown>;
const profiles = {
	findOneByOrFail: vi.fn(async () => ({ ...profile })),
	update: vi.fn(),
};
const entity = { pack: async () => ({}) };
const events = { publishMainStream: vi.fn() };
const me = { id: 'alice' } as never;

beforeEach(() => {
	profile = { userId: 'alice', password: HASH, twoFactorEnabled: false, twoFactorSecret: null, twoFactorTempSecret: TEMP, twoFactorBackupSecret: null };
	profiles.findOneByOrFail.mockReset().mockImplementation(async () => ({ ...profile }));
	// 条件が合ったときだけ書く
	profiles.update.mockReset().mockImplementation(async (where: string | Record<string, unknown>, values: object) => {
		const matched = typeof where === 'string' ? where === 'alice' : Object.entries(where).every(([key, value]) => profile[key] === value);
		if (matched) Object.assign(profile, values);
		return { affected: matched ? 1 : 0 };
	});
	events.publishMainStream.mockReset();
});

describe('2 要素認証の一時の秘密は、使い切り', () => {
	const done = () => new Done(profiles as never, entity as never, events as never).exec({ token: code() }, me, null, null);

	test('登録が終わると消え、同じ秘密では 2 度目の登録ができない', async () => {
		const result = await done() as { backupCodes: string[] };
		expect(result.backupCodes).toHaveLength(5);
		expect(profile).toMatchObject({ twoFactorEnabled: true, twoFactorSecret: TEMP, twoFactorTempSecret: null, twoFactorBackupSecret: result.backupCodes });
		await expect(done()).rejects.toBeDefined();
		expect(profile.twoFactorBackupSecret).toEqual(result.backupCodes);
	});

	test('同時に 2 件来ても、通るのは 1 件だけ', async () => {
		const results = await Promise.allSettled([done(), done()]);
		expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
		expect(events.publishMainStream).toHaveBeenCalledOnce();
	});

	test('解除すると消え、前の秘密では有効に戻せない', async () => {
		await new Unregister(profiles as never, entity as never, {} as never, events as never).exec({ password: 'password' }, me, null, null);
		expect(profile.twoFactorTempSecret).toBeNull();
		await expect(done()).rejects.toBeDefined();
		expect(profile.twoFactorEnabled).toBe(false);
	});

	test('管理者が解除しても消える', async () => {
		const manager = { delete: vi.fn(), update: vi.fn() };
		await new UnsetMfa({ transaction: async (f: (m: typeof manager) => Promise<void>) => await f(manager) } as never, { findOneBy: async () => ({ id: 'alice' }) } as never,
			{ isAdministrator: async () => false } as never, { log: () => {} } as never).exec({ userId: '9abcdefghi' }, { id: 'moderator' } as never, null, null);
		expect(manager.update).toHaveBeenCalledWith(MiUserProfile, { userId: 'alice' }, expect.objectContaining({ twoFactorTempSecret: null, twoFactorEnabled: false }));
	});

	test('マイグレーションは、無効の人の分と、登録を終えた分だけを消す', async () => {
		const query = vi.fn();
		await new ClearUsedTwoFactorTempSecret1798300100000().up({ query });
		expect(query).toHaveBeenCalledOnce();
		const sql = String(query.mock.calls[0][0]).replace(/\s+/g, ' ');
		expect(sql).toContain('SET "twoFactorTempSecret" = NULL WHERE "twoFactorTempSecret" IS NOT NULL AND ("twoFactorEnabled" = FALSE OR "twoFactorTempSecret" = "twoFactorSecret")');
	});
});
