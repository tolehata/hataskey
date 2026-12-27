/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, KeepAlive, nextTick, reactive, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import HataskGardenWeather from './HataskGardenWeather.vue';
import type { App } from 'vue';

/** 休み始めてから止まりきるまで */
const SLOWING_MS = 1_200;

let app: App<Element> | undefined;
let host: HTMLElement;
let paces: number[];

function mount(props: Record<string, unknown>) {
	app = createApp({ render: () => h(HataskGardenWeather, { season: 'winter', ...props }) });
	app.mount(host);
}

function weather(): HTMLElement {
	const element = host.querySelector<HTMLElement>('.weather');
	if (!element) throw new Error('Missing weather');
	return element;
}

const isStill = () => weather().classList.contains('still');

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('IntersectionObserver', undefined);
	paces = [];
	Object.defineProperty(HTMLElement.prototype, 'getAnimations', { configurable: true, value: () => [{ updatePlaybackRate: (pace: number) => paces.push(pace) }] });
	host = window.document.createElement('div');
	window.document.body.append(host);
});
afterEach(() => {
	app?.unmount(); app = undefined;
	host.remove();
	Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations');
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('HataskGardenWeather', () => {
	test('操作が無いまま15秒たつと、だんだん遅くして止め、操作があれば元の速さで動かす', async () => {
		mount({});
		await nextTick();
		expect(isStill()).toBe(false);
		await vi.advanceTimersByTimeAsync(14_000);
		window.dispatchEvent(new Event('pointermove'));
		await vi.advanceTimersByTimeAsync(14_000);
		expect(paces).toEqual([]);
		await vi.advanceTimersByTimeAsync(1_000 + SLOWING_MS / 2);
		expect(isStill()).toBe(false);
		expect(paces.length).toBeGreaterThan(1);
		expect(paces).toEqual([...paces].sort((a, b) => b - a));
		expect(paces.every(pace => pace > 0 && pace < 1)).toBe(true);
		await vi.advanceTimersByTimeAsync(SLOWING_MS / 2);
		expect(isStill()).toBe(true);
		expect(vi.getTimerCount()).toBe(0);
		// 止まっても、雪は舞っている姿のまま残る
		expect(host.querySelectorAll('.fall')).toHaveLength(40);
		for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown']) {
			window.dispatchEvent(new Event(type)); await nextTick();
			expect(isStill()).toBe(false);
			expect(paces.at(-1)).toBe(1);
			await vi.advanceTimersByTimeAsync(15_000 + SLOWING_MS);
			expect(isStill()).toBe(true);
		}
	});

	test('遅くしている途中の操作でも、元の速さに戻して止めない', async () => {
		mount({});
		await nextTick();
		await vi.advanceTimersByTimeAsync(15_000 + SLOWING_MS / 2);
		window.dispatchEvent(new Event('pointerdown')); await nextTick();
		expect(paces.at(-1)).toBe(1);
		await vi.advanceTimersByTimeAsync(SLOWING_MS);
		expect(isStill()).toBe(false);
		expect(paces.at(-1)).toBe(1);
	});

	test('アニメーションを切っているときは時間も操作も見ず、画面を離れたら何も残さない', async () => {
		const props = reactive({ animations: false });
		mount(props);
		await nextTick();
		expect(weather().dataset.motion).toBe('off');
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(paces).toEqual([]);
		props.animations = true; await nextTick();
		expect(vi.getTimerCount()).toBe(1);
		app?.unmount(); app = undefined;
		expect(vi.getTimerCount()).toBe(0);
	});

	test('KeepAlive で外れている間は止め、戻ったらまた動かす', async () => {
		const show = ref(true);
		app = createApp({ render: () => h(KeepAlive, null, { default: () => show.value ? h(HataskGardenWeather, { season: 'spring' }) : null }) });
		app.mount(host);
		await nextTick();
		await vi.advanceTimersByTimeAsync(15_000 + SLOWING_MS);
		expect(isStill()).toBe(true);
		show.value = false; await nextTick();
		window.dispatchEvent(new Event('pointermove')); await nextTick();
		expect(vi.getTimerCount()).toBe(0);
		show.value = true; await nextTick(); await nextTick();
		expect(isStill()).toBe(false);
	});
});
