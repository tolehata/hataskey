/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { trackAnimatedImageActivity } from './animated-image-activity.js';

const stops: (() => void)[] = [];

function track() {
	const playing = ref(true);
	const stop = trackAnimatedImageActivity(playing);
	stops.push(stop);
	return { playing, stop };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { stops.splice(0).forEach(stop => stop()); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('アニメーション画像の静止', () => {
	test('window のリスナーとタイマーは画像の数によらず 1 組で、最後の 1 つが外れたら解除する', () => {
		const add = vi.spyOn(window, 'addEventListener');
		const remove = vi.spyOn(window, 'removeEventListener');
		const items = Array.from({ length: 20 }, track);
		expect(add.mock.calls.map(([name]) => name)).toEqual(['mousemove', 'touchstart', 'touchend']);
		expect(vi.getTimerCount()).toBe(1);
		window.dispatchEvent(new Event('touchstart'));
		expect(vi.getTimerCount()).toBe(1);
		items.slice(1).forEach(item => item.stop());
		expect(remove).not.toHaveBeenCalled();
		items[0].stop();
		expect(remove.mock.calls.map(([name]) => name)).toEqual(['mousemove', 'touchstart', 'touchend']);
		expect(vi.getTimerCount()).toBe(0);
	});

	test('出てから 5 秒で静止し、操作で一斉に戻り、最後の操作から 5 秒でまた静止する', () => {
		const a = track();
		const b = track();
		vi.advanceTimersByTime(4999);
		expect(a.playing.value).toBe(true);
		vi.advanceTimersByTime(1);
		expect([a.playing.value, b.playing.value]).toEqual([false, false]);
		window.dispatchEvent(new Event('mousemove'));
		expect([a.playing.value, b.playing.value]).toEqual([true, true]);
		vi.advanceTimersByTime(3000);
		window.dispatchEvent(new Event('touchend'));
		vi.advanceTimersByTime(4999);
		expect(a.playing.value).toBe(true);
		vi.advanceTimersByTime(1);
		expect(a.playing.value).toBe(false);
	});

	test('操作がない間に出た画像も、出てから 5 秒は動く', () => {
		const old = track();
		vi.advanceTimersByTime(3000);
		const late = track();
		vi.advanceTimersByTime(2000);
		expect([old.playing.value, late.playing.value]).toEqual([false, true]);
		vi.advanceTimersByTime(3000);
		expect(late.playing.value).toBe(false);
	});

	test('外した画像は操作しても変わらない', () => {
		const gone = track();
		const stay = track();
		vi.advanceTimersByTime(5000);
		gone.stop();
		window.dispatchEvent(new Event('mousemove'));
		expect([gone.playing.value, stay.playing.value]).toEqual([false, true]);
	});
});
