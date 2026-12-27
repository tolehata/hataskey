/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { meta as changePassword } from '@/server/api/endpoints/i/change-password.js';
import { meta as deleteAccount } from '@/server/api/endpoints/i/delete-account.js';
import { meta as regenerateToken } from '@/server/api/endpoints/i/regenerate-token.js';
import { meta as truncateAccount } from '@/server/api/endpoints/i/truncate-account.js';
import { meta as keyDone } from '@/server/api/endpoints/i/2fa/key-done.js';
import { meta as register } from '@/server/api/endpoints/i/2fa/register.js';
import { meta as registerKey } from '@/server/api/endpoints/i/2fa/register-key.js';
import { meta as removeKey } from '@/server/api/endpoints/i/2fa/remove-key.js';
import { meta as unregister } from '@/server/api/endpoints/i/2fa/unregister.js';
import { ApiCallService } from '@/server/api/ApiCallService.js';
import type { IEndpointMeta } from '@/server/api/endpoints.js';

const HOUR = 1000 * 60 * 60;

test('パスワードと確認コードを照合する API は、1 つの枠で回数を数える', () => {
	const metas: IEndpointMeta[] = [deleteAccount, truncateAccount, keyDone, register, registerKey, removeKey, unregister];
	for (const meta of metas) expect(meta.limit).toEqual({ key: 'i/identity-check', duration: HOUR, max: 60 });
});

test('パスワードの変更とトークンの再発行は、ほかの本人確認と別の枠で、接続元ごとに数える', () => {
	for (const meta of [changePassword, regenerateToken] as IEndpointMeta[]) {
		expect(meta.limit).toEqual({ key: 'i/account-recovery', duration: HOUR, max: 10, perIp: true });
	}
});

test('接続元ごとの制限は、盗んだトークンで別の所から使い切られても、本人の枠を減らさない', async () => {
	const counts = new Map<string, number>();
	const limit = vi.fn(async (limitation: { key: string; max: number }, actor: string) => {
		const id = `${actor}:${limitation.key}`;
		counts.set(id, (counts.get(id) ?? 0) + 1);
		return counts.get(id)! > limitation.max ? { code: 'RATE_LIMIT_EXCEEDED', info: {} } : null;
	});
	const service = Object.assign(Object.create(ApiCallService.prototype), {
		meta: {}, rateLimiterService: { limit }, roleService: { getUserPolicies: async () => ({ rateLimitFactor: 1 }) },
	});
	const call = (meta: IEndpointMeta, ip: string) => service.checkAccess({ name: 'x', meta }, { id: 'alice', isDeleted: false }, null, null, { ip });
	const outcome = (meta: IEndpointMeta, ip: string) => call(meta, ip).then(() => 'ok', (err: { code?: string }) => err.code ?? String(err));

	for (let i = 0; i < 10; i++) expect(await outcome(changePassword, '203.0.113.1')).toBe('ok');
	expect(await outcome(changePassword, '203.0.113.1')).toBe('RATE_LIMIT_EXCEEDED');
	expect(await outcome(regenerateToken, '203.0.113.1')).toBe('RATE_LIMIT_EXCEEDED');
	expect(await outcome(changePassword, '198.51.100.7')).toBe('ok');
	expect(await outcome(regenerateToken, '198.51.100.7')).toBe('ok');

	// ほかの本人確認は、これまでどおり接続元を変えても 1 つの枠
	for (let i = 0; i < 60; i++) expect(await outcome(deleteAccount, `203.0.113.${i}`)).toBe('ok');
	expect(await outcome(deleteAccount, '198.51.100.7')).toBe('RATE_LIMIT_EXCEEDED');
});
