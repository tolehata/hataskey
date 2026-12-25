/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent } from 'vue';
import { preloadPage, registerPageLoader, registerPageRoutes, schedulePagePreload } from './page-preload.js';
import type { RouteDef } from '@/lib/nirax.js';

const loaded = vi.hoisted(() => new Set<string>());
const stub = vi.hoisted(() => (name: string) => { loaded.add(name); return { __esModule: true, default: { render: () => null } }; });
vi.mock('@/pages/settings-hub/entry.vue', () => stub('settings-hub'));
vi.mock('@/pages/settings-redesign/gateway.vue', () => stub('gateway'));
vi.mock('@/pages/settings/profile.vue', () => stub('settings-profile'));
vi.mock('@/pages/user/index.vue', () => stub('user'));
vi.mock('@/pages/user/home.vue', () => stub('user-home'));
vi.mock('@/pages/user/index.timeline.vue', () => stub('user-timeline'));
vi.mock('@/pages/hatagoes.vue', () => stub('hatagoes'));
vi.mock('@/pages/hatask.vue', () => stub('hatask'));
vi.mock('@/pages/hatady.vue', () => stub('hatady'));
vi.mock('@/pages/timeline.vue', () => stub('timeline'));
vi.mock('@/pages/_loading_.vue', () => stub('loading'));
vi.mock('@/pages/_error_.vue', () => stub('error'));
vi.mock('@/i.js', () => ({ $i: null, iAmAdmin: false, iAmModerator: false }));
vi.mock('@/utility/active-ui.js', () => ({ activeUi: 'simple' }));

function route(path: string, loader: () => Promise<unknown>, children?: RouteDef[]): RouteDef {
	const component = defineComponent({ render: () => null });
	registerPageLoader(component, loader);
	return { path, component, ...(children ? { children } : {}) };
}

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

describe('押した時点の先読み', () => {
	test('道筋の部品を 1 度だけ読む', async () => {
		const note = vi.fn(async () => ({}));
		const other = vi.fn(async () => ({}));
		registerPageRoutes([route('/', other), route('/notes/:noteId', note)]);
		preloadPage('/notes/a?x=1#y');
		preloadPage('/notes/b');
		await flush();
		preloadPage('/notes/a');
		await flush();
		expect(note).toHaveBeenCalledTimes(1);
		expect(other).not.toHaveBeenCalled();
	});

	test('入れ子のページは親と子を並べて読み、移し先のある道筋は移した先を読む', async () => {
		const parent = vi.fn(async () => ({}));
		const child = vi.fn(async () => ({}));
		const loop = vi.fn(async () => ({}));
		registerPageRoutes([
			route('/', async () => ({})),
			route('/admin', parent, [route('/overview', child), { path: '/old', redirect: () => '/admin/overview' }]),
			{ path: '/from', redirect: '/admin/old' },
			{ path: '/loop', redirect: '/loop' },
			route('/unused', loop),
		]);
		preloadPage('/from');
		await flush();
		expect(parent).toHaveBeenCalledTimes(1);
		expect(child).toHaveBeenCalledTimes(1);
		expect(() => preloadPage('/loop')).not.toThrow();
	});

	test('例外も未処理の失敗も出さず、失敗した物は次に押したときにもう一度試す', async () => {
		const unhandled = vi.fn();
		process.on('unhandledRejection', unhandled);
		try {
			const flaky = vi.fn(async () => ({})).mockRejectedValueOnce(new Error('offline'));
			const broken = vi.fn(() => { throw new Error('sync'); });
			registerPageRoutes([route('/', async () => ({})), route('/flaky', flaky), route('/broken', broken), { path: '/bad', redirect: () => { throw new Error('redirect'); } }]);
			for (const path of ['/flaky', '/broken', '/bad', '/missing', '', '//', '/%E0%A4%A']) expect(() => preloadPage(path)).not.toThrow();
			await flush();
			preloadPage('/flaky');
			await flush();
			preloadPage('/flaky');
			await flush();
			expect(flaky).toHaveBeenCalledTimes(2);
			await new Promise(resolve => { window.setTimeout(resolve, 0); });
			expect(unhandled).not.toHaveBeenCalled();
		} finally {
			process.off('unhandledRejection', unhandled);
		}
	});

	test('最後の受け皿の道筋（アプリの外）は読まない', async () => {
		const outside = vi.fn(async () => ({}));
		registerPageRoutes([route('/', async () => ({})), route('/:(*)', outside)]);
		preloadPage('/somewhere/else');
		await flush();
		expect(outside).not.toHaveBeenCalled();
	});
});

describe('本物のルートの表', () => {
	beforeEach(async () => {
		const { ROUTE_DEF } = await import('@/router.definition.js');
		registerPageRoutes(ROUTE_DEF);
		loaded.clear();
	});

	test('設定は新しい設定画面の中身まで、Hatask は殻と中の画面、プロフィールは概要と投稿一覧まで並べて読む', async () => {
		preloadPage('/settings/profile');
		await vi.waitFor(() => expect([...loaded].sort()).toEqual(['gateway', 'settings-hub']));

		loaded.clear();
		preloadPage('/hatask?tab=mood');
		await vi.waitFor(() => expect([...loaded].sort()).toEqual(['hatagoes', 'hatask']));

		loaded.clear();
		preloadPage('/hatask?view=%2Fhatady%3Ftab%3Dlog');
		await vi.waitFor(() => expect([...loaded]).toEqual(['hatady']));

		loaded.clear();
		preloadPage('/@alice/notes');
		await vi.waitFor(() => expect([...loaded]).toEqual(['user']));
		preloadPage('/@alice');
		await vi.waitFor(() => expect([...loaded].sort()).toEqual(['user', 'user-home', 'user-timeline']));
	});

	test('先読みと表示で読み込みは 1 度だけ。失敗した読み込みは、表示するときにやり直す', async () => {
		const { page } = await import('@/router.definition.js');
		const loader = vi.fn(async () => defineComponent({ template: '<p data-page></p>' })).mockRejectedValueOnce(new Error('offline'));
		const component = page(loader);
		registerPageRoutes([{ path: '/', component }]);
		preloadPage('/');
		await flush();
		preloadPage('/');
		await flush();
		expect(loader).toHaveBeenCalledTimes(2);

		const target = window.document.createElement('div');
		const app = createApp(component);
		app.mount(target);
		await vi.waitFor(() => expect(target.querySelector('[data-page]')).not.toBeNull());
		expect(loader).toHaveBeenCalledTimes(2);
		app.unmount();
	});
});

describe('手すきの先読み', () => {
	const pages = { notifications: vi.fn(async () => ({})), note: vi.fn(async () => ({})), user: vi.fn(async () => ({})), settings: vi.fn(async () => ({})) };
	const count = () => Object.values(pages).reduce((sum, loader) => sum + loader.mock.calls.length, 0);
	let connection: { saveData?: boolean; effectiveType?: string } | undefined;
	let hidden = false;
	let cancel: () => void = () => {};

	beforeEach(() => {
		vi.useFakeTimers();
		connection = undefined;
		hidden = false;
		// 読み終えた印は loader ごとなので、毎回新しい関数にする
		for (const key of Object.keys(pages) as (keyof typeof pages)[]) pages[key] = vi.fn(async () => ({}));
		registerPageRoutes([route('/', async () => ({})), route('/my/notifications', pages.notifications), route('/notes/:noteId', pages.note), route('/@:acct', pages.user), route('/settings', pages.settings)]);
		Object.defineProperty(window.navigator, 'connection', { configurable: true, get: () => connection });
		Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
		Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => hidden });
		Object.defineProperty(window.document, 'readyState', { configurable: true, get: () => 'complete' });
		vi.stubGlobal('requestIdleCallback', (callback: () => void) => window.setTimeout(callback, 0));
		vi.stubGlobal('cancelIdleCallback', (id: number) => window.clearTimeout(id));
	});

	afterEach(() => {
		cancel();
		vi.unstubAllGlobals();
		vi.useRealTimers();
		for (const [target, key] of [[window.navigator, 'connection'], [window.navigator, 'onLine'], [window.document, 'hidden'], [window.document, 'readyState']] as const) Reflect.deleteProperty(target, key);
	});

	test('起動の直後は待ち、通知・投稿の詳細・プロフィールを 1 つずつ読む。設定は読まない', async () => {
		cancel = schedulePagePreload();
		await vi.advanceTimersByTimeAsync(3000);
		expect(count()).toBe(0);
		const seen: number[] = [];
		for (let i = 0; i < 100; i++) {
			await vi.advanceTimersByTimeAsync(200);
			if (seen.at(-1) !== count()) seen.push(count());
		}
		expect(seen).toEqual([0, 1, 2, 3]);
		expect(pages.notifications).toHaveBeenCalledTimes(1);
		expect(pages.note).toHaveBeenCalledTimes(1);
		expect(pages.user).toHaveBeenCalledTimes(1);
		expect(pages.settings).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});

	test.each([{ saveData: true }, { effectiveType: 'slow-2g' }, { effectiveType: '2g' }, { effectiveType: '3g' }])('回線の節約時（%o）は何もしない', async value => {
		connection = value;
		cancel = schedulePagePreload();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(count()).toBe(0);
	});

	test('途中で遅い回線に変わったら、残りをやめる', async () => {
		cancel = schedulePagePreload();
		await vi.advanceTimersByTimeAsync(6000);
		expect(count()).toBe(1);
		connection = { effectiveType: '3g' };
		await vi.advanceTimersByTimeAsync(60_000);
		expect(count()).toBe(1);
	});

	test.each(['scroll', 'wheel', 'touchmove', 'keydown', 'input', 'compositionupdate'])('操作（%s）が続く間は待ち、止まってから読む', async type => {
		cancel = schedulePagePreload();
		for (let i = 0; i < 40; i++) {
			await vi.advanceTimersByTimeAsync(500);
			window.document.body.dispatchEvent(new Event(type));
		}
		expect(count()).toBe(0);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(count()).toBe(3);
	});

	test('裏のタブでは読まず、表に戻ってから読む', async () => {
		hidden = true;
		cancel = schedulePagePreload();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(count()).toBe(0);
		hidden = false;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(count()).toBe(3);
	});

	test('取り消したら、残りを読まない', async () => {
		cancel = schedulePagePreload();
		await vi.advanceTimersByTimeAsync(6000);
		expect(count()).toBe(1);
		cancel();
		expect(() => cancel()).not.toThrow();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(count()).toBe(1);
		expect(vi.getTimerCount()).toBe(0);
	});

	test('requestIdleCallback が無いブラウザーでも読む', async () => {
		vi.stubGlobal('requestIdleCallback', undefined);
		cancel = schedulePagePreload();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(count()).toBe(3);
	});
});
