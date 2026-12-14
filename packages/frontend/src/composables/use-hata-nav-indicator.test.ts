/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Vue from 'vue';
import { useHataNavIndicator } from './use-hata-nav-indicator.js';

// happy-dom は配置を計算しないので、data-x・data-w から位置と幅を返す
const descriptors = ['offsetLeft', 'offsetTop', 'offsetWidth', 'offsetHeight'] as const;
const saved = new Map<string, PropertyDescriptor | undefined>();
beforeEach(() => {
	for (const name of descriptors) saved.set(name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name));
	const read = (element: HTMLElement, key: string) => Number(element.dataset[key] ?? 0);
	Object.defineProperty(HTMLElement.prototype, 'offsetLeft', { configurable: true, get() { return read(this, 'x'); } });
	Object.defineProperty(HTMLElement.prototype, 'offsetTop', { configurable: true, get() { return 0; } });
	Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return read(this, 'w'); } });
	Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.dataset.w ? 44 : 0; } });
});
afterEach(() => {
	for (const [name, descriptor] of saved) {
		if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor);
		else Reflect.deleteProperty(HTMLElement.prototype, name);
	}
	window.document.body.replaceChildren();
});

async function mount(initial: string | null, buttons = ['home', 'notifications', 'search']) {
	const active = Vue.ref<string | null>(initial);
	const items = Vue.ref(buttons);
	const indicator = Vue.ref<HTMLElement | null>(null);
	const app = Vue.createApp({
		setup() {
			useHataNavIndicator({ indicator, active: () => active.value, attribute: 'bottomNav', motion: () => false, sources: [items] });
			return () => Vue.h('div', [
				...items.value.map((id, index) => Vue.h('button', { key: id, 'data-bottom-nav': id, 'data-x': String(index * 48), 'data-w': '44' })),
				Vue.h('span', { ref: indicator, 'data-visible': 'false' }),
			]);
		},
	});
	const host = window.document.createElement('div');
	window.document.body.append(host);
	app.mount(host);
	await Vue.nextTick();
	return { active, items, indicator: () => indicator.value!, unmount: () => app.unmount() };
}

describe('ナビバーで選んだボタンの下の印', () => {
	it('選んだボタンの位置と大きさに印を置く', async () => {
		const view = await mount('notifications');
		expect(view.indicator().dataset.visible).toBe('true');
		expect(view.indicator().style.transform).toBe('translate(48px, 0px)');
		expect(view.indicator().style.width).toBe('44px');
		view.unmount();
	});

	it('選ぶボタンを替えたら、そのボタンへ移す', async () => {
		const view = await mount('home');
		view.active.value = 'search';
		await Vue.nextTick();
		expect(view.indicator().style.transform).toBe('translate(96px, 0px)');
		view.unmount();
	});

	it('どれも選んでいない・そのボタンを出していないときは印を消す', async () => {
		const view = await mount('home');
		view.active.value = null;
		await Vue.nextTick();
		expect(view.indicator().dataset.visible).toBe('false');
		view.active.value = 'hatafeed';
		await Vue.nextTick();
		expect(view.indicator().dataset.visible).toBe('false');
		view.unmount();
	});

	it('ボタンの並びが変わったら合わせ直す', async () => {
		const view = await mount('search');
		view.items.value = ['search', 'home'];
		await Vue.nextTick();
		expect(view.indicator().style.transform).toBe('translate(0px, 0px)');
		view.unmount();
	});
});
