/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, inject, provide } from 'vue';
import type { App } from 'vue';

const mocks = vi.hoisted(() => ({ main: { push: vi.fn(), pushByPath: vi.fn(), resolve: vi.fn(() => 'resolved'), currentRoute: { value: 'here' } } }));
vi.mock('@/router.js', async () => {
	const { inject: use } = await import('vue');
	const { DI } = await import('@/di.js');
	return { mainRouter: mocks.main, useRouter: () => use(DI.router, null) ?? mocks.main };
});

const { DI } = await import('@/di.js');
const { definePage, provideMetadataReceiver } = await import('@/page.js');
const { keepPanelTitle, providePanelRoutes } = await import('./panel-router.js');

let app: App | undefined;
afterEach(() => {
	app?.unmount();
	app = undefined;
	vi.clearAllMocks();
});

/** 以前の画面の部品の代わり。ルーターを受け取り、definePage で見出しを出す */
function mount(setupPanel: () => void, outer: Record<string, unknown> | null, receiver = vi.fn()) {
	let router: any;
	const Old = defineComponent({
		setup() {
			router = inject(DI.router, null);
			definePage(() => ({ title: 'Plugins', icon: 'ti ti-plug' }));
			return () => h('p');
		},
	});
	const Panel = defineComponent({ setup() { setupPanel(); return () => h(Old); } });
	app = createApp(defineComponent({
		setup() {
			if (outer != null) provide(DI.router, outer as never);
			provideMetadataReceiver(receiver);
			return () => h(Panel);
		},
	}));
	app.mount(window.document.createElement('div'));
	return { router, receiver };
}

describe('providePanelRoutes', () => {
	test('決めた道筋への移動は、パネルの中で受ける。? のあとは見ない', () => {
		const handle = vi.fn();
		const outer = { push: vi.fn(), pushByPath: vi.fn() };
		const { router } = mount(() => providePanelRoutes({ '/settings/plugin/install': handle }), outer);
		router.push('/settings/plugin/install?code=1');
		router.pushByPath('/settings/plugin/install');
		expect(handle).toHaveBeenCalledTimes(2);
		expect(outer.push).not.toHaveBeenCalled();
		expect(outer.pushByPath).not.toHaveBeenCalled();
	});

	test('ほかの道筋は、設定を開いている所のルーターへそのまま渡す。ほかの関数と値も同じ', () => {
		const outer = { push: vi.fn(), pushByPath: vi.fn(), resolve: vi.fn(() => 'r'), currentRoute: { value: 'cur' } };
		const { router } = mount(() => providePanelRoutes({ '/settings/plugin': vi.fn() }), outer);
		router.push('/settings/plugin/install', 'forcePage');
		router.pushByPath('/about');
		expect(outer.push).toHaveBeenCalledWith('/settings/plugin/install', 'forcePage');
		expect(outer.pushByPath).toHaveBeenCalledWith('/about');
		expect(router.resolve('/x')).toBe('r');
		expect(router.currentRoute.value).toBe('cur');
	});

	test('ルーターが渡されていなければ、本体のルーターへ渡す', () => {
		const { router } = mount(() => providePanelRoutes({}), null);
		router.push('/about');
		expect(mocks.main.push).toHaveBeenCalledWith('/about');
	});
});

describe('keepPanelTitle', () => {
	test('差し込んだ部品の definePage は、ウィンドウの見出しに届かない', () => {
		const { receiver } = mount(() => keepPanelTitle(), null);
		expect(receiver).not.toHaveBeenCalled();
	});

	test('受けて捨てなければ届く（試しの確かめ）', () => {
		const { receiver } = mount(() => {}, null);
		expect(receiver).toHaveBeenCalled();
	});
});
