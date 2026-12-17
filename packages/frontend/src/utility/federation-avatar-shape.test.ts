/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { reactive } from 'vue';

const h = vi.hoisted(() => ({ state: { i: null as any }, api: null as any }));

vi.mock('@/i.js', () => ({ get $i() { return h.state.i; } }));
vi.mock('@/accounts.js', () => ({
	updateCurrentAccount: (data: Record<string, unknown>) => {
		if (!h.state.i) return;
		for (const [k, v] of Object.entries(data)) h.state.i[k] = v;
	},
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (...a: unknown[]) => h.api(...a) }));

import { federationAvatarShapeUpdate as f, syncFederationAvatarShape } from './federation-avatar-shape.js';

const on = { setFederationAvatarShape: true, isSquareAvatars: false };
const off = { setFederationAvatarShape: false, isSquareAvatars: false };

describe('federationAvatarShapeUpdate', () => {
	test('反映がオフのまま形だけ変えても送らない', () => {
		expect(f({ allowed: true, enabled: false, square: true, current: off })).toBeNull();
		expect(f({ allowed: true, enabled: false, square: true, current: {} })).toBeNull();
	});

	test('反映がオンで形が違うときは送る', () => {
		expect(f({ allowed: true, enabled: true, square: true, current: off })).toEqual({ setFederationAvatarShape: true, isSquareAvatars: true });
		expect(f({ allowed: true, enabled: true, square: true, current: on })).toEqual({ setFederationAvatarShape: true, isSquareAvatars: true });
	});

	test('反映がオンで今の値と同じなら、起動のたびに送らない', () => {
		expect(f({ allowed: true, enabled: true, square: false, current: on })).toBeNull();
	});

	test('反映をオフに戻したときは 1 回送る。形は今の値のまま', () => {
		expect(f({ allowed: true, enabled: false, square: true, current: on })).toEqual({ setFederationAvatarShape: false, isSquareAvatars: false });
	});

	test('ロールが外れたときは、反映が残っていればオフにして送る', () => {
		expect(f({ allowed: false, enabled: true, square: true, current: on })).toEqual({ setFederationAvatarShape: false, isSquareAvatars: false });
		expect(f({ allowed: false, enabled: true, square: true, current: off })).toBeNull();
	});
});

describe('syncFederationAvatarShape', () => {
	beforeEach(() => {
		h.state.i = reactive({ setFederationAvatarShape: false, isSquareAvatars: false });
		h.api = vi.fn(async () => undefined);
	});

	test('保存後の知らせが届かなくても、オンのあとのオフを送る', async () => {
		await syncFederationAvatarShape({ allowed: true, enabled: true, square: true });
		await syncFederationAvatarShape({ allowed: true, enabled: false, square: true });
		expect(h.api).toHaveBeenCalledTimes(2);
		expect(h.api).toHaveBeenNthCalledWith(1, 'i/update', { setFederationAvatarShape: true, isSquareAvatars: true });
		expect(h.api).toHaveBeenNthCalledWith(2, 'i/update', { setFederationAvatarShape: false, isSquareAvatars: true });
	});

	test('最初の通信が終わる前にオフにしても送る', async () => {
		h.api = vi.fn(() => new Promise(() => {}));
		void syncFederationAvatarShape({ allowed: true, enabled: true, square: false });
		void syncFederationAvatarShape({ allowed: true, enabled: false, square: false });
		expect(h.api).toHaveBeenCalledTimes(2);
		expect(h.api).toHaveBeenNthCalledWith(2, 'i/update', { setFederationAvatarShape: false, isSquareAvatars: false });
	});

	test('失敗したら前の値に戻し、次の操作でもう一度送る', async () => {
		h.api = vi.fn(async () => { throw new Error('fail'); });
		await expect(syncFederationAvatarShape({ allowed: true, enabled: true, square: true })).rejects.toThrow('fail');
		expect(h.state.i.setFederationAvatarShape).toBe(false);
		expect(h.state.i.isSquareAvatars).toBe(false);
		h.api = vi.fn(async () => undefined);
		await syncFederationAvatarShape({ allowed: true, enabled: true, square: true });
		expect(h.api).toHaveBeenCalledTimes(1);
	});

	test('遅れて届いた失敗で、あとから送った値を戻さない', async () => {
		let rejectFirst!: (e: Error) => void;
		h.api = vi.fn()
			.mockImplementationOnce(() => new Promise((_, rej) => { rejectFirst = rej; }))
			.mockImplementation(async () => undefined);
		const first = syncFederationAvatarShape({ allowed: true, enabled: true, square: true });
		await syncFederationAvatarShape({ allowed: true, enabled: true, square: false });
		rejectFirst(new Error('late'));
		await expect(first).rejects.toThrow('late');
		expect(h.state.i.setFederationAvatarShape).toBe(true);
		expect(h.state.i.isSquareAvatars).toBe(false);
	});

	test('送る必要がなければ i/update を呼ばない', async () => {
		await syncFederationAvatarShape({ allowed: true, enabled: false, square: true });
		expect(h.api).not.toHaveBeenCalled();
		h.state.i = null;
		await syncFederationAvatarShape({ allowed: true, enabled: true, square: true });
		expect(h.api).not.toHaveBeenCalled();
	});
});
