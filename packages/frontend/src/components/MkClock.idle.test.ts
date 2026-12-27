/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, ref } from 'vue';

const idle = vi.hoisted(() => {
	const callbacks = new Map<number, IdleRequestCallback>();
	let id = 0;
	const request = vi.fn((callback: IdleRequestCallback) => { callbacks.set(++id, callback); return id; });
	const cancel = vi.fn((target: number) => { callbacks.delete(target); });
	Object.assign(globalThis, { requestIdleCallback: request, cancelIdleCallback: cancel });
	return { callbacks, request, cancel };
});

import MkAnalogClock from './MkAnalogClock.vue';
import MkDigitalClock from './MkDigitalClock.vue';
import { IdlingRenderScheduler } from '@/utility/idle-render.js';

let cleanup: (() => void) | undefined;
let intersect: ((isIntersecting: boolean) => Promise<void>) | undefined;

beforeEach(() => {
	idle.request.mockClear();
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-26T03:04:05.250Z'));
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
			intersect = async isIntersecting => { callback([{ isIntersecting }]); await nextTick(); };
		}
		observe() {}
		disconnect() {}
	});
});
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

async function mount(render: () => unknown) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: render as never });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await nextTick();
	return target;
}

const text = (target: Element) => target.textContent?.replace(/\s/g, '');

describe('時計を動かす輪', () => {
	test('描く物を足すまで始めず、最後の 1 つを外したら止める', () => {
		const scheduler = new IdlingRenderScheduler();
		expect(idle.request).not.toHaveBeenCalled();
		const a = vi.fn();
		const b = vi.fn();
		scheduler.add(a);
		scheduler.add(b);
		expect(idle.callbacks.size).toBe(1);
		scheduler.delete(a);
		expect(idle.callbacks.size).toBe(1);
		scheduler.delete(b);
		expect(idle.callbacks.size).toBe(0);
		scheduler.add(a);
		expect(idle.callbacks.size).toBe(1);
		scheduler.dispose();
		expect(idle.callbacks.size).toBe(0);
	});

	test('ミリ秒を出す時計は、画面の外・KeepAlive の外・取り外しの後では輪を回さない', async () => {
		const shown = ref(true);
		await mount(() => h(KeepAlive, null, { default: () => shown.value ? h(MkDigitalClock, { showMs: true }) : null }));
		expect(idle.callbacks.size).toBe(1);
		await intersect!(false);
		expect(idle.callbacks.size).toBe(0);
		await intersect!(true);
		expect(idle.callbacks.size).toBe(1);
		shown.value = false;
		await nextTick(); await nextTick();
		expect(idle.callbacks.size).toBe(0);
		shown.value = true;
		await nextTick(); await nextTick();
		expect(idle.callbacks.size).toBe(1);
		cleanup?.(); cleanup = undefined;
		expect(idle.callbacks.size).toBe(0);
	});

	test('ミリ秒を出さない時計は輪を使わず、秒の変わり目ごとに書き換える', async () => {
		const now = vi.fn(() => new Date());
		const target = await mount(() => h(MkDigitalClock, { offset: 0, now }));
		expect(idle.callbacks.size).toBe(0);
		expect(text(target)).toBe('03:04:05');
		await vi.advanceTimersByTimeAsync(749);
		expect(text(target)).toBe('03:04:05');
		await vi.advanceTimersByTimeAsync(1);
		expect(text(target)).toBe('03:04:06');
		now.mockClear();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(text(target)).toBe('03:04:16');
		expect(now.mock.calls.length).toBeLessThanOrEqual(20);
		await intersect!(false);
		expect(vi.getTimerCount()).toBe(0);
		vi.setSystemTime(new Date('2026-12-26T04:00:00.500Z'));
		await intersect!(true);
		await nextTick();
		expect(text(target)).toBe('04:00:00');
	});

	test('アナログ時計も見えている間だけ輪を回す', async () => {
		await mount(() => h(MkAnalogClock));
		expect(idle.callbacks.size).toBe(1);
		await intersect!(false);
		expect(idle.callbacks.size).toBe(0);
		await intersect!(true);
		expect(idle.callbacks.size).toBe(1);
	});
});
