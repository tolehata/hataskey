/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, shallowRef } from 'vue';
import type { HatagoesFocusTimerState } from '@/utility/hatagoes-focus-timer.js';
import HataskFocusDial from './HataskFocusDial.vue';
import { createHatagoesFocusTimer, pauseHatagoesFocusTimer, startHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';

vi.mock('@/utility/hatasaba-device-prefs.js', () => ({ readHatagoesDeviceCache: () => null, writeHatagoesDeviceCache: () => {} }));

let cleanup: (() => void) | undefined;
let intersect: (isIntersecting: boolean) => Promise<void>;
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
			intersect = async isIntersecting => { callback([{ isIntersecting }]); await nextTick(); await nextTick(); };
		}
		observe() {}
		disconnect() {}
	});
});
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

async function mount(state: HatagoesFocusTimerState) {
	const timer = shallowRef(state);
	const finish = vi.fn();
	const target = window.document.createElement('div');
	const app = createApp({ render: () => h(HataskFocusDial, { timer: timer.value, onFinish: finish }) });
	app.mount(target);
	cleanup = () => app.unmount();
	await nextTick(); await nextTick();
	return { timer, finish, target, text: () => target.querySelector('[role="timer"]')?.textContent };
}

describe('Focus の残り時間', () => {
	test('動いている間だけ 1 秒ごとに進み、終わったら 1 回知らせて止まる', async () => {
		const { timer, finish, text } = await mount(createHatagoesFocusTimer('break'));
		expect(text()).toBe('05:00');
		expect(vi.getTimerCount()).toBe(0);
		timer.value = startHatagoesFocusTimer(timer.value);
		await nextTick(); await nextTick();
		await vi.advanceTimersByTimeAsync(61_000);
		expect(text()).toBe('03:59');
		timer.value = pauseHatagoesFocusTimer(timer.value);
		await nextTick(); await nextTick();
		expect(vi.getTimerCount()).toBe(0);
		timer.value = startHatagoesFocusTimer(timer.value);
		await nextTick(); await nextTick();
		await vi.advanceTimersByTimeAsync(300_000);
		expect(text()).toBe('00:00');
		expect(finish).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
	});

	test('見えていない間は止まり、戻ったら今の残り時間に合わせる', async () => {
		const { target, text, finish } = await mount(startHatagoesFocusTimer(createHatagoesFocusTimer('break')));
		await intersect(false);
		expect(vi.getTimerCount()).toBe(0);
		const arc = target.querySelectorAll('circle')[1];
		await vi.advanceTimersByTimeAsync(120_000);
		expect(text()).toBe('05:00');
		await intersect(true);
		expect(text()).toBe('03:00');
		expect(target.querySelectorAll('circle')[1]).not.toBe(arc);
		await intersect(false);
		await vi.advanceTimersByTimeAsync(300_000);
		await intersect(true);
		expect(text()).toBe('00:00');
		expect(finish).toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});
});
