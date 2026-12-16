/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it, vi } from 'vitest';
import { meta as readMeta } from '@/server/api/endpoints/admin/meta.js';
import UpdateMeta, { meta as writeMeta } from '@/server/api/endpoints/admin/update-meta.js';
import GetMascot, { meta as mascotMeta } from '@/server/api/endpoints/hata/mascot/get.js';

const me = { id: 'test-admin' } as never;

describe('マスコットの利用規約', () => {
	it('管理設定の読み書きは管理者に限定し、利用者には本人の設定取得時に返す', () => {
		expect(readMeta).toMatchObject({ requireCredential: true, requireAdmin: true, kind: 'read:admin:meta' });
		expect(writeMeta).toMatchObject({ requireCredential: true, requireAdmin: true, kind: 'write:admin:meta' });
		expect(mascotMeta).toMatchObject({ requireCredential: true, kind: 'read:account' });
	});

	it('規約だけを変更でき、他の設定更新では上書きせず、明示的な解除で既定に戻る', async () => {
		const update = vi.fn();
		const log = vi.fn();
		const resolve = vi.fn(async () => ({ dispose: vi.fn() }));
		const endpoint = new UpdateMeta({ resolve } as never, { update, fetch: vi.fn(async () => ({})) } as never, { log } as never);
		await endpoint.exec({ mascotTerms: ' 行1 \r\n\n行2  ' }, me, null, null);
		expect(update).toHaveBeenLastCalledWith({ mascotTerms: '行1\n行2' });
		expect(log).toHaveBeenCalledWith(me, 'updateServerSettings', expect.anything());
		await endpoint.exec({ pinnedUsers: [] }, me, null, null);
		expect(update.mock.calls.at(-1)?.[0]).not.toHaveProperty('mascotTerms');
		await endpoint.exec({ mascotTerms: null }, me, null, null);
		expect(update).toHaveBeenLastCalledWith({ mascotTerms: null });
		await expect(endpoint.exec({ mascotTerms: 'あ'.repeat(10001) }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(update).toHaveBeenCalledTimes(3);
		expect(resolve).not.toHaveBeenCalled();
		await endpoint.exec({ enableServerMachineStats: false }, me, null, null);
		expect(resolve).toHaveBeenCalledOnce();
	});

	it.each([false, true])('利用可否が %s のときの規約と同意状態を区別する', async allowed => {
		const fetch = vi.fn(async () => ({ mascotTerms: '共通の文章' }));
		const endpoint = new GetMascot(
			{ findOneByOrFail: async () => ({ hataConsentMascot: true, hataMascotData: { characters: [] } }) } as never,
			{ getUserPolicies: async () => ({ canUseMascot: allowed }) } as never,
			{ fetch } as never,
		);
		const data = await endpoint.exec({}, me, null, null);
		expect(data.terms).toBe(allowed ? '共通の文章' : null);
		expect(data.consented).toBe(true);
		expect(fetch).toHaveBeenCalledTimes(allowed ? 1 : 0);
	});
});
