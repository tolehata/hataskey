/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';
import type { SettingDef } from './types.js';

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/store.js', async () => (await import('./test-fixtures.js')).storeModule());

const { asyncStore, isStoreReady, whenReady } = await import('./async-store.js');

describe('asyncStore', () => {
	test('load が終わるまでは initial を見せ、押せない。終われば読んだ値で、押せる', async () => {
		const loading = Promise.withResolvers<string>();
		const s = asyncStore({ load: () => loading.promise, write: vi.fn(async () => {}), initial: 'off' });
		const def: SettingDef = { key: 'push', page: 'notify/push', label: 'push', kind: 'switch', store: s };
		expect(s.get()).toBe('off');
		expect(isStoreReady(s)).toBe(false);
		expect(whenReady(def).enabled!()).toBe(false);
		const done = s.load();
		loading.resolve('on');
		await done;
		expect(s.get()).toBe('on');
		expect(whenReady(def).enabled!()).toBe(true);
		// 同じ項目には、同じ物を返す（描き直すたびに作り直さない）
		expect(whenReady(def)).toBe(whenReady(def));
	});

	test('busy が true の間も押せない。項目の enabled も見る', async () => {
		const busy = ref(false);
		const enabled = ref(true);
		const s = asyncStore({ load: async () => 1, write: async () => {}, initial: 0, busy: () => busy.value });
		await s.load();
		const def = whenReady({ key: 'cc', page: 'link/concrnt', label: 'cc', kind: 'switch', store: s, enabled: () => enabled.value });
		expect(def.enabled!()).toBe(true);
		busy.value = true;
		expect(def.enabled!()).toBe(false);
		busy.value = false;
		enabled.value = false;
		expect(def.enabled!()).toBe(false);
	});

	test('書くと、書いた値を見せる。失敗したら reject する', async () => {
		const write = vi.fn(async (value: number) => { if (value < 0) throw new Error('refused'); });
		const s = asyncStore({ load: async () => 1, write, initial: 0 });
		await s.load();
		await s.set(2);
		expect(s.get()).toBe(2);
		await expect(s.set(-1)).rejects.toThrow('refused');
		expect(write.mock.calls).toEqual([[2], [-1]]);
	});

	test('読み込みを待たない保存先の項目は、そのまま返す', () => {
		const def: SettingDef = { key: 'x', page: 'a/b', label: 'x', kind: 'action', store: null };
		expect(whenReady(def)).toBe(def);
		expect(isStoreReady(null)).toBe(true);
	});
});
