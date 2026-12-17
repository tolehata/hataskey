/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { watchEffect } from 'vue';
import { copy, createPreferFixture } from './test-fixtures.js';
import type { PreferencesManager } from '@/preferences/manager.js';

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
vi.mock('@/store.js', async () => (await import('./test-fixtures.js')).storeModule());

const fixture = createPreferFixture();

async function boot() {
	const manager = await fixture.boot();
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
		fixture.cloudSet = async () => { throw new Error('offline'); };
		await expect(pref('imageNewTab').set(true)).rejects.toThrow('offline');
	});

	test('ほかのタブが別のプロファイルを取り込んでいて保存されなかったときも reject する', async () => {
		const other = copy(fixture.saved!);
		other.id = 'imported-in-another-tab';
		fixture.saved = other;
		await expect(pref('imageNewTab').set(true)).rejects.toThrow('imageNewTab');
		expect(prefer.s.imageNewTab).toBe(false);
	});

	test('クラウド書き込みを待つ間に同じ項目をもう一度変えても、先の呼び出しは失敗にならない', async () => {
		await prefer.enableSync('imageNewTab');
		let release!: () => void;
		const gate = new Promise<void>(resolve => { release = resolve; });
		fixture.cloudSet = async () => { await gate; };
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
		fixture.cloudSet = async ctx => { if (ctx.key === 'hideAvatarsInNote') throw new Error('offline'); };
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

	test('snapshot は、prefNot でも保存した値をそのまま戻す', async () => {
		const s = prefNot('hideAvatarsInNote');
		const restore = s.snapshot();
		await s.set(false);
		await restore();
		expect(prefer.s.hideAvatarsInNote).toBe(false);
		expect(s.get()).toBe(true);
	});

	test('prefPair の snapshot は、見えている値が同じでも全部の値を戻し、ほかの値には触らない', async () => {
		const s = prefPair(
			['hideAvatarsInNote', 'imageNewTab'],
			v => (v.imageNewTab ? 'tab' : v.hideAvatarsInNote ? 'hide' : 'normal'),
			value => (value === 'tab' ? { imageNewTab: true } : { imageNewTab: false, hideAvatarsInNote: value === 'hide' }),
		);
		await s.set('hide');
		await s.set('tab');
		const restore = s.snapshot();
		await s.set('normal');
		await pref('loadRawImages').set(true);
		await restore();
		expect(prefer.s).toMatchObject({ hideAvatarsInNote: true, imageNewTab: true, loadRawImages: true });
	});

	test('端末への保存がその場で投げても reject になり、prefPair の残りの値も変わる', async () => {
		const s = prefPair(
			['hideAvatarsInNote', 'imageNewTab'],
			v => v.hideAvatarsInNote && v.imageNewTab,
			value => ({ hideAvatarsInNote: value, imageNewTab: value }),
		);
		const restore = s.snapshot();
		fixture.save = () => { throw new Error('QuotaExceededError'); };
		await expect(pref('loadRawImages').set(true)).rejects.toThrow('QuotaExceededError');
		await expect(s.set(true)).rejects.toThrow('QuotaExceededError');
		expect(s.get()).toBe(true);
		await expect(restore()).rejects.toThrow('QuotaExceededError');
		expect(prefer.s).toMatchObject({ hideAvatarsInNote: false, imageNewTab: false });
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

	describe('snapshot', () => {
		const filter = async (values: Partial<typeof store.s.tl.filter>) =>
			store.set('tl', { ...store.s.tl, filter: { ...store.def.tl.default.filter, ...values } });

		test.each([
			['withReplies', 'onlyFiles'], ['onlyFiles', 'withReplies'],
		] as const)('%s は、排他の相手も戻し、ほかの絞り込みには触らない', async (name, other) => {
			await filter({ [other]: true });
			const s = tlFilter(name);
			const restore = s.snapshot();
			await s.set(true);
			await tlFilter('onlyCats').set(true);
			await store.set('tl', { ...store.s.tl, src: 'local' });
			await restore();
			expect(store.s.tl.filter).toMatchObject({ [name]: false, [other]: true, onlyCats: true });
			expect(store.s.tl.src).toBe('local');
		});

		test('同じ項目を続けて変えたあとでも、相手の値まで戻る', async () => {
			await filter({ onlyFiles: true });
			const s = tlFilter('withReplies');
			const restore = s.snapshot();
			await s.set(true);
			await s.set(false);
			await restore();
			expect(store.s.tl.filter).toMatchObject({ withReplies: false, onlyFiles: true });
		});

		test('相手の項目があとからオンになっていたら、それを消さない', async () => {
			await filter({});
			const on = tlFilter('withReplies').snapshot();
			await tlFilter('withReplies').set(true);
			const off = tlFilter('withReplies').snapshot();
			await tlFilter('withReplies').set(false);
			await tlFilter('onlyFiles').set(true);
			for (const restore of [on, off]) {
				await restore();
				expect(store.s.tl.filter).toMatchObject({ withReplies: false, onlyFiles: true });
			}
		});

		test('タイムラインのメニューで相手もオンにしていたら、相手は残して自分だけを戻す', async () => {
			await filter({});
			const s = tlFilter('withReplies');
			const restore = s.snapshot();
			await s.set(true);
			// メニューは押した 1 つだけを書き、相手をオフにしない
			await store.set('tl', { ...store.s.tl, filter: { ...store.s.tl.filter, onlyFiles: true } });
			const undone = s.snapshot();
			await restore();
			expect(store.s.tl.filter).toMatchObject({ withReplies: false, onlyFiles: true });
			// 戻すことの失敗と、その再試行
			await undone();
			expect(store.s.tl.filter).toMatchObject({ withReplies: true, onlyFiles: true });
			await restore();
			expect(store.s.tl.filter).toMatchObject({ withReplies: false, onlyFiles: true });
		});
	});
});
