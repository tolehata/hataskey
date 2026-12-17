/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp } from 'vue';
import type { RouteDef } from '@/lib/nirax.js';
import type { Router } from '@/router.js';

const holder = vi.hoisted(() => ({ mainRouter: null as unknown }));
const actions = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ size: null as unknown as { value: number }, serverSaving: null as unknown as { value: boolean }, discard: vi.fn() }));

vi.mock('@/os.js', () => ({ actions }));
vi.mock('@/router.js', () => ({ get mainRouter() { return holder.mainRouter; } }));
vi.mock('./hub-route.js', () => ({
	isHubPath: (path: string) => path.startsWith('/settings'),
	isPreviousSettingsPath: (path: string) => path.startsWith('/settings/old'),
}));
vi.mock('@/settings/staged.js', async () => {
	const { ref } = await import('vue');
	const size = state.size = ref(0);
	return { staged: { size, discard: state.discard } };
});
vi.mock('@/settings/server-stores.js', async () => {
	const { ref } = await import('vue');
	return { serverSaving: state.serverSaving = ref(false) };
});

const { Nirax } = await import('@/lib/nirax.js');
const { useStagedLeave } = await import('./use-staged-leave.js');

const empty = { render: () => null };
const routes: RouteDef[] = [{ path: '/', component: empty }, { path: '/notes', component: empty }, { path: '/settings', component: empty, children: [{ path: '/:page', component: empty }, { path: '/', component: empty }] }];
const apply = vi.fn<() => Promise<boolean>>();
let router: Router;
let unmount = () => {};

beforeEach(() => {
	state.size.value = 0;
	state.serverSaving.value = false;
	state.discard.mockReset().mockImplementation(() => { state.size.value = 0; });
	actions.mockReset().mockResolvedValue({ canceled: true });
	apply.mockReset().mockImplementation(async () => {
		state.size.value = 0;
		return true;
	});
});
afterEach(() => {
	unmount();
	unmount = () => {};
	window.history.replaceState(null, '', '/');
});

/** isMain が false なら、ウィンドウの中のルーター */
function mount({ isMain = true } = {}): void {
	router = new Nirax(routes, '/settings/account', true, empty) as unknown as Router;
	holder.mainRouter = isMain ? router : {};
	const app = createApp({ setup() { useStagedLeave(router, apply); return () => null; } });
	app.mount(window.document.createElement('div'));
	unmount = () => app.unmount();
	window.history.replaceState(null, '', isMain ? '/settings/account' : '/notes');
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));
const here = () => router.getCurrentFullPath();

async function go(path: string): Promise<void> {
	router.pushByPath(path, 'forcePage');
	await settle();
}

describe('設定の外へ移るとき', () => {
	test('ためた変更が無ければ聞かない', async () => {
		mount();
		await go('/');
		expect(here()).toBe('/');
		expect(actions).not.toHaveBeenCalled();
	});

	test('キャンセルなら場所は変わらず、ためたまま残る', async () => {
		mount();
		state.size.value = 2;
		await go('/');
		expect(actions).toHaveBeenCalledTimes(1);
		expect(actions.mock.lastCall![0].actions.map((a: { value: string }) => a.value)).toEqual(['apply', 'discard', 'cancel']);
		expect(here()).toBe('/settings/account');
		actions.mockResolvedValue({ canceled: false, result: 'cancel' });
		await go('/notes');
		expect(here()).toBe('/settings/account');
		expect(state.discard).not.toHaveBeenCalled();
		expect(apply).not.toHaveBeenCalled();
	});

	test('設定のほかのページへは聞かずに移る。まだ移していない設定へは聞く', async () => {
		mount();
		state.size.value = 1;
		await go('/settings/privacy');
		expect(here()).toBe('/settings/privacy');
		expect(actions).not.toHaveBeenCalled();
		await go('/settings/old');
		expect(actions).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/privacy');
	});

	test('「破棄」なら、捨てて移る', async () => {
		mount();
		state.size.value = 1;
		actions.mockResolvedValue({ canceled: false, result: 'discard' });
		await go('/notes');
		expect(state.discard).toHaveBeenCalledTimes(1);
		expect(apply).not.toHaveBeenCalled();
		expect(here()).toBe('/notes');
	});

	test('「反映」なら、できてから移る。失敗したら移らない', async () => {
		mount();
		state.size.value = 1;
		actions.mockResolvedValue({ canceled: false, result: 'apply' });
		apply.mockResolvedValueOnce(false);
		await go('/notes');
		expect(here()).toBe('/settings/account');
		await go('/notes');
		expect(apply).toHaveBeenCalledTimes(2);
		expect(here()).toBe('/notes');
	});

	test('画面が消えたら、もう止めない', async () => {
		mount();
		state.size.value = 1;
		unmount();
		await go('/notes');
		expect(here()).toBe('/notes');
		expect(actions).not.toHaveBeenCalled();
	});
});

describe('ブラウザーの操作', () => {
	/** 「戻る」。アドレスが先に変わり、popstate が届く */
	function back(path: string): boolean {
		window.history.replaceState(null, '', path);
		const received = vi.fn();
		window.addEventListener('popstate', received);
		window.dispatchEvent(new PopStateEvent('popstate'));
		window.removeEventListener('popstate', received);
		return received.mock.calls.length > 0;
	}

	function close(): boolean {
		const ev = new Event('beforeunload', { cancelable: true });
		window.dispatchEvent(ev);
		return ev.defaultPrevented;
	}

	test('本体では、「戻る」で外へ出るのを止めて聞き、アドレスも戻す', async () => {
		mount();
		state.size.value = 1;
		expect(back('/settings/privacy')).toBe(true);
		expect(back('/notes')).toBe(false);
		await settle();
		expect(actions).toHaveBeenCalledTimes(1);
		expect(window.location.pathname).toBe('/settings/account');
	});

	test('ウィンドウの中では popstate を止めない。閉じる操作も見ない', async () => {
		mount({ isMain: false });
		state.size.value = 1;
		expect(back('/')).toBe(true);
		expect(back('/settings/old')).toBe(true);
		await settle();
		expect(actions).not.toHaveBeenCalled();
		expect(window.location.pathname).toBe('/settings/old');
		expect(close()).toBe(false);
		// ウィンドウの中の移りでは聞く
		await go('/notes');
		expect(actions).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/account');
	});

	test('本体を閉じるときは、ためた変更があるか、保存が終わっていなければ、確認を出す', () => {
		mount();
		expect(close()).toBe(false);
		state.size.value = 1;
		expect(close()).toBe(true);
		state.size.value = 0;
		state.serverSaving.value = true;
		expect(close()).toBe(true);
	});
});
