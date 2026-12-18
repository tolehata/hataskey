/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp } from 'vue';
import type { RouteDef } from '@/lib/nirax.js';
import type { PreferencesManager } from '@/preferences/manager.js';
import type { Router } from '@/router.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

// ページの中の切り替え（外部アカウント連携の Misskey・コンカレント）と、ページのタブの列。枠とルーターは本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), toast: vi.fn(), actions: vi.fn(), confirm: vi.fn(), select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all', enableConcrntSignin: true } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: {} }), iAmAdmin: true }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: async (endpoint: string) => {
	if (endpoint === 'i/registry/keys') return [];
	throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' });
} }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('@/utility/concrnt/runtime.js', async () => ({
	concrntState: (await import('vue')).reactive({ busy: false, status: 'connected', error: '', connection: null as object | null, settings: { enabled: true, notifications: true, popups: true } }),
	initializeConcrnt: vi.fn(async () => undefined),
	updateConcrntSettings: vi.fn(async () => undefined),
	recheckConcrnt: vi.fn(async () => undefined),
	clearConcrntCache: vi.fn(),
}));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('./scenes/index.js', () => ({ scenes: new Proxy({}, { get: () => ({ load: async () => ({ default: { render: () => null } }) }) }) }));
vi.mock('@/pages/settings-hub/panels/ConcrntPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/settings-hub/panels/ConcrntSigninPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('@/router.js', async () => {
	const { inject } = await import('vue');
	const { DI } = await import('@/di.js');
	return { mainRouter: {}, useRouter: () => inject(DI.router) };
});

const { DI } = await import('@/di.js');
const { Nirax } = await import('@/lib/nirax.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { concrntState } = await import('@/utility/concrnt/runtime.js');
const { default: Hub } = await import('./index.vue');

const empty = { render: () => null };
const routes: RouteDef[] = [
	{ path: '/settings', component: empty, children: [{ path: '/:category/:page', component: empty }, { path: '/:category', component: empty }, { path: '/', component: empty }] },
];
let prefer: PreferencesManager;
let router: Router;
let root: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
	holder.prefer = prefer = await createPreferFixture().boot();
	Object.assign(concrntState, { connection: null });
	Object.assign(concrntState.settings, { enabled: true });
	setActiveUi('simple');
});
afterEach(() => {
	unmount();
	unmount = () => {};
	setActiveUi(undefined);
	vi.restoreAllMocks();
});

const settle = () => new Promise(resolve => window.setTimeout(resolve, 8));

async function mount(path: string): Promise<void> {
	router = new Nirax(routes, path, true, empty) as unknown as Router;
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp(Hub);
	app.provide(DI.router, router);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await settle();
}

const pageTabs = () => [...root.querySelectorAll<HTMLButtonElement>('[data-hub-pages] button')];
const currentPage = () => root.querySelector('[data-hub-pages] [aria-current="page"]')?.textContent!.trim();
const tabs = () => [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const tab = (value: string) => tabs().find(el => el.dataset.tab === value)!;
const selected = () => tabs().filter(el => el.getAttribute('aria-selected') === 'true').map(el => el.dataset.tab);
const keys = () => [...root.querySelectorAll<HTMLElement>('main [data-setting]')].map(el => el.dataset.setting);

describe('外部アカウント連携のページ', () => {
	test.each(['/settings/link', '/settings/link/external', '/settings/link/hata'])('%s を開くと、先頭の「外部アカウント連携」が出る', async path => {
		await mount(path);
		expect(pageTabs().map(el => el.textContent!.trim())).toEqual(['外部アカウント連携', 'アプリと API', 'プラグインと開発者向け']);
		expect(currentPage()).toBe('外部アカウント連携');
		expect(selected()).toEqual(['misskey']);
	});

	test('選んでいる側の項目だけが出る', async () => {
		await mount('/settings/link');
		expect(keys()).toEqual(['extHost', 'extOn', 'extHome', 'extLocal', 'extEmoji', 'extNotify', 'extUnlink']);
		tab('concrnt').click();
		await settle();
		expect(selected()).toEqual(['concrnt']);
		expect(keys()).toEqual(['ccProfile', 'concrntSignin']);
		const panel = root.querySelector<HTMLElement>('[role="tabpanel"]')!;
		expect(tab('concrnt').getAttribute('aria-controls')).toBe(panel.id);
		expect(panel.getAttribute('aria-labelledby')).toBe(tab('concrnt').id);
	});

	test('矢印キーで切り替わり、Tab で止まるのは選んでいる側だけ', async () => {
		await mount('/settings/link');
		expect(tabs().map(el => el.tabIndex)).toEqual([0, -1]);
		tab('misskey').focus();
		tab('misskey').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
		await settle();
		expect(selected()).toEqual(['concrnt']);
		expect(window.document.activeElement).toBe(tab('concrnt'));
		expect(tabs().map(el => el.tabIndex)).toEqual([-1, 0]);
	});

	test('連携の状態を、それぞれに出す', async () => {
		await mount('/settings/link');
		expect(tabs().map(el => el.textContent)).toEqual(['Misskey未連携', 'コンカレント未連携']);
		await prefer.commit('external.token', 'tok');
		await prefer.commit('external.userId', 'u1');
		await prefer.commit('external.enabled', true);
		concrntState.connection = { domain: 'concrnt.example', ccid: 'cc1', ckid: 'ck1' } as never;
		await settle();
		expect(tabs().map(el => el.textContent)).toEqual(['Misskey連携中', 'コンカレント連携中']);
		await prefer.commit('external.enabled', false);
		concrntState.settings.enabled = false;
		await settle();
		expect(tabs().map(el => el.textContent)).toEqual(['Misskey一時停止中', 'コンカレント一時停止中']);
	});

	test('検索や URL でコンカレントの項目を示すと、コンカレントに切り替わる', async () => {
		await mount('/settings/link');
		router.pushByPath('/settings/link/external?focusSetting=ccProfile', 'forcePage');
		await settle();
		expect(selected()).toEqual(['concrnt']);
		expect(window.document.activeElement?.closest<HTMLElement>('[data-setting]')?.dataset.setting).toBe('ccProfile');
		router.pushByPath('/settings/link/external?focusSetting=extHost', 'forcePage');
		await settle();
		expect(selected()).toEqual(['misskey']);
	});

	test.each(['ccProfile', 'concrntSignin'])('%s のパネルを直接開いて戻ると、コンカレントの側に戻る', async key => {
		await mount(`/settings/link/external?open=${key}`);
		expect(root.querySelector('[data-hub-panel]')).not.toBeNull();
		root.querySelector<HTMLButtonElement>('[data-hub-panel] button[aria-label="戻る"]')!.click();
		await settle();
		expect(selected()).toEqual(['concrnt']);
		expect(keys()).toContain(key);
	});

	test('ほかのページから進んで来たときは、Misskey から見せる', async () => {
		await mount('/settings/link');
		tab('concrnt').click();
		await settle();
		pageTabs()[1].click();
		await settle();
		expect(tabs()).toEqual([]);
		pageTabs()[0].click();
		await settle();
		expect(selected()).toEqual(['misskey']);
	});

	test('別の側を見ていたときのスクロールの位置は、使わない', async () => {
		await mount('/settings/link/external');
		tab('concrnt').click();
		await settle();
		root.querySelector('main')!.scrollTop = 200;
		pageTabs()[1].click();
		await settle();
		router.replaceByPath('/settings/link/external');
		await settle();
		expect(selected()).toEqual(['misskey']);
		expect(root.querySelector('main')!.scrollTop).toBe(0);
	});
});

describe('ページのタブの列', () => {
	const list = () => root.querySelector<HTMLElement>('[data-hub-pages]')!;
	const more = () => ['moreBefore', 'moreAfter'].filter(name => name in list().dataset);

	async function scrollTo(left: number, { content = 600, width = 390 } = {}): Promise<void> {
		Object.defineProperties(list(), { scrollWidth: { configurable: true, value: content }, clientWidth: { configurable: true, value: width } });
		list().scrollLeft = left;
		list().dispatchEvent(new Event('scroll'));
		await settle();
	}

	test.each(['/settings/link', '/settings/timeline'])('%s：表示しきれていない側にだけ、続きの印が付く', async path => {
		await mount(path);
		await scrollTo(0);
		expect(more()).toEqual(['moreAfter']);
		await scrollTo(100);
		expect(more()).toEqual(['moreBefore', 'moreAfter']);
		// 拡大していると、端まで送っても 1px に満たない端数が残る
		await scrollTo(209.6);
		expect(more()).toEqual(['moreBefore']);
	});

	test('全部見えていれば、印は付かない', async () => {
		await mount('/settings/link');
		await scrollTo(0, { content: 390 });
		expect(more()).toEqual([]);
	});
});
