/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { watchEffect } from 'vue';
import { PreferencesManager } from '@/preferences/manager.js';
import type { PreferencesProfile, StorageProvider } from '@/preferences/manager.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn() }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
// Pizzax 本体は @/store.js を読み返す循環があるので、s・r・set・def だけを持つ代役にする
vi.mock('@/store.js', async () => {
	const { ref } = await import('vue');
	const def = {
		tl: {
			where: 'deviceAccount',
			default: {
				src: 'home',
				userList: null,
				filter: { withReplies: false, withRenotes: true, withSensitive: true, onlyFiles: false, onlyCats: false },
			},
		},
	};
	const initial = JSON.parse(JSON.stringify(def.tl.default));
	const s = { tl: initial };
	const r = { tl: ref(initial) };
	return {
		store: {
			def,
			s,
			r,
			set: async (key: 'tl', value: typeof initial) => {
				const raw = JSON.parse(JSON.stringify(value));
				r[key].value = s[key] = raw;
			},
		},
	};
});

function copy<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }

let saved: PreferencesProfile | null = null;
let cloudImpl: (ctx: { key: string }) => Promise<void> = async () => undefined;
const io = {
	load: () => saved && copy(saved),
	save: vi.fn(({ profile }: { profile: PreferencesProfile }) => { saved = copy(profile); }),
	cloudGetBulk: vi.fn(async () => ({})),
	cloudGet: vi.fn(async () => null),
	cloudSet: (ctx: { key: string }) => cloudImpl(ctx),
} as unknown as StorageProvider;

async function boot(cloud: typeof cloudImpl = async () => undefined) {
	saved = null;
	cloudImpl = cloud;
	const manager = new PreferencesManager(io, { id: 'a' });
	await manager.cloudReady;
	holder.prefer = manager;
	return manager;
}

const { pref, prefNot, prefPair, tlFilter } = await import('./stores.js');
const { store } = await import('@/store.js');

describe('prefer の保存先', () => {
	let prefer: PreferencesManager;
	beforeEach(async () => {
		prefer = await boot();
	});

	test('prefNot は反転して見せ、reset で既定値に戻る', async () => {
		const s = prefNot('hideAvatarsInNote');
		expect(s.get()).toBe(true);
		expect(s.initial()).toBe(true);
		await s.set(false);
		expect(prefer.s.hideAvatarsInNote).toBe(true);
		await s.reset();
		expect(prefer.s.hideAvatarsInNote).toBe(false);
	});

	test('get は Vue の依存として追跡される', async () => {
		const seen: boolean[] = [];
		const stop = watchEffect(() => seen.push(pref('imageNewTab').get()), { flush: 'sync' });
		await pref('imageNewTab').set(true);
		stop();
		expect(seen).toEqual([false, true]);
	});

	test('同期がオンで、クラウドへの書き込みが失敗したら reject する', async () => {
		await prefer.enableSync('imageNewTab');
		expect(prefer.isSyncEnabled('imageNewTab')).toBe(true);
		cloudImpl = async () => { throw new Error('offline'); };
		await expect(pref('imageNewTab').set(true)).rejects.toThrow('offline');
	});

	test('ほかのタブが別のプロファイルを取り込んでいて保存されなかったときも reject する', async () => {
		const other = copy(saved!);
		other.id = 'imported-in-another-tab';
		saved = other;
		await expect(pref('imageNewTab').set(true)).rejects.toThrow('imageNewTab');
		expect(prefer.s.imageNewTab).toBe(false);
	});

	test('クラウド書き込みを待つ間に同じ項目をもう一度変えても、先の呼び出しは失敗にならない', async () => {
		await prefer.enableSync('imageNewTab');
		let release!: () => void;
		const gate = new Promise<void>(resolve => { release = resolve; });
		cloudImpl = async () => { await gate; };
		const first = pref('imageNewTab').set(true);
		const second = pref('imageNewTab').set(false);
		release();
		await expect(first).resolves.toBeUndefined();
		await expect(second).resolves.toBeUndefined();
		expect(prefer.s.imageNewTab).toBe(false);
	});

	test('prefPair は 1 つ目の同期が失敗しても 2 つ目を端末に書き、reject する', async () => {
		await prefer.enableSync('hideAvatarsInNote');
		await prefer.enableSync('imageNewTab');
		cloudImpl = async ctx => { if (ctx.key === 'hideAvatarsInNote') throw new Error('offline'); };
		const s = prefPair(
			['hideAvatarsInNote', 'imageNewTab'],
			v => v.hideAvatarsInNote && v.imageNewTab,
			value => ({ hideAvatarsInNote: value, imageNewTab: value }),
		);
		await expect(s.set(true)).rejects.toThrow('offline');
		expect(prefer.s.hideAvatarsInNote).toBe(true);
		expect(prefer.s.imageNewTab).toBe(true);
	});

	test('prefPair は read で見せる値を作り、write が返したキーだけを書く', async () => {
		const s = prefPair(
			['hideAvatarsInNote', 'imageNewTab'],
			v => (v.imageNewTab ? 'tab' : v.hideAvatarsInNote ? 'hide' : 'normal'),
			value => (value === 'tab' ? { imageNewTab: true } : { imageNewTab: false, hideAvatarsInNote: value === 'hide' }),
		);
		expect(s.initial()).toBe('normal');
		expect(s.prefKeys).toEqual(['hideAvatarsInNote', 'imageNewTab']);
		await s.set('hide');
		expect(prefer.s.hideAvatarsInNote).toBe(true);
		expect(s.get()).toBe('hide');
		await s.set('tab');
		expect(prefer.s.imageNewTab).toBe(true);
		expect(prefer.s.hideAvatarsInNote).toBe(true); // write が返さなかったキーは触らない
		expect(s.get()).toBe('tab');
		await s.reset();
		expect(s.get()).toBe('normal');
	});
});

describe('tl の絞り込み', () => {
	test('withReplies と onlyFiles は同時にオンにならず、onlyCats は独立している', async () => {
		await tlFilter('withReplies').set(true);
		await tlFilter('onlyFiles').set(true);
		expect(store.s.tl.filter).toMatchObject({ withReplies: false, onlyFiles: true, onlyCats: false });
		await tlFilter('onlyCats').set(true);
		expect(store.s.tl.filter).toMatchObject({ onlyFiles: true, onlyCats: true });
		await tlFilter('withReplies').set(true);
		expect(store.s.tl.filter).toMatchObject({ withReplies: true, onlyFiles: false, onlyCats: true });
		await tlFilter('withRenotes').set(false);
		expect(store.s.tl.filter).toMatchObject({ withRenotes: false, withReplies: true });
		expect(store.s.tl.src).toBe('home'); // ほかの値を消さない
	});

	test('get・initial・reset', async () => {
		const s = tlFilter('withSensitive');
		expect(s.initial()).toBe(true);
		await s.set(false);
		expect(s.get()).toBe(false);
		await s.reset();
		expect(s.get()).toBe(true);
	});
});
