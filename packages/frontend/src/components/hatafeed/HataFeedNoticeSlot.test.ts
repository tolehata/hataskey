/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive, shallowRef } from 'vue';

const surface = vi.hoisted(() => ({ list: [] as HTMLElement[] }));
vi.mock('@/utility/hatady-ui.js', () => ({ registerHatadySurface: (element: HTMLElement) => { surface.list.push(element); return () => { surface.list.splice(surface.list.indexOf(element), 1); }; } }));
vi.mock('@/components/hatafeed/HataFeedIcon.vue', () => ({ default: defineComponent({ setup: () => () => h('i') }) }));

import HataFeedNoticeSlot from './HataFeedNoticeSlot.vue';
import HataFeedSlidePanel from './HataFeedSlidePanel.vue';

type Observer = { callback: () => void; element: Element | null };
let observers: Observer[];
let heights: Map<Element, number>;
let cleanup: (() => void) | undefined;

beforeEach(() => {
	observers = [];
	heights = new Map();
	surface.list.length = 0;
	vi.stubGlobal('ResizeObserver', class {
		private entry: Observer;
		constructor(callback: () => void) { this.entry = { callback, element: null }; observers.push(this.entry); }
		observe(element: Element) { this.entry.element = element; }
		disconnect() { observers.splice(observers.indexOf(this.entry), 1); }
	});
	vi.spyOn(window.HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return heights.get(this) ?? 0; });
});
afterEach(() => {
	cleanup?.();
	cleanup = undefined;
	window.document.body.innerHTML = '';
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

async function flush() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

/** お知らせの高さが変わった */
async function resize(host: Element, height: number) {
	heights.set(host, height);
	for (const entry of observers) if (entry.element === host) entry.callback();
	await flush();
}

describe('札や面の中のお知らせの場所', () => {
	test('お知らせの高さに合わせて開き、消え始めたら畳む', async () => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const slot = shallowRef<{ host?: HTMLElement } | null>(null);
		const app = createApp(defineComponent({ setup: () => () => h(HataFeedNoticeSlot, { ref: value => { slot.value = value as never; }, class: 'look' }) }));
		app.mount(target);
		cleanup = () => app.unmount();
		const root = target.querySelector<HTMLElement>('[data-notice-outline]')!;
		const host = slot.value!.host!;
		expect(root.classList.contains('look')).toBe(true);
		expect(host.parentElement).toBe(root);
		expect([root.dataset.open, root.style.height]).toEqual(['false', '0px']);
		await resize(host, 66);
		expect([root.dataset.open, root.style.height]).toEqual(['true', '66px']);
		await resize(host, 88);
		expect(root.style.height).toBe('88px');
		// 消える途中のお知らせは重ねて置かれ、高さを持たない
		await resize(host, 0);
		expect([root.dataset.open, root.style.height]).toEqual(['false', '0px']);
		app.unmount();
		cleanup = undefined;
		expect(observers).toEqual([]);
	});

	test('滑り込む面は、この場所を届け出る。中身が自分の場所を持つときは、そちら', async () => {
		const mount = async (inner: boolean) => {
			const to = window.document.createElement('div');
			const target = window.document.createElement('div');
			window.document.body.append(to, target);
			const state = reactive({ open: true });
			const app = createApp(defineComponent({ setup: () => () => h(HataFeedSlidePanel, { open: state.open, label: '面', title: '面', to }, { default: () => inner ? h('div', { 'data-panel-notice': '' }) : h('p', '中身') }) }));
			app.mount(target);
			cleanup = () => app.unmount();
			await flush();
			return { to, state };
		};
		const plain = await mount(false);
		expect(surface.list).toHaveLength(1);
		expect(surface.list[0].parentElement).toBe(plain.to.querySelector('section > [data-notice-outline]'));
		plain.state.open = false;
		await flush();
		expect(surface.list).toEqual([]);
		cleanup?.();
		const own = await mount(true);
		expect(surface.list).toEqual([own.to.querySelector('[data-panel-notice]')]);
	});
});
