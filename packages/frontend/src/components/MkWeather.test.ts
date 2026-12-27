/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fetchWeatherApi: vi.fn() }));
vi.mock('openmeteo', () => ({ fetchWeatherApi: mocks.fetchWeatherApi }));
vi.mock('chart.js', () => ({ Chart: Object.assign(class { destroy() {} }, { register: () => {}, defaults: {} }), registerables: [] }));
vi.mock('@/utility/chart-vline.js', () => ({ chartVLine: () => ({}) }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: new Proxy({}, { get: () => new Proxy({}, { get: () => '' }) }) } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: () => null } }));
vi.mock('@/store.js', () => ({ store: { s: { darkMode: false } } }));

import MkWeather from './MkWeather.vue';

const HOUR = 60 * 60 * 1000;
const variables = () => ({ valuesArray: () => new Float32Array([0]) });
const series = () => ({ time: () => 0n, timeEnd: () => 3600n, interval: () => 3600, variables });
const weather = [{ hourly: series, daily: series, utcOffsetSeconds: () => 0 }];

let unmount = () => {};
beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('fetch', async () => ({ json: async () => ({ address: { city: 'x' } }) }));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: () => {} } });
	mocks.fetchWeatherApi.mockReset().mockResolvedValue(weather);
});
afterEach(() => {
	unmount();
	Reflect.deleteProperty(navigator, 'geolocation');
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

function mount() {
	const app = createApp({ render: () => h(MkWeather) });
	app.config.warnHandler = () => {};
	app.mount(window.document.createElement('div'));
	let mounted = true;
	unmount = () => { if (mounted) app.unmount(); mounted = false; };
}

async function settle() {
	for (let i = 0; i < 10; i++) await nextTick();
}

test('開いている間は 1 時間ごとに取り直し、閉じたら止める', async () => {
	mount();
	await settle();
	expect(mocks.fetchWeatherApi).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(HOUR);
	expect(mocks.fetchWeatherApi).toHaveBeenCalledTimes(2);
	unmount();
	await vi.advanceTimersByTimeAsync(HOUR * 3);
	expect(mocks.fetchWeatherApi).toHaveBeenCalledTimes(2);
});

test('最初の取得が終わる前に閉じたら、定期の取得を始めない', async () => {
	let resolve = (_: unknown) => {};
	mocks.fetchWeatherApi.mockReturnValueOnce(new Promise(done => { resolve = done; }));
	mount();
	unmount();
	resolve(weather);
	await settle();
	await vi.advanceTimersByTimeAsync(HOUR * 3);
	expect(mocks.fetchWeatherApi).toHaveBeenCalledTimes(1);
});
