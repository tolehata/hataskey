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
// 以前の道筋の表は settings/legacy-paths.test.ts で試す。ここでは /settings/profile だけを読み替える
vi.mock('@/settings/legacy-paths.js', () => ({ legacyHubPath: (path: string) => path === '/settings/profile' ? '/settings/account/profile' : null }));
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

function routerAt(path: string): Router {
	const empty = { render: () => null };
	return new Nirax([{ path: '/settings', component: empty, children: [{ path: '/profile', component: empty }, { path: '/drive', component: empty }, { path: '/:category/:page', component: empty }, { path: '/', component: empty }] }, { path: '/notes', component: empty }], path, true, empty) as unknown as Router;
}

function mountAt(router: Router): HTMLElement {
	const app = createApp({ render: () => h(Entry, null, { previous: () => h('p', '以前の画面') }) });
	app.provide(DI.router, router);
	const root = window.document.createElement('div');
	app.mount(root);
	onTestFinished(() => app.unmount());
	return root;
}

test('以前の道筋は、新しい画面の場所に置き換えて開く（履歴に残さない）', async () => {
	const router = routerAt('/settings/profile');
	const replaced = vi.spyOn(router, 'replaceByPath');
	const root = mountAt(router);
	await nextTick();
	expect(replaced).toHaveBeenCalledWith('/settings/account/profile');
	expect(router.getCurrentFullPath()).toBe('/settings/account/profile');
	expect(root.textContent).toBe('新しい画面');

	// 開いている間に以前の道筋へ移っても
	router.pushByPath('/notes');
	router.pushByPath('/settings/profile');
	await nextTick();
	expect(router.getCurrentFullPath()).toBe('/settings/account/profile');
	expect(root.textContent).toBe('新しい画面');
});

test('以前の設定画面を選んだ端末では、以前の道筋を読み替えない', async () => {
	window.localStorage.setItem('settingsPrevious', 'true');
	onTestFinished(() => window.localStorage.removeItem('settingsPrevious'));
	const router = routerAt('/settings/drive');
	const replaced = vi.spyOn(router, 'replaceByPath');
	mountAt(router);
	router.pushByPath('/settings/profile');
	await nextTick();
	expect(replaced).not.toHaveBeenCalled();
	expect(router.getCurrentFullPath()).toBe('/settings/profile');
});

test('開いている間に以前の道筋へ移ると、移ったあとで置き換える。後の受け手にも、履歴にも新しい場所が最後に届く', async () => {
	const router = routerAt('/settings/drive');
	mountAt(router);
	// 設定画面（index.vue）のように、入口より後に登録された受け手
	const seen: string[] = [];
	router.useListener('change', ({ fullPath }) => { seen.push(fullPath); });
	const history: string[] = [];
	router.useListener('push', ({ fullPath }) => { history.push(`push ${fullPath}`); });
	router.useListener('replace', ({ fullPath }) => { history.push(`replace ${fullPath}`); });
	router.pushByPath('/settings/profile');
	await nextTick();
	expect(router.getCurrentFullPath()).toBe('/settings/account/profile');
	expect(seen.at(-1)).toBe('/settings/account/profile');
	// 移る前の項目を書き換えず、移った先を置き換える
	expect(history).toEqual(['push /settings/profile', 'replace /settings/account/profile']);
});
