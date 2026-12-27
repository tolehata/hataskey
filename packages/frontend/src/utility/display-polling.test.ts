/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, ref } from 'vue';
import MkEarthquakeColumn from '@/components/MkEarthquakeColumn.vue';
import MkTrendingTimeline from '@/components/MkTrendingTimeline.vue';
import type { Component } from 'vue';

const mocks = vi.hoisted(() => ({ api: vi.fn(), on: vi.fn(), off: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/stream.js', () => ({ useStream: () => ({ on: mocks.on, off: mocks.off }) }));
vi.mock('@/os.js', () => ({ popup: vi.fn() }));
vi.mock('@/utility/open-app-settings.js', () => ({ openAppSettings: vi.fn() }));
vi.mock('@/components/MkEarthquakeSettings.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkEarthquakeTicker.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkPagination.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkNote.vue', () => ({ default: { render: () => null } }));
vi.mock('@/utility/paginator.js', () => ({ Paginator: class { reload = vi.fn(); } }));
vi.mock('@/preferences.js', () => ({ prefer: { r: {}, s: {} } }));

let visibility = 'visible';
let app: ReturnType<typeof createApp> | undefined;

async function setVisibility(value: 'visible' | 'hidden') {
	visibility = value;
	window.document.dispatchEvent(new Event('visibilitychange'));
	await vi.advanceTimersByTimeAsync(0);
}

async function mount(component: Component) {
	const shown = ref(true);
	app = createApp({ render: () => h(KeepAlive, null, { default: () => shown.value ? h(component) : h({ render: () => null }) }) });
	app.config.warnHandler = () => {};
	app.directive('tooltip', {});
	app.mount(window.document.createElement('div'));
	await vi.advanceTimersByTimeAsync(0);
	return shown;
}

const count = (endpoint: string) => mocks.api.mock.calls.filter(([name]) => name === endpoint).length;

beforeEach(() => {
	vi.useFakeTimers();
	visibility = 'visible';
	Object.defineProperty(window.document, 'visibilityState', { configurable: true, get: () => visibility });
	mocks.api.mockImplementation(async (name: string) => name === 'notes/trending/check-new' ? { topNoteIds: [], newCount: 0 } : []);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	Reflect.deleteProperty(window.document, 'visibilityState');
	vi.resetAllMocks();
	vi.useRealTimers();
});

describe('表示のための定期取得', () => {
	test('地震の列は、見えている間は設定の間隔のまま。隠れている間は取らず、戻ったらすぐ 1 回取る。知らせは受け続ける', async () => {
		await mount(MkEarthquakeColumn);
		expect(count('hata/earthquake/history')).toBe(1);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(count('hata/earthquake/history')).toBe(7);
		await setVisibility('hidden');
		await vi.advanceTimersByTimeAsync(60 * 60_000);
		expect(count('hata/earthquake/history')).toBe(7);
		expect(count('hata/earthquake/tsunami')).toBe(7);
		expect(mocks.on).toHaveBeenCalledWith('earthquakeEvent', expect.any(Function));
		expect(mocks.off).not.toHaveBeenCalled();
		await setVisibility('visible');
		expect(count('hata/earthquake/history')).toBe(8);
	});

	test('地震の列は、ほかのページにいる間は取らず、戻ったらすぐ取り直す', async () => {
		const shown = await mount(MkEarthquakeColumn);
		shown.value = false;
		await nextTick();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(count('hata/earthquake/history')).toBe(1);
		expect(mocks.off).not.toHaveBeenCalled();
		shown.value = true;
		await vi.advanceTimersByTimeAsync(0);
		expect(count('hata/earthquake/history')).toBe(2);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(count('hata/earthquake/history')).toBe(3);
	});

	test('トレンドは、隠れている間は確かめず、戻ったら続ける。準備の間に閉じたら始めない', async () => {
		await mount(MkTrendingTimeline);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(count('notes/trending/check-new')).toBe(3);
		await setVisibility('hidden');
		await vi.advanceTimersByTimeAsync(60 * 60_000);
		expect(count('notes/trending/check-new')).toBe(3);
		await setVisibility('visible');
		expect(count('notes/trending/check-new')).toBe(4);
		app!.unmount();
		app = undefined;
		mocks.api.mockClear();

		let ready!: (value: unknown) => void;
		mocks.api.mockImplementationOnce(() => new Promise(resolve => { ready = resolve; }));
		await mount(MkTrendingTimeline);
		app!.unmount();
		app = undefined;
		ready({ topNoteIds: [], newCount: 0 });
		await vi.advanceTimersByTimeAsync(5 * 60_000);
		expect(count('notes/trending/check-new')).toBe(1);
	});

	test.each([
		'components/MkEarthquakeColumn.vue', 'pages/earthquake.vue', 'widgets/WidgetEarthquake.vue', 'components/MkTrendingTimeline.vue',
		'ui/_common_/hatasaba-deck.vue', 'components/hataskey3/Hk3RightPane.vue',
	])('%s の定期取得は、隠れている間に止まる仕組みを使う', path => {
		const source = readFileSync(`${process.cwd()}/src/${path}`, 'utf8');
		expect(source).toMatch(/createVisibilityAwareInterval\(|useInterval\(/);
		expect(source).not.toMatch(/\bsetInterval\(/);
	});
});
