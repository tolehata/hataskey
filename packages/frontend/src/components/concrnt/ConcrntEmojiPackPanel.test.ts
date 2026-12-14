/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { ConcrntEmojiPackage } from '@/utility/concrnt/types.js';

const TWEMOJI = 'https://gist.githubusercontent.com/totegamma/6e1a047f54960f6bb7b946064664d793/raw/twemoji.json';
const CATS = 'https://packs.example/cats.json';

const calls = vi.hoisted(() => ({
	consent: true,
	snapshots: new Map<string, unknown>(),
	packs: new Map<string, ConcrntEmojiPackage>(),
	copied: [] as Array<string | null>,
	client: { getEmojiPackageUrls: vi.fn(), previewEmojiPackage: vi.fn(), addEmojiPackage: vi.fn(), removeEmojiPackage: vi.fn() },
}));
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => calls.consent }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ revision: 0, status: 'connected' }),
		runConcrntAction: (action: (client: typeof calls.client) => Promise<unknown>) => action(calls.client),
		loadConcrntEmojiPackSnapshot: async (hash: string) => calls.snapshots.get(hash) ?? null,
		saveConcrntEmojiPackSnapshot: async (hash: string, value: unknown) => { calls.snapshots.set(hash, value); },
		deleteConcrntEmojiPackSnapshot: async (hash: string) => { calls.snapshots.delete(hash); },
	};
});
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}` }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: (value: string | null) => { calls.copied.push(value); } }));

import ConcrntEmojiPackPanel from './ConcrntEmojiPackPanel.vue';

const emojis = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({ shortcode: `${prefix}${i}`, imageUrl: `https://emoji.example/${prefix}${i}.png` }));
const packOf = (url: string, name: string, n: number, extra: Partial<ConcrntEmojiPackage> = {}): ConcrntEmojiPackage => ({ url, name, emojis: emojis(name, n), ...extra });

const cleanups: Array<() => void> = [];
beforeEach(() => {
	calls.consent = true;
	calls.snapshots.clear();
	calls.copied.length = 0;
	calls.packs = new Map([
		[TWEMOJI, packOf(TWEMOJI, 'Twemoji', 3000, { iconUrl: 'https://emoji.example/twemoji.png' })],
		[CATS, packOf(CATS, 'cats', 42, { iconUrl: 'http://insecure.example/icon.png' })],
	]);
	calls.client.getEmojiPackageUrls.mockReset().mockResolvedValue([TWEMOJI, CATS]);
	calls.client.previewEmojiPackage.mockReset().mockImplementation(async (url: string) => {
		const found = calls.packs.get(url);
		if (!found) throw new Error('unreadable');
		return structuredClone(found);
	});
	calls.client.addEmojiPackage.mockReset().mockResolvedValue({ status: 'complete' });
	calls.client.removeEmojiPackage.mockReset().mockResolvedValue({ status: 'complete' });
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

async function flush() { for (let i = 0; i < 4; i++) { await new Promise(resolve => window.setTimeout(resolve, 0)); await nextTick(); } }

async function mountPanel() {
	const closed = vi.fn();
	const outside = window.document.createElement('button');
	const opener = window.document.createElement('span');
	opener.setAttribute('data-concrnt-panel-opener', '');
	const target = window.document.createElement('div');
	window.document.body.append(outside, opener, target);
	const app = createApp({ render: () => h(ConcrntEmojiPackPanel, { onClosed: closed }) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); outside.remove(); opener.remove(); });
	await flush();
	const rows = () => [...target.querySelectorAll<HTMLElement>('[data-concrnt-pack]')];
	const row = (url: string) => rows().find(item => item.dataset.url === url)!;
	const input = () => target.querySelector<HTMLInputElement>('[data-concrnt-pack-url]')!;
	const type = async (value: string) => { input().value = value; input().dispatchEvent(new Event('input')); await nextTick(); };
	return { target, closed, outside, opener, rows, row, input, type };
}

describe('絵文字パックの板', () => {
	test('上に「すべて更新」。パックごとにアイコン・名前・数・サーバー・見本 6 つ・絵だけのカプセル（更新・写す・外す）', async () => {
		const { target, rows, row } = await mountPanel();
		expect(target.querySelector('[data-concrnt-refresh-all]')).toBeTruthy();
		expect(rows().map(item => item.dataset.url)).toEqual([TWEMOJI, CATS]);
		const twemoji = row(TWEMOJI);
		expect(twemoji.querySelector('[data-concrnt-pack-name]')?.textContent).toContain('Twemoji');
		const meta = twemoji.querySelector('[data-concrnt-pack-meta]')?.textContent ?? '';
		expect(meta).toMatch(/3,000/);
		expect(meta).toContain('gist.githubusercontent.com');
		const peek = [...twemoji.querySelectorAll<HTMLImageElement>('[data-concrnt-pack-peek] img')];
		expect(peek).toHaveLength(6);
		// 絵はメディアプロキシを通す。
		expect(peek[0].getAttribute('src')).toBe(`https://proxy.example/emoji?url=${encodeURIComponent('https://emoji.example/Twemoji0.png')}`);
		expect(twemoji.querySelector<HTMLImageElement>('[data-concrnt-pack-icon] img')?.getAttribute('src')).toContain(encodeURIComponent('https://emoji.example/twemoji.png'));
		for (const name of ['refresh', 'copy', 'remove']) {
			const button = twemoji.querySelector<HTMLButtonElement>(`[data-concrnt-pack-${name}]`)!;
			expect(button.getAttribute('aria-label')).toBeTruthy();
			expect(button.querySelector('i.ti')).toBeTruthy();
			expect(button.textContent?.trim()).toBe('');
		}
	});

	test('Twemoji の「外す」は無効で「はじめから」の札。ほかは外せる', async () => {
		const { row } = await mountPanel();
		expect(row(TWEMOJI).querySelector<HTMLButtonElement>('[data-concrnt-pack-remove]')!.disabled).toBe(true);
		expect(row(TWEMOJI).querySelector('[data-concrnt-pack-builtin]')).toBeTruthy();
		expect(row(CATS).querySelector('[data-concrnt-pack-builtin]')).toBeNull();
		row(CATS).querySelector<HTMLButtonElement>('[data-concrnt-pack-remove]')!.click();
		await flush();
		expect(calls.client.removeEmojiPackage).toHaveBeenCalledExactlyOnceWith(CATS);
		expect(calls.client.removeEmojiPackage).not.toHaveBeenCalledWith(TWEMOJI);
	});

	test('安全でないアイコンの URL は描かない（見本の絵に替える）', async () => {
		const { row } = await mountPanel();
		const src = row(CATS).querySelector<HTMLImageElement>('[data-concrnt-pack-icon] img')?.getAttribute('src') ?? '';
		expect(src).not.toContain('insecure.example');
	});

	test('公式アプリで Twemoji を外してあれば、Twemoji を出さない', async () => {
		calls.client.getEmojiPackageUrls.mockResolvedValue([CATS]);
		const { rows } = await mountPanel();
		expect(rows().map(item => item.dataset.url)).toEqual([CATS]);
		expect(calls.client.previewEmojiPackage).not.toHaveBeenCalledWith(TWEMOJI);
	});

	test('前に読んだときから中身が変わったパックに「更新あり」。更新を押すと消える', async () => {
		let view = await mountPanel();
		expect(view.row(CATS).querySelector('[data-concrnt-pack-stale]')).toBeNull();
		cleanups.splice(0).forEach(cleanup => cleanup());
		calls.packs.set(CATS, packOf(CATS, 'cats', 43));
		view = await mountPanel();
		expect(view.row(CATS).querySelector('[data-concrnt-pack-stale]')).toBeTruthy();
		expect(view.row(TWEMOJI).querySelector('[data-concrnt-pack-stale]')).toBeNull();
		view.row(CATS).querySelector<HTMLButtonElement>('[data-concrnt-pack-refresh]')!.click();
		await flush();
		expect(view.row(CATS).querySelector('[data-concrnt-pack-stale]')).toBeNull();
	});

	test('すべて更新は、どのパックも読み直す', async () => {
		const { target } = await mountPanel();
		calls.client.previewEmojiPackage.mockClear();
		target.querySelector<HTMLButtonElement>('[data-concrnt-refresh-all]')!.click();
		await flush();
		expect(calls.client.previewEmojiPackage.mock.calls.map(call => call[0]).sort()).toEqual([CATS, TWEMOJI].sort());
	});

	test('写すは URL を写す', async () => {
		const { row } = await mountPanel();
		row(CATS).querySelector<HTMLButtonElement>('[data-concrnt-pack-copy]')!.click();
		expect(calls.copied).toEqual([CATS]);
	});

	test('URL を入れて見るを押すと、先に名前・数を見せ、「足す」で登録する', async () => {
		const NEW = 'https://stamps.example/emoji.json';
		calls.packs.set(NEW, packOf(NEW, 'minato', 36));
		const { target, type } = await mountPanel();
		calls.client.previewEmojiPackage.mockClear();
		await type(NEW);
		// 入れただけでは取りに行かない。
		await flush();
		expect(calls.client.previewEmojiPackage).not.toHaveBeenCalled();
		target.querySelector<HTMLButtonElement>('[data-concrnt-pack-preview]')!.click();
		await flush();
		expect(calls.client.previewEmojiPackage).toHaveBeenCalledExactlyOnceWith(NEW);
		const candidate = target.querySelector<HTMLElement>('[data-concrnt-pack-candidate]')!;
		expect(candidate.textContent).toContain('minato');
		expect(candidate.textContent).toContain('36');
		expect(candidate.textContent).toContain('stamps.example');
		candidate.querySelector<HTMLButtonElement>('[data-concrnt-pack-add]')!.click();
		await flush();
		expect(calls.client.addEmojiPackage).toHaveBeenCalledExactlyOnceWith(NEW);
	});

	test('https でない URL は取りに行かず、短く知らせる', async () => {
		const { target, type } = await mountPanel();
		calls.client.previewEmojiPackage.mockClear();
		await type('http://stamps.example/emoji.json');
		target.querySelector<HTMLButtonElement>('[data-concrnt-pack-preview]')!.click();
		await flush();
		expect(calls.client.previewEmojiPackage).not.toHaveBeenCalled();
		expect(target.querySelector('[data-concrnt-pack-message]')?.textContent?.trim()).toBeTruthy();
		expect(target.querySelector('[data-concrnt-pack-candidate]')).toBeNull();
	});

	test('すでにある URL は「もう足してあります」で、足さない', async () => {
		const { target, type } = await mountPanel();
		await type(CATS);
		target.querySelector<HTMLButtonElement>('[data-concrnt-pack-preview]')!.click();
		await flush();
		expect(target.querySelector('[data-concrnt-pack-message]')?.textContent?.trim()).toBeTruthy();
		expect(target.querySelector('[data-concrnt-pack-add]')).toBeNull();
		expect(calls.client.addEmojiPackage).not.toHaveBeenCalled();
	});

	test('同意が無い間は、何も読まず取りに行かない', async () => {
		calls.consent = false;
		const { target, type } = await mountPanel();
		await type('https://stamps.example/emoji.json');
		target.querySelector<HTMLButtonElement>('[data-concrnt-pack-preview]')!.click();
		await flush();
		for (const fn of Object.values(calls.client)) expect(fn).not.toHaveBeenCalled();
	});

	test('デッキの列のなかでは、同じ列の開くボタンだけを無視する（ほかの列の開くボタンを押したら閉じる）', async () => {
		const closed = vi.fn();
		const column = window.document.createElement('div');
		column.setAttribute('data-concrnt-deck-column', '');
		const own = window.document.createElement('span');
		own.setAttribute('data-concrnt-panel-opener', '');
		const target = window.document.createElement('div');
		column.append(own, target);
		const other = window.document.createElement('span');
		other.setAttribute('data-concrnt-panel-opener', '');
		window.document.body.append(column, other);
		const app = createApp({ render: () => h(ConcrntEmojiPackPanel, { onClosed: closed }) });
		app.mount(target);
		cleanups.push(() => { app.unmount(); column.remove(); other.remove(); });
		await flush();
		own.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(closed).not.toHaveBeenCalled();
		other.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(closed).toHaveBeenCalledTimes(1);
	});

	test('Esc と外を押すと閉じる知らせ。板の中と 2 段目の開くボタンでは閉じない。板の中に × は無い', async () => {
		const { target, closed, outside, opener } = await mountPanel();
		expect(target.querySelector('.ti-x')).toBeNull();
		target.querySelector<HTMLElement>('[data-concrnt-pack]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		opener.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(closed).not.toHaveBeenCalled();
		outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(closed).toHaveBeenCalledTimes(1);
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(closed).toHaveBeenCalledTimes(2);
	});

	test('日本語の変換中の Esc では閉じない（isComposing・keyCode 229）', async () => {
		const { closed } = await mountPanel();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true }));
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, keyCode: 229 }));
		expect(closed).not.toHaveBeenCalled();
	});

	test('ほかが先に Esc を受けていたら（defaultPrevented）閉じない', async () => {
		const { closed } = await mountPanel();
		const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		event.preventDefault();
		window.document.dispatchEvent(event);
		expect(closed).not.toHaveBeenCalled();
	});
});
