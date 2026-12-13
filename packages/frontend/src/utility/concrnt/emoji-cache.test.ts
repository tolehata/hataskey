/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { ConcrntEmojiPackage } from './types.js';

const calls = vi.hoisted(() => ({
	consent: true,
	action: vi.fn(),
	snapshots: new Map<string, unknown>(),
	client: { getEmojiPackageUrls: vi.fn(), previewEmojiPackage: vi.fn(), addEmojiPackage: vi.fn(), removeEmojiPackage: vi.fn() },
}));
vi.mock('./consent.js', () => ({ hasConcrntConsent: () => calls.consent }));
vi.mock('./runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ revision: 0 }),
		runConcrntAction: (action: (client: typeof calls.client) => Promise<unknown>) => { calls.action(); return action(calls.client); },
		loadConcrntEmojiPackSnapshot: vi.fn(async (hash: string) => calls.snapshots.get(hash) ?? null),
		saveConcrntEmojiPackSnapshot: vi.fn(async (hash: string, value: unknown) => { calls.snapshots.set(hash, value); }),
		deleteConcrntEmojiPackSnapshot: vi.fn(async (hash: string) => { calls.snapshots.delete(hash); }),
	};
});

import * as runtime from './runtime.js';
import {
	acceptConcrntEmojiPack, addConcrntEmojiPack, fetchConcrntEmojiPack, isConcrntEmojiPackStale, loadConcrntEmojiPacks,
	readConcrntEmojiPackUrls, removeConcrntEmojiPack,
} from './emoji-cache.js';

const pack = (shortcodes: string[], url = 'https://packs.example/cats.json'): ConcrntEmojiPackage => ({
	url, name: 'ねこ', emojis: shortcodes.map(shortcode => ({ shortcode, imageUrl: `https://emoji.example/${shortcode}.png` })),
});

beforeEach(() => {
	calls.consent = true;
	calls.action.mockReset();
	calls.snapshots.clear();
	for (const fn of Object.values(calls.client)) fn.mockReset();
	vi.mocked(runtime.loadConcrntEmojiPackSnapshot).mockClear();
	vi.mocked(runtime.saveConcrntEmojiPackSnapshot).mockClear();
});

describe('絵文字パックの板の窓口', () => {
	test('同意が無い間は、何も読まず・取りに行かず・書かない', async () => {
		calls.consent = false;
		expect(await readConcrntEmojiPackUrls()).toBeNull();
		expect(await fetchConcrntEmojiPack('https://packs.example/cats.json')).toBeNull();
		expect(await addConcrntEmojiPack('https://packs.example/cats.json')).toBeNull();
		expect(await removeConcrntEmojiPack('https://packs.example/cats.json')).toBeNull();
		expect(await isConcrntEmojiPackStale(pack(['a']))).toBe(false);
		await acceptConcrntEmojiPack(pack(['a']));
		expect(calls.action).not.toHaveBeenCalled();
		for (const fn of Object.values(calls.client)) expect(fn).not.toHaveBeenCalled();
		expect(runtime.loadConcrntEmojiPackSnapshot).not.toHaveBeenCalled();
		expect(runtime.saveConcrntEmojiPackSnapshot).not.toHaveBeenCalled();
	});

	test('更新あり：初めて見たパックは写しを取るだけ。数か名前の並びが変われば更新あり、受け入れると消える', async () => {
		expect(await isConcrntEmojiPackStale(pack(['a', 'b']))).toBe(false);
		expect(calls.snapshots.size).toBe(1);
		const [key] = calls.snapshots.keys();
		// 鍵は URL そのものではなく、その hash。
		expect(key).not.toContain('packs.example');
		expect(await isConcrntEmojiPackStale(pack(['a', 'b']))).toBe(false);
		expect(await isConcrntEmojiPackStale(pack(['b', 'a']))).toBe(true);
		expect(await isConcrntEmojiPackStale(pack(['a', 'b', 'c']))).toBe(true);
		await acceptConcrntEmojiPack(pack(['a', 'b', 'c']));
		expect(await isConcrntEmojiPackStale(pack(['a', 'b', 'c']))).toBe(false);
	});

	test('足せたら写しを取り、絵文字の選びのキャッシュを捨てる。外せたら写しも消す', async () => {
		const fetcher = vi.fn(async () => [pack(['a'])]);
		await loadConcrntEmojiPacks(fetcher);
		await loadConcrntEmojiPacks(fetcher);
		expect(fetcher).toHaveBeenCalledTimes(1);
		calls.client.addEmojiPackage.mockResolvedValue({ status: 'complete' });
		await addConcrntEmojiPack('https://packs.example/cats.json', pack(['a', 'b']));
		expect(calls.client.addEmojiPackage).toHaveBeenCalledWith('https://packs.example/cats.json');
		expect(calls.snapshots.size).toBe(1);
		await loadConcrntEmojiPacks(fetcher);
		expect(fetcher).toHaveBeenCalledTimes(2);
		calls.client.removeEmojiPackage.mockResolvedValue({ status: 'complete' });
		await removeConcrntEmojiPack('https://packs.example/cats.json');
		expect(calls.snapshots.size).toBe(0);
		await loadConcrntEmojiPacks(fetcher);
		expect(fetcher).toHaveBeenCalledTimes(3);
	});
});
