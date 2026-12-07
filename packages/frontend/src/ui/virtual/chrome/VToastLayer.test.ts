/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import VToastLayer from './VToastLayer.vue';
import type { App } from 'vue';

let app: App | undefined;
let host: HTMLElement;
const layer = ref<InstanceType<typeof VToastLayer> | null>(null);

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(VToastLayer, { ref: layer }) });
	app.mount(host);
}

const root = () => host.querySelector<HTMLElement>('#v-toast')!;
const toasts = () => [...root().querySelectorAll<HTMLElement>(':scope > .toast')];

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.useRealTimers();
});

describe('知らせの層（people.js の toast・#toast の層）', () => {
	test('層は読み上げる（aria-live="polite"）。出した知らせはガラスの丸い札で、2.2 秒で薄れ、2.8 秒で消える', async () => {
		mount();
		expect(root().getAttribute('aria-live')).toBe('polite');
		expect(toasts()).toHaveLength(0);
		layer.value!.show('手を振りました');
		await nextTick();
		const [t] = toasts();
		expect(t.tagName).toBe('DIV');
		expect(t.classList.contains('glass')).toBe(true);
		expect(t.textContent).toBe('手を振りました');
		expect(t.style.opacity).toBe('');
		vi.advanceTimersByTime(2199);
		await nextTick();
		expect(t.style.opacity).toBe('');
		vi.advanceTimersByTime(1);
		await nextTick();
		expect(t.style.opacity).toBe('0');
		vi.advanceTimersByTime(599);
		await nextTick();
		expect(toasts()).toHaveLength(1);
		vi.advanceTimersByTime(1);
		await nextTick();
		expect(toasts()).toHaveLength(0);
	});

	test('新しい知らせが来ると、古い札は leaving になって 200ms で消える（重ならない）', async () => {
		mount();
		layer.value!.show('一つ目');
		await nextTick();
		vi.advanceTimersByTime(500);
		layer.value!.show('二つ目');
		await nextTick();
		const [first, second] = toasts();
		expect(first.textContent).toBe('一つ目');
		expect(first.classList.contains('leaving')).toBe(true);
		expect(second.textContent).toBe('二つ目');
		expect(second.classList.contains('leaving')).toBe(false);
		vi.advanceTimersByTime(200);
		await nextTick();
		expect(toasts().map(t => t.textContent)).toEqual(['二つ目']);
		// 抜けている途中の札は、さらに新しい知らせが来ても数え直さない
		layer.value!.show('三つ目');
		layer.value!.show('四つ目');
		await nextTick();
		expect(toasts().map(t => [t.textContent, t.classList.contains('leaving')])).toEqual([['二つ目', true], ['三つ目', true], ['四つ目', false]]);
	});

	test('外れたら待っている時計を止める', async () => {
		mount();
		layer.value!.show('a');
		await nextTick();
		app!.unmount();
		app = undefined;
		expect(vi.getTimerCount()).toBe(0);
	});

	test('札の CSS はモックと同じ値（上の真ん中・--toast-top・狭い画面・動きを減らす設定）', () => {
		const src = readFileSync(resolve(__dirname, 'VToastLayer.vue'), 'utf8');
		expect(src).toContain('.toast { position: absolute; left: 50%; top: max(calc(max(16px, env(safe-area-inset-top)) + 8px), var(--toast-top, 0px)); transform: translateX(-50%); padding: 8px 14px; border-radius: 999px; font-size: 12.5px; animation: toast-rise .35s ease; transition: opacity .5s, transform .2s, top .25s cubic-bezier(.22,1,.36,1); }');
		expect(src).toContain('.toast.leaving { opacity: 0; transform: translate(-50%, -8px) scale(.98); transition: opacity .18s ease, transform .18s ease; }');
		expect(src).toContain('@media (max-width: 640px) { .toast { top: max(calc(max(16px, env(safe-area-inset-top)) + 52px), var(--toast-top, 0px)); max-width: calc(100vw - 32px); width: max-content; text-align: center; } }');
		expect(src).toContain('@keyframes toast-rise { from { opacity: 0; transform: translate(-50%, 8px) scale(.98); } to { opacity: 1; transform: translateX(-50%); } }');
		expect(src).toContain('@media (prefers-reduced-motion: reduce) { .toast, .toast.leaving { transition: none; animation: none; } }');
		expect(src).toMatch(/\.layer \{[^}]*z-index: 30;/);
	});
});
