/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { createApp, h, nextTick, ref } from 'vue';
import { extractAvgColorFromBlurhash } from '@@/js/extract-avg-color-from-blurhash.js';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import MkImgWithBlurhash from './MkImgWithBlurhash.vue';

const near = vi.hoisted(() => ({ callbacks: [] as (() => void)[], stop: vi.fn() }));
vi.mock('@/utility/near-viewport.js', () => ({ whenNearViewport: (_el: Element, callback: () => void) => { near.callbacks.push(callback); return near.stop; } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false } } }));
const blurhash = vi.hoisted(() => ({ rendered: vi.fn() }));
vi.mock('@/components/MkBlurhash.vue', () => ({ default: { render: () => { blurhash.rendered(); return null; } } }));

const observer = vi.hoisted(() => ({ created: 0, observe: vi.fn(), unobserve: vi.fn(), notify: (() => {}) as ResizeObserverCallback }));
vi.stubGlobal('ResizeObserver', class {
	constructor(callback: ResizeObserverCallback) { observer.created++; observer.notify = callback; }
	observe = observer.observe;
	unobserve = observer.unobserve;
	disconnect() {}
});

beforeEach(() => {
	observer.observe.mockClear();
	observer.unobserve.mockClear();
	blurhash.rendered.mockClear();
});

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

test('幅は 1 つの ResizeObserver でまとめて測り、測り終えた物と消えた物は外す', async () => {
	const host = window.document.createElement('div');
	const app = createApp({ render: () => [1, 2, 3].map(key => h(MkImgWithBlurhash, { key, width: 200, height: 100 })) });
	app.mount(host);
	let mounted = true;
	const unmount = () => { if (mounted) app.unmount(); mounted = false; };
	cleanups.push(unmount);
	const sizes = () => [...host.querySelectorAll('img')].map(img => [img.getAttribute('width'), img.getAttribute('height')]);
	expect(sizes()).toEqual([['300', '150'], ['300', '150'], ['300', '150']]);
	expect(observer.created).toBe(1);
	expect(observer.observe).toHaveBeenCalledTimes(3);

	const targets = observer.observe.mock.calls.map(([el]) => el as Element);
	observer.notify(targets.slice(0, 2).map(target => ({ target, contentRect: { width: 80.4 } }) as unknown as ResizeObserverEntry), {} as ResizeObserver);
	await nextTick();
	expect(sizes()).toEqual([['80', '40'], ['80', '40'], ['300', '150']]);
	expect(observer.unobserve.mock.calls.map(([el]) => el)).toEqual(targets.slice(0, 2));

	unmount();
	expect(observer.unobserve.mock.calls.map(([el]) => el)).toEqual(targets);
});

describe('lazy', () => {
	test('近づくまで src を渡さず、近づいたら渡す。場所の大きさは変えない', async () => {
		const decode = vi.fn(async () => {});
		const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');
		Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: decode });
		const host = window.document.createElement('div');
		const app = createApp({ render: () => h(MkImgWithBlurhash, { src: '/a.webp', width: 200, height: 100, lazy: true }) });
		app.mount(host);
		cleanups.push(() => {
			app.unmount();
			if (original) Object.defineProperty(HTMLImageElement.prototype, 'decode', original);
			else Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
		});
		const img = host.querySelector('img')!;
		const size = () => [img.getAttribute('width'), img.getAttribute('height')];
		const before = size();
		await nextTick();
		await nextTick();
		expect(img.hasAttribute('src')).toBe(false);
		expect(decode).not.toHaveBeenCalled();
		near.callbacks[0]();
		await vi.waitFor(() => expect(img.style.display).toBe(''));
		expect(img.getAttribute('src')).toBe('/a.webp');
		expect(decode).toHaveBeenCalledTimes(1);
		expect(size()).toEqual(before);
	});

	test('付けなければ、今までどおりすぐに読み込む', () => {
		near.callbacks.length = 0;
		const host = window.document.createElement('div');
		const app = createApp({ render: () => h(MkImgWithBlurhash, { src: '/a.webp' }) });
		app.mount(host);
		cleanups.push(() => app.unmount());
		expect(host.querySelector('img')!.getAttribute('src')).toBe('/a.webp');
		expect(near.callbacks).toHaveLength(0);
	});
});

describe('平均色だけの軽い経路', () => {
	const hash = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';

	function mountLight(initial: { src: string | null; hash?: string | null }) {
		// 読み込みの成功・失敗を、試しの側で決める
		const decodes: { resolve: () => void; reject: (error: Error) => void }[] = [];
		const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');
		Object.defineProperty(HTMLImageElement.prototype, 'decode', {
			configurable: true,
			value: () => new Promise<void>((resolve, reject) => { decodes.push({ resolve, reject }); }),
		});
		const state = ref(initial);
		const host = window.document.createElement('div');
		const app = createApp({ render: () => h(MkImgWithBlurhash, { ...state.value, onlyAvgColor: true, class: 'icon' }) });
		app.mount(host);
		cleanups.push(() => {
			app.unmount();
			if (original) Object.defineProperty(HTMLImageElement.prototype, 'decode', original);
			else Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
		});
		const root = host.querySelector<HTMLElement>('.icon')!;
		return { state, decodes, root, img: root.querySelector('img')! };
	}

	async function settle() {
		for (let i = 0; i < 4; i++) await nextTick();
	}

	test('img 1 枚だけで、canvas も幅の測定も使わない', async () => {
		const { root, img } = mountLight({ src: '/a.webp', hash });
		await settle();
		expect([...root.children]).toEqual([img]);
		expect(blurhash.rendered).not.toHaveBeenCalled();
		expect(observer.observe).not.toHaveBeenCalled();
		expect(img.hasAttribute('width')).toBe(false);
		expect(img.getAttribute('src')).toBe('/a.webp');
		expect(img.getAttribute('alt')).toBe('');
		expect(img.getAttribute('tabindex')).toBe('-1');
	});

	test('読み込むまでは平均色を塗り、読み込めたら外す', async () => {
		const { root, img, decodes } = mountLight({ src: '/a.webp', hash });
		const probe = window.document.createElement('div');
		probe.style.backgroundColor = extractAvgColorFromBlurhash(hash)!;
		await settle();
		expect(root.style.backgroundColor).toBe(probe.style.backgroundColor);
		expect(img.style.display).toBe('none');
		decodes[0].resolve();
		await settle();
		expect(root.style.backgroundColor).toBe('');
		expect(img.style.display).toBe('');
	});

	test('読み込めなければ色を残して img を隠し、ハッシュが無ければ灰色にする', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const { root, img, decodes } = mountLight({ src: '/broken.webp', hash: null });
		await settle();
		decodes[0].reject(new Error('broken'));
		await settle();
		expect(root.style.backgroundColor).not.toBe('');
		expect(img.style.display).toBe('none');
		log.mockRestore();
	});

	test('画像が替わっても色へ戻さず、画像が無くなれば色に戻す', async () => {
		const { state, root, img, decodes } = mountLight({ src: '/still.webp', hash });
		await settle();
		decodes[0].resolve();
		await settle();
		state.value = { src: '/moving.webp', hash };
		await settle();
		expect(img.style.display).toBe('');
		expect(root.style.backgroundColor).toBe('');
		state.value = { src: null, hash };
		await settle();
		expect(img.style.display).toBe('none');
		expect(root.style.backgroundColor).not.toBe('');
	});
});
