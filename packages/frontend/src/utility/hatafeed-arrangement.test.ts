/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { hataFeedAdminCompact, hataFeedHomeArrangement, hataFeedIssuesCompact, useHataFeedWidth } from './hatafeed-arrangement.js';

afterEach(() => { vi.unstubAllGlobals(); window.document.body.innerHTML = ''; });

describe('HataFeed arrangement by width', () => {
	test('ホーム：1200px 以上は PC、600px 以上はデッキの窓の2列、それより狭いと1列。幅が分からないあいだは PC', () => {
		expect([0, 1440, 1200, 1199, 760, 600, 599, 300].map(hataFeedHomeArrangement)).toEqual(['wide', 'wide', 'wide', 'compact', 'compact', 'compact', 'single', 'single']);
	});

	test('イシュー：960px 未満は一覧か詳細のどちらか一方', () => {
		expect([0, 1440, 960, 959, 760].map(hataFeedIssuesCompact)).toEqual([false, false, false, true, true]);
		expect([0, 1180, 1179].map(hataFeedAdminCompact)).toEqual([false, false, true]);
	});

	test('窓の大きさが変わると幅も変わり、隠れているあいだ（幅0）は変えない。外すと見張りをやめる', async () => {
		let resize = () => {};
		const disconnect = vi.fn();
		vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { resize = callback; } observe() {} unobserve() {} disconnect() { disconnect(); } });
		const target = window.document.createElement('div');
		window.document.body.append(target);
		let size = 760;
		const root = ref<HTMLElement | null>(null);
		let width!: Readonly<{ value: number }>;
		const app = createApp(defineComponent({ setup() {
			width = useHataFeedWidth(root);
			return () => h('div', { ref: element => { if (element) Object.defineProperty(element, 'clientWidth', { configurable: true, get: () => size }); root.value = element as HTMLElement | null; } });
		} }));
		app.mount(target);
		await nextTick();
		expect(width.value).toBe(760);
		size = 1280;
		resize();
		expect(width.value).toBe(1280);
		size = 0;
		resize();
		expect(width.value).toBe(1280);
		app.unmount();
		expect(disconnect).toHaveBeenCalledTimes(1);
	});
});
