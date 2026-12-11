/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import HataSlidingPill from './HataSlidingPill.vue';
import { prefer } from '@/preferences.js';
import { HATA_SLIDING_PILL_MS } from '@/utility/hata-sliding-pill.js';
import type { App } from 'vue';

vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: true } } }));

// happy-dom は配置を計算しないので、並んだボタンを幅 60px・間 4px・余白 4px として offset* を返す
const restores: Array<() => void> = [];
const mounted: Array<{ app: App; root: HTMLElement }> = [];

beforeEach(() => {
	const box = (el: HTMLElement) => {
		if (el.tagName !== 'BUTTON' || !el.parentElement) return null;
		const index = [...el.parentElement.children].filter(child => child.tagName === 'BUTTON').indexOf(el);
		return { x: 4 + index * 64, y: 4, w: 60, h: 30 };
	};
	const keys = { offsetLeft: 'x', offsetTop: 'y', offsetWidth: 'w', offsetHeight: 'h' } as const;
	for (const [prop, key] of Object.entries(keys)) {
		const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
		Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get(this: HTMLElement) { return box(this)?.[key] ?? 0; } });
		restores.push(() => {
			if (original) Object.defineProperty(HTMLElement.prototype, prop, original);
			else Reflect.deleteProperty(HTMLElement.prototype, prop);
		});
	}
	vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
	prefer.s.animation = true;
});

afterEach(() => {
	for (const { app, root } of mounted.splice(0)) { app.unmount(); root.remove(); }
	for (const restore of restores.splice(0)) restore();
	vi.useRealTimers();
});

/** 字がいつも出ているピル型タブの並び（チャンネル・探すなどと同じ形）。選んだタブは on の class で分かる */
function mountRow() {
	const tab = ref('a');
	const shown = ref(true);
	const app = createApp({
		render: () => h('div', { 'data-row': '' }, [
			shown.value ? h(HataSlidingPill, { selected: tab.value, activeClass: 'on' }) : null,
			...['a', 'b', 'c'].map(key => h('button', { class: tab.value === key ? 'on' : undefined, onClick: () => { tab.value = key; } }, key)),
		]),
	});
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app.mount(root);
	mounted.push({ app, root });
	const row = root.querySelector<HTMLElement>('[data-row]')!;
	return {
		row, tab, shown,
		get pill() { return row.querySelector<HTMLElement>('[data-pill-indicator]'); },
		buttons: () => [...row.querySelectorAll('button')],
	};
}

test('one pill paints the selected tab and marks the row as ready', async () => {
	const row = mountRow();
	await nextTick();
	expect(row.row.firstElementChild).toBe(row.pill);
	expect(row.pill?.getAttribute('aria-hidden')).toBe('true');
	expect(row.row.dataset.pillReady).toBe('true');
	expect(row.pill?.style.transform).toBe('translate(4px, 4px)');
	expect(row.pill?.style.width).toBe('60px');
});

test('choosing another tab slides the pill to it', async () => {
	const row = mountRow();
	await nextTick();
	row.buttons()[2].click();
	await nextTick();
	expect(row.pill?.style.transform).toBe('translate(4px, 4px)');
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS / 2);
	expect(row.pill?.style.transform).not.toBe('translate(4px, 4px)');
	expect(row.pill?.style.transform).not.toBe('translate(132px, 4px)');
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS);
	expect(row.pill?.style.transform).toBe('translate(132px, 4px)');
	expect(row.buttons().map(button => button.style.getPropertyValue('--hata-pill-cover'))).toEqual(['0', '0', '1']);
});

test('with the app animation turned off the pill moves at once', async () => {
	prefer.s.animation = false;
	const row = mountRow();
	await nextTick();
	row.buttons()[1].click();
	await nextTick();
	expect(row.pill?.style.transform).toBe('translate(68px, 4px)');
	expect(vi.getTimerCount()).toBe(0);
});

test('removing the pill takes the ready mark away, so the selected tab paints itself again', async () => {
	const row = mountRow();
	await nextTick();
	expect(row.row.dataset.pillReady).toBe('true');
	row.shown.value = false;
	await nextTick();
	expect(row.pill).toBeNull();
	expect(row.row.hasAttribute('data-pill-ready')).toBe(false);
});
