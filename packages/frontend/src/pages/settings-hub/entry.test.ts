/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, inject, nextTick } from 'vue';
import { expect, onTestFinished, test, vi } from 'vitest';
import type { Router } from '@/router.js';

vi.mock('./index.vue', () => ({ default: { template: '<p>新しい画面</p>' } }));
vi.mock('./hub-route.js', () => ({
	HUB_HOME: '/settings',
	isHubPath: (path: string) => path.startsWith('/settings'),
	isPreviousSettingsPath: (path: string) => path === '/settings/drive',
}));
vi.mock('@/router.js', async () => {
	const { DI } = await import('@/di.js');
	return { useRouter: () => inject(DI.router) };
});

const { default: Entry } = await import('./entry.vue');
const { DI } = await import('@/di.js');
const { Nirax } = await import('@/lib/nirax.js');

test('まだ移していない設定では以前の画面を出し、切り替えるボタンで新しい画面のホームへ移る', async () => {
	const empty = { render: () => null };
	const router = new Nirax([{ path: '/settings', component: empty, children: [{ path: '/drive', component: empty }, { path: '/', component: empty }] }, { path: '/notes', component: empty }], '/settings/drive', true, empty) as unknown as Router;
	const Previous = defineComponent({
		setup: () => ({ open: inject<() => void>('openSettingsHub') }),
		template: '<button type="button" @click="open">以前の画面</button>',
	});
	const app = createApp({ render: () => h(Entry, null, { previous: () => h(Previous) }) });
	app.provide(DI.router, router);
	const root = window.document.createElement('div');
	app.mount(root);
	onTestFinished(() => app.unmount());
	expect(root.textContent).toBe('以前の画面');

	// 外へ移っても、隠れている画面は描き直さない
	router.pushByPath('/notes');
	await nextTick();
	expect(root.textContent).toBe('以前の画面');
	router.pushByPath('/settings/drive');
	await nextTick();

	await new Promise(resolve => window.setTimeout(resolve, 3));
	root.querySelector('button')!.click();
	await nextTick();
	expect(router.getCurrentFullPath()).toBe('/settings');
	expect(root.textContent).toBe('新しい画面');
	router.pushByPath('/settings/drive');
	await nextTick();
	expect(root.textContent).toBe('以前の画面');
});
