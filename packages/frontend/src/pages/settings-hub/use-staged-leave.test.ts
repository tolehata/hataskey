/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createApp } from 'vue';
import type { RouteDef, RouterFlag } from '@/lib/nirax.js';
import type { Router } from '@/router.js';
import type { SettingDef } from '@/settings/types.js';
import { createAccountServer } from '@/settings/test-fixtures.js';

// ためる所と保存先は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ mainRouter: null as unknown, server: null as unknown }));
const actions = vi.hoisted(() => vi.fn());

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@/os.js', () => ({ actions }));
vi.mock('@/router.js', () => ({ get mainRouter() { return holder.mainRouter; } }));
vi.mock('./hub-route.js', () => ({
	isHubPath: (path: string) => path.startsWith('/settings'),
	isPreviousSettingsPath: (path: string) => path.startsWith('/settings/old'),
}));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: (data: object) => { Object.assign($i!, data); } };
});
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (...args: [string, object]) => (holder.server as ReturnType<typeof createAccountServer>).api(args[0], args[1] as Record<string, unknown>) }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());

const { Nirax } = await import('@/lib/nirax.js');
const { account, finishSaving } = await import('@/settings/server-stores.js');
const { staged } = await import('@/settings/staged.js');
const { useStagedLeave } = await import('./use-staged-leave.js');
const { addLeaveBlocker } = await import('./leave-blockers.js');
const { isPopstateHeld } = await import('@/utility/popstate-hold.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, unknown>;

const server = createAccountServer();
holder.server = server;
const initial = { isCat: false, isBot: false, lang: 'ja' };
const def = (key: 'isCat' | 'isBot'): SettingDef => ({ key, page: 'a/b', label: key, kind: 'switch', store: account(key), federated: { patch: (value: boolean) => ({ [key]: value }) } });
const isCat = def('isCat');
const isBot = def('isBot');

const empty = { render: () => null };
const routes: RouteDef[] = [{ path: '/', component: empty }, { path: '/notes', component: empty }, { path: '/settings', component: empty, children: [{ path: '/:page', component: empty }, { path: '/', component: empty }] }];
const apply = vi.fn(() => staged.apply());
let router: Router;
let unmount = () => {};

beforeEach(() => {
	Object.assign($i, initial);
	server.reset(initial);
	actions.mockReset().mockResolvedValue({ canceled: true });
	apply.mockClear();
});
afterEach(() => {
	unmount();
	unmount = () => {};
	staged.discard();
	window.history.replaceState(null, '', '/');
	vi.restoreAllMocks();
});

/** isMain が false なら、ウィンドウの中のルーター。navHook は、デッキが先に入れている関門 */
function mount({ isMain = true, navHook = null as Router['navHook'] } = {}): void {
	router = new Nirax(routes, '/settings/account', true, empty) as unknown as Router;
	router.navHook = navHook;
	holder.mainRouter = isMain ? router : {};
	const app = createApp({ setup() { useStagedLeave(router, apply); return () => null; } });
	app.mount(window.document.createElement('div'));
	unmount = () => app.unmount();
	window.history.replaceState(null, '', isMain ? '/settings/account' : '/notes');
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));
const here = () => router.getCurrentFullPath();
const muteErrors = () => vi.spyOn(console, 'error').mockImplementation(() => {});

async function go(path: string, flag: RouterFlag | null = 'forcePage'): Promise<void> {
	router.pushByPath(path, flag);
	await settle();
}

/** 「戻る」。アドレスが先に変わり、popstate が届く。Chrome と同じく、本体のルーター（router.ts）が先に受ける。止めなければ true */
function back(path: string): boolean {
	window.history.replaceState(null, '', path);
	if (holder.mainRouter === router && !isPopstateHeld(path)) router.replaceByPath(path);
	const received = vi.fn();
	window.addEventListener('popstate', received);
	window.dispatchEvent(new PopStateEvent('popstate'));
	window.removeEventListener('popstate', received);
	return received.mock.calls.length > 0;
}

/** 閉じる。確認を出せば true */
function close(): boolean {
	const ev = new Event('beforeunload', { cancelable: true });
	window.dispatchEvent(ev);
	return ev.defaultPrevented;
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
		staged.stage(isCat, true);
		await go('/');
		expect(actions).toHaveBeenCalledTimes(1);
		expect(actions.mock.lastCall![0].actions.map((a: { value: string }) => a.value)).toEqual(['apply', 'discard', 'cancel']);
		expect(here()).toBe('/settings/account');
		actions.mockResolvedValue({ canceled: false, result: 'cancel' });
		await go('/notes');
		expect(here()).toBe('/settings/account');
		expect(staged.size.value).toBe(1);
		expect(server.sent).toEqual([]);
	});

	test('設定のほかのページへは聞かずに移る。まだ移していない設定へは聞く', async () => {
		mount();
		staged.stage(isCat, true);
		await go('/settings/privacy');
		expect(here()).toBe('/settings/privacy');
		expect(actions).not.toHaveBeenCalled();
		await go('/settings/old');
		expect(actions).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/privacy');
	});

	test('「破棄」なら、捨てて移る', async () => {
		mount();
		staged.stage(isCat, true);
		actions.mockResolvedValue({ canceled: false, result: 'discard' });
		await go('/notes');
		expect(staged.size.value).toBe(0);
		expect(server.sent).toEqual([]);
		expect(here()).toBe('/notes');
	});

	test('「反映」なら、できてから移る。失敗したら移らない', async () => {
		muteErrors();
		mount();
		staged.stage(isCat, true);
		actions.mockResolvedValue({ canceled: false, result: 'apply' });
		const reply = server.defer();
		await go('/notes');
		reply.reject(new Error('offline'));
		await settle();
		expect(here()).toBe('/settings/account');
		await go('/notes');
		expect(apply).toHaveBeenCalledTimes(2);
		expect($i.isCat).toBe(true);
		expect(here()).toBe('/notes');
	});

	test('画面が消えたら、もう止めない', async () => {
		mount();
		staged.stage(isCat, true);
		unmount();
		await go('/notes');
		expect(here()).toBe('/notes');
		expect(actions).not.toHaveBeenCalled();
	});
});

describe('離れる前に聞く物（テーマの引き継ぎの途中など）', () => {
	test('その道筋へ移ると離れるなら聞き、続けるなら移らない。離れてよければ移る', async () => {
		mount();
		const confirm = vi.fn(async () => false);
		const remove = addLeaveBlocker({ leaves: path => path !== '/settings/look', confirm });
		onTestFinished(remove);
		await go('/settings/look');
		expect(here()).toBe('/settings/look');
		expect(confirm).not.toHaveBeenCalled();
		await go('/settings/privacy');
		expect(confirm).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/look');
		confirm.mockResolvedValue(true);
		await go('/notes');
		expect(here()).toBe('/notes');
		expect(actions).not.toHaveBeenCalled();
	});

	test('本体では「戻る」も止めて聞く', async () => {
		mount();
		const confirm = vi.fn(async () => false);
		onTestFinished(addLeaveBlocker({ leaves: () => true, confirm }));
		expect(back('/notes')).toBe(false);
		await settle();
		expect(confirm).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/account');
	});

	test('離れてよくても、ためた変更があれば続けて聞く', async () => {
		mount();
		staged.stage(isCat, true);
		const confirm = vi.fn(async () => true);
		onTestFinished(addLeaveBlocker({ leaves: () => true, confirm }));
		await go('/');
		expect(confirm).toHaveBeenCalledTimes(1);
		expect(actions).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/account');
	});

	test('外したら、もう聞かない', async () => {
		mount();
		const confirm = vi.fn(async () => false);
		addLeaveBlocker({ leaves: () => true, confirm })();
		await go('/notes');
		expect(here()).toBe('/notes');
		expect(confirm).not.toHaveBeenCalled();
	});
});

describe('反映の途中で移るとき', () => {
	test('聞かずに結果を待ち、できたら移る', async () => {
		mount();
		staged.stage(isCat, true);
		const reply = server.defer();
		staged.apply();
		await go('/notes');
		expect(here()).toBe('/settings/account');
		reply.resolve();
		await settle();
		expect(here()).toBe('/notes');
		expect(actions).not.toHaveBeenCalled();
		expect(server.sent).toHaveLength(1);
	});

	test('失敗したら、そこで聞く', async () => {
		muteErrors();
		mount();
		staged.stage(isCat, true);
		const reply = server.defer();
		staged.apply();
		await go('/notes');
		expect(actions).not.toHaveBeenCalled();
		reply.reject(new Error('offline'));
		await settle();
		expect(actions).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/account');
	});

	test.each([
		['別の項目を変えた', () => staged.stage(isBot, true)],
		['元の値へ戻した', () => staged.stage(isCat, false)],
	])('途中で%sなら、できても残りがあるので聞く', async (_, change) => {
		mount();
		staged.stage(isCat, true);
		const reply = server.defer();
		staged.apply();
		await settle();
		change();
		expect(close()).toBe(true);
		await go('/notes');
		expect(actions).not.toHaveBeenCalled();
		expect(here()).toBe('/settings/account');
		reply.resolve();
		await settle();
		expect(actions).toHaveBeenCalledTimes(1);
		expect(staged.size.value).toBe(1);
		expect(here()).toBe('/settings/account');
	});
});

describe('ブラウザーの操作', () => {
	test('本体では、「戻る」で外へ出るのを止めて聞き、アドレスも戻す', async () => {
		mount();
		staged.stage(isCat, true);
		expect(back('/settings/privacy')).toBe(true);
		expect(back('/notes')).toBe(false);
		await settle();
		expect(actions).toHaveBeenCalledTimes(1);
		expect([here(), window.location.pathname]).toEqual(['/settings/privacy', '/settings/privacy']);
		expect(staged.size.value).toBe(1);
	});

	test('ウィンドウの中では popstate を止めない', async () => {
		mount({ isMain: false });
		staged.stage(isCat, true);
		expect(back('/')).toBe(true);
		expect(back('/settings/old')).toBe(true);
		await settle();
		expect(actions).not.toHaveBeenCalled();
		expect(window.location.pathname).toBe('/settings/old');
		// ウィンドウの中の移りでは聞く
		await go('/notes');
		expect(actions).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/account');
	});

	test.each([true, false])('閉じるときは、ためた変更があるか、保存が終わっていなければ、確認を出す（本体 %s）', async isMain => {
		mount({ isMain });
		expect(close()).toBe(false);
		staged.stage(isCat, true);
		expect(close()).toBe(true);
		staged.discard();
		expect(close()).toBe(false);
		account('lang').set('en');
		expect(close()).toBe(true);
		await finishSaving();
		expect(close()).toBe(false);
	});

	test('本体とウィンドウで同時に開いていても、片方を閉じたあとも、確認を出す', () => {
		mount();
		const closeMain = unmount;
		mount({ isMain: false });
		const closeWindow = unmount;
		staged.stage(isCat, true);
		expect(close()).toBe(true);
		closeMain();
		expect(close()).toBe(true);
		closeWindow();
		unmount = () => {};
		expect(close()).toBe(false);
	});
});

describe('デッキの中', () => {
	const opened = vi.fn();
	/** ui/deck.vue と同じ。forcePage でなければ、移らずにウィンドウで開く */
	const deck = (path: string, flag?: RouterFlag): boolean => {
		if (flag === 'forcePage') return false;
		opened(path);
		return true;
	};
	beforeEach(() => { opened.mockClear(); });

	test('ためた変更が無ければ、「戻る」に触らない', async () => {
		mount({ navHook: deck });
		expect(back('/notes')).toBe(true);
		await settle();
		expect(window.location.pathname).toBe('/notes');
		expect(opened).not.toHaveBeenCalled();
		expect(actions).not.toHaveBeenCalled();
	});

	test('ためた変更があれば、「戻る」で聞く。ウィンドウは開かず、「破棄」ならそのまま移る', async () => {
		mount({ navHook: deck });
		staged.stage(isCat, true);
		expect(back('/settings/privacy')).toBe(true);
		expect(back('/notes')).toBe(false);
		await settle();
		expect(actions).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/privacy');
		actions.mockResolvedValue({ canceled: false, result: 'discard' });
		expect(back('/notes')).toBe(false);
		await settle();
		expect(here()).toBe('/notes');
		expect(opened).not.toHaveBeenCalled();
	});

	test('リンクはウィンドウで開き、聞かない。本体を移る操作では聞く', async () => {
		mount({ navHook: deck });
		staged.stage(isCat, true);
		back('/notes');
		await settle();
		actions.mockClear();
		await go('/notes', null);
		expect(opened.mock.calls).toEqual([['/notes']]);
		expect(actions).not.toHaveBeenCalled();
		await go('/notes');
		expect(actions).toHaveBeenCalledTimes(1);
		expect(here()).toBe('/settings/account');
	});

	test('画面が消えたら、デッキの関門だけを元のまま残す', () => {
		mount({ navHook: deck });
		expect(router.navHook).not.toBe(deck);
		unmount();
		unmount = () => {};
		expect(router.navHook).toBe(deck);
		expect(isPopstateHeld('/notes')).toBe(false);
	});
});
