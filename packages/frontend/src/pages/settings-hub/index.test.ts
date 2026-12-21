/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import type { Component } from 'vue';
import type { RouteDef } from '@/lib/nirax.js';
import type { Router } from '@/router.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';
import type { SettingDef } from '@/settings/types.js';

// 項目の定義・保存先・変更の受け口・ルーターは本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	mainRouter: { pushByPath: vi.fn(), replaceByPath: vi.fn() },
	unisonReload: vi.fn(),
	actions: vi.fn(),
	alert: vi.fn(),
	misskeyApi: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: mocks.alert, toast: vi.fn(), actions: mocks.actions, select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all', policies: { ltlAvailable: true, gtlAvailable: true, btlAvailable: true } } }));
vi.mock('@/i.js', () => ({ $i: null, iAmAdmin: true }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.misskeyApi }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload: mocks.unisonReload }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
// 見本は scenes/scenes.test.ts で、本物の部品を描いて確かめる
vi.mock('./scenes/index.js', () => {
	const scene = { load: async () => ({ default: { render: () => null } }) };
	return { scenes: { timeline: scene, note: scene, buttons: scene, media: scene, arrival: scene, reply: scene, profile: scene, badges: scene, security: scene, accounts: scene, visibility: scene, discover: scene, message: scene, pastNotes: scene, mutedWords: scene, mutedUsers: scene, mutedReactions: scene, text: scene, glass: scene, scroll: scene, ui: scene, nav: scene, rss: scene, parts: scene, postForm: scene, picker: scene, receive: scene, toast: scene, push: scene, sound: scene, hata: scene, motion: scene, control: scene, lang: scene, data: scene, linkApi: scene, linkExt: scene, linkHata: scene, dataDrive: scene, dataBackup: scene, dataExport: scene, dataCache: scene } };
});
vi.mock('@/pages/_loading_.vue', () => ({ default: { render: () => null } }));
vi.mock('@/router.js', async () => {
	const { inject } = await import('vue');
	const { DI } = await import('@/di.js');
	return { mainRouter: mocks.mainRouter, useRouter: () => inject(DI.router, null) ?? mocks.mainRouter };
});

const { DI } = await import('@/di.js');
const { Nirax } = await import('@/lib/nirax.js');
const { currentUiId, groupsFor, hasShownRows, isPageShown, isRevealOpen, settingCategories, settingDefs } = await import('@/settings/catalog.js');
const { i18n } = await import('@/i18n.js');
const { serverStore } = await import('@/settings/server-stores.js');
const { staged } = await import('@/settings/staged.js');
const { shouldSuggestReload, suggestReload } = await import('@/utility/reload-suggest.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { default: Hub } = await import('./index.vue');
const { default: Outlet } = await import('./outlet.vue');
const { default: Gateway } = await import('@/pages/settings-redesign/gateway.vue');
const { default: RouterView } = await import('@/components/global/RouterView.vue');
// 門は入口を開いたときに読み込む。初めの試しだけ settle に間に合わないことがあるので、先に読み込んでおく
await import('./entry.vue');

const empty = { render: () => null };
const routes: RouteDef[] = [
	{ path: '/', component: empty },
	{ path: '/notes', component: empty },
	{ path: '/old/settings', component: empty },
	{ path: '/settings', component: Gateway, children: [
		{ path: '/timeline', component: empty },
		{ path: '/moved', redirect: () => '/settings/timeline/media?from=moved' },
		{ path: '/:category/:page', component: empty },
		{ path: '/', component: empty },
	] },
];
const fixture = createPreferFixture();
let router: Router;
let root: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	shouldSuggestReload.value = false;
	setActiveUi('simple');
	mocks.mainRouter.pushByPath.mockClear();
	mocks.mainRouter.replaceByPath.mockClear();
	mocks.unisonReload.mockClear();
	mocks.actions.mockReset().mockResolvedValue({ canceled: true });
	mocks.alert.mockReset();
	mocks.misskeyApi.mockReset().mockImplementation(async () => { throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' }); });
});
afterEach(() => {
	staged.discard();
	unmount();
	unmount = () => {};
	setActiveUi(undefined);
	vi.restoreAllMocks();
});

async function mount(path: string, { component = Hub as Component, inWindow = false } = {}): Promise<void> {
	router = new Nirax(routes, path, true, empty) as unknown as Router;
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp(component);
	app.component('MkLoading', empty);
	app.provide(DI.router, router);
	if (inWindow) app.provide(DI.pageWindowClose, () => {});
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await settle();
}

/** 保存の結果と描き直しを待つ。Vue は、要素を作ったのと同じミリ秒の click を捨てるので、少し間を空ける */
const settle = () => new Promise(resolve => window.setTimeout(resolve, 3));
const main = () => root.querySelector<HTMLElement>('main')!;
const heading = () => root.querySelector<HTMLElement>('h1')!;
const button = (name: string, within: ParentNode = root) => [...within.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)!;
const pageTab = (name: string) => button(name, root.querySelector('[data-hub-pages]')!);
const currentPage = () => root.querySelector('[data-hub-pages] [aria-current="page"]')?.textContent!.trim();
const toggle = (key: string) => root.querySelector<HTMLButtonElement>(`[data-setting="${key}"] [role="switch"]`)!;
const reloadButtons = () => [...root.querySelectorAll('button')].filter(b => b.textContent!.includes('再読み込みして反映'));

describe('移動', () => {
	test.each([['左の一覧', 'nav'], ['ホーム', 'main']])('%s のカテゴリーを押すと、渡されたルーターだけが移る', async (_name, where) => {
		await mount('/settings');
		const push = vi.spyOn(router, 'pushByPath');
		button('タイムラインとノート', root.querySelector(where)!).click();
		expect(push.mock.calls).toEqual([['/settings/timeline/timeline', 'forcePage']]);
		await settle();
		expect(heading().textContent).toContain('タイムラインとノート');
		expect(currentPage()).toBe('タイムライン');
		pageTab('画像と動画').click();
		expect(push).toHaveBeenLastCalledWith('/settings/timeline/media', 'forcePage');
		await settle();
		expect(currentPage()).toBe('画像と動画');
		expect(mocks.mainRouter.pushByPath).not.toHaveBeenCalled();
		expect(mocks.mainRouter.replaceByPath).not.toHaveBeenCalled();
	});

	test('ページを移ると本文の先頭に戻り、戻ると前の位置に戻る。フォーカスは見出しに移る', async () => {
		await mount('/settings/timeline/note');
		expect(window.document.activeElement).not.toBe(heading());
		main().scrollTop = 300;
		pageTab('画像と動画').click();
		await settle();
		expect(main().scrollTop).toBe(0);
		expect(window.document.activeElement).toBe(heading());
		main().scrollTop = 40;

		// ブラウザーとウィンドウの「戻る」は、どちらも replaceByPath
		router.replaceByPath('/settings/timeline/note');
		await settle();
		expect(currentPage()).toBe('ノートの表示');
		expect(main().scrollTop).toBe(300);
		expect(window.document.activeElement).toBe(heading());

		// 戻るではなく選び直したときは、先頭から
		pageTab('画像と動画').click();
		await settle();
		expect(main().scrollTop).toBe(0);
	});

	test('設定の中の redirect を通って移っても、離れたページの位置に戻る', async () => {
		await mount('/settings/timeline/note');
		main().scrollTop = 300;
		router.pushByPath('/settings/moved', 'forcePage');
		await settle();
		expect(currentPage()).toBe('画像と動画');
		expect(main().scrollTop).toBe(0);
		router.replaceByPath('/settings/timeline/note');
		await settle();
		expect(currentPage()).toBe('ノートの表示');
		expect(main().scrollTop).toBe(300);
	});

	test('開いているページをもう一度押しても、履歴を増やさない', async () => {
		await mount('/settings/timeline');
		const push = vi.spyOn(router, 'pushByPath');
		pageTab('タイムライン').click();
		button('タイムラインとノート', root.querySelector('nav')!).click();
		expect(push).not.toHaveBeenCalled();
	});

	test('focusSetting だけの道筋は、その項目のあるページを開く', async () => {
		await mount('/settings?focusSetting=gap');
		expect(currentPage()).toBe('ノートの表示');
	});
});

// 本物の RouterView と門に載せる。RouterView は、設定に入った時点の URL ごとに、画面の実体を分けて残す
describe('設定の外から戻る', () => {
	beforeEach(() => window.localStorage.setItem('settingsHub', 'true'));
	afterEach(() => window.localStorage.removeItem('settingsHub'));

	const back = (path: string) => router.replaceByPath(path);
	const push = (path: string) => router.pushByPath(path, 'forcePage');
	const go = async (move: () => void) => {
		const leaving = root.querySelector('main');
		move();
		await settle();
		// ブラウザーでは、隠れた本文の位置は 0 になる
		if (leaving != null && !leaving.isConnected) leaving.scrollTop = 0;
	};

	test('入ったときと違う URL へ戻っても、前の位置に戻る', async () => {
		await mount('/settings', { component: RouterView });
		const entered = main();
		await go(() => push('/settings/timeline/note'));
		main().scrollTop = 300;
		await go(() => push('/notes'));
		expect(main()).toBeNull();
		await go(() => back('/settings/timeline/note'));
		expect(main()).not.toBe(entered);
		expect(currentPage()).toBe('ノートの表示');
		expect(main().scrollTop).toBe(300);
	});

	test('隠れている画面は、位置を書き換えない', async () => {
		await mount('/settings', { component: RouterView });
		const first = main();
		await go(() => push('/settings/timeline/note'));
		await go(() => push('/notes'));
		await go(() => back('/settings/timeline/note'));
		const second = main();
		// 先に作った画面が隠れている間と、あとから作った画面が隠れている間の、両方を見る
		for (const shown of [second, first]) {
			if (shown === first) {
				await go(() => push('/notes'));
				await go(() => back('/settings'));
				await go(() => push('/settings/timeline/note'));
			}
			expect(main()).toBe(shown);
			main().scrollTop = 200;
			await go(() => push('/settings/timeline/media'));
			await go(() => back('/settings/timeline/note'));
			expect(main().scrollTop).toBe(200);
		}
	});

	test('戻るではなく、外から新しく開いたときは、先頭から始まる', async () => {
		await mount('/settings/timeline/note', { component: RouterView });
		main().scrollTop = 300;
		await go(() => push('/notes'));
		// 残してある画面でも、新しく作る画面でも
		await go(() => push('/settings/timeline/note'));
		expect(main().scrollTop).toBe(0);
		main().scrollTop = 300;
		await go(() => push('/notes'));
		await go(() => push('/settings/timeline/note?focusSetting=gap'));
		expect(main().scrollTop).toBe(0);
	});
});

describe('設定の外へ', () => {
	test('ページの中では設定のホームへ、ホームでは設定の外へ戻る', async () => {
		await mount('/settings/timeline');
		const push = vi.spyOn(router, 'pushByPath');
		button('戻る', root.querySelector('[data-hub-bar]')!).click();
		expect(push).toHaveBeenLastCalledWith('/settings', 'forcePage');
		await settle();
		button('戻る', root.querySelector('[data-hub-bar]')!).click();
		expect(push).toHaveBeenLastCalledWith('/', 'forcePage');
	});

	test('ウィンドウの中では、設定の外へ戻るボタンを出さない', async () => {
		await mount('/settings', { inWindow: true });
		expect(button('戻る')).toBeUndefined();
	});

	test('ホームに以前の設定画面の入口を表示しない', async () => {
		await mount('/settings');
		expect(root.textContent).not.toContain('以前の設定画面');
		expect(root.querySelector('a[href^="/old/settings"]')).toBeNull();
	});
});

describe('検索', () => {
	const opener = (where = 'nav') => button('設定を検索', root.querySelector(where)!);
	const panel = () => root.querySelector<HTMLElement>('[role="dialog"]');
	const input = () => root.querySelector<HTMLInputElement>('[role="search"] input')!;
	const focused = () => window.document.activeElement;
	const hit = (key: string) => root.querySelector<HTMLElement>(`[data-hit="${key}"]`)!;
	const marked = () => [...root.querySelectorAll<HTMLElement>('[data-hub-mark]')].map(el => el.dataset.setting);

	function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = focused() ?? window.document.body): KeyboardEvent {
		const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
		target.dispatchEvent(ev);
		return ev;
	}

	async function type(text: string): Promise<void> {
		input().value = text;
		input().dispatchEvent(new InputEvent('input', { bubbles: true }));
		await settle();
	}

	function outside(tag: string): HTMLElement {
		const el = window.document.createElement(tag);
		window.document.body.append(el);
		onTestFinished(() => el.remove());
		return el;
	}

	test.each(['nav', '[data-hub-bar]'])('%s のボタンで板が開いて入力欄に移り、ボタン自体が × になる。もう一度押すと閉じて、ボタンに戻る', async where => {
		await mount('/settings/timeline');
		expect(opener(where).querySelector('i')!.className).toContain('ti-search');
		opener(where).click();
		await settle();
		expect(focused()).toBe(input());
		expect(opener(where).getAttribute('aria-expanded')).toBe('true');
		expect(opener(where).querySelector('i')!.className).toContain('ti-x');
		// 板の中に × は無く、後ろの本文は触れない
		expect(panel()!.querySelector('.ti-x')).toBeNull();
		expect(main().hasAttribute('inert')).toBe(true);
		opener(where).click();
		await settle();
		expect(panel()).toBeNull();
		expect(main().hasAttribute('inert')).toBe(false);
		expect((focused() as HTMLElement).getAttribute('aria-label')).toBe('設定を検索');
	});

	test('/ で開き、Esc と外側を押すと閉じて、開いたボタンに焦点が戻る', async () => {
		await mount('/settings/timeline');
		for (const close of [() => press('Escape'), () => panel()!.previousElementSibling!.dispatchEvent(new MouseEvent('click', { bubbles: true }))]) {
			expect(press('/').defaultPrevented).toBe(true);
			await settle();
			expect(focused()).toBe(input());
			close();
			await settle();
			expect(panel()).toBeNull();
			expect(focused()).toBe(opener());
		}
	});

	test('変換中の Esc では閉じない。Esc は外のウィンドウに渡さない', async () => {
		await mount('/settings/timeline');
		const received = vi.fn();
		window.document.body.addEventListener('keydown', received);
		onTestFinished(() => window.document.body.removeEventListener('keydown', received));
		press('/');
		await settle();
		received.mockClear();
		press('Escape', { isComposing: true });
		press('Escape', { keyCode: 229 });
		await settle();
		expect(panel()).not.toBeNull();
		received.mockClear();
		press('Escape');
		await settle();
		expect(panel()).toBeNull();
		expect(received).not.toHaveBeenCalled();
	});

	test('字を打つ所の中の / と、ほかのキーと一緒の / では開かない', async () => {
		await mount('/settings/timeline');
		for (const tag of ['textarea', 'input', 'select']) {
			const field = window.document.createElement(tag);
			main().append(field);
			field.focus();
			expect(press('/').defaultPrevented, tag).toBe(false);
			field.remove();
		}
		const editable = window.document.createElement('div');
		editable.contentEditable = 'true';
		editable.tabIndex = 0;
		main().append(editable);
		editable.focus();
		expect(press('/').defaultPrevented).toBe(false);
		editable.remove();
		heading().focus();
		// Shift+/ は、アプリのキーの一覧を開く
		for (const init of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) expect(press('/', init).defaultPrevented).toBe(false);
		await settle();
		expect(panel()).toBeNull();
	});

	test('ほかのウィンドウや列に焦点がある間は、/ に反応しない。設定を開いたリンクに残っている間は反応する', async () => {
		const link = outside('button');
		link.focus();
		await mount('/settings/timeline');
		press('/');
		await settle();
		expect(panel()).not.toBeNull();
		press('Escape');
		await settle();
		const other = outside('button');
		other.focus();
		expect(press('/').defaultPrevented).toBe(false);
		expect(press('Escape').defaultPrevented).toBe(false);
		// 何にも焦点が無くても、最後に押したのがほかの所なら反応しない
		other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		other.blur();
		expect(press('/').defaultPrevented).toBe(false);
		main().dispatchEvent(new Event('pointerdown', { bubbles: true }));
		expect(press('/').defaultPrevented).toBe(true);
	});

	test('ウィンドウの中では、その中に焦点があるときだけ反応し、本体の画面は動かない', async () => {
		await mount('/settings/timeline');
		const page = { root, unmount };
		await mount('/settings/timeline', { inWindow: true });
		const inWindow = { root, unmount };
		unmount = () => { page.unmount(); inWindow.unmount(); };
		heading().focus();
		press('/');
		await settle();
		expect(panel()).not.toBeNull();
		expect(page.root.querySelector('[role="dialog"]')).toBeNull();
		press('Escape');
		await settle();
		page.root.querySelector<HTMLElement>('h1')!.focus();
		press('/');
		await settle();
		expect(panel()).toBeNull();
		expect(page.root.querySelector('[role="dialog"]')).not.toBeNull();
	});

	test('何にも焦点が無いとき、ウィンドウの中の設定は反応しない', async () => {
		await mount('/settings/timeline', { inWindow: true });
		(focused() as HTMLElement | null)?.blur();
		expect(press('/').defaultPrevented).toBe(false);
	});

	test('画面が隠れている間（KeepAlive）は反応せず、開いていた板も閉じている', async () => {
		window.localStorage.setItem('settingsHub', 'true');
		onTestFinished(() => window.localStorage.removeItem('settingsHub'));
		await mount('/settings/timeline', { component: RouterView });
		press('/');
		await settle();
		expect(panel()).not.toBeNull();
		router.pushByPath('/notes', 'forcePage');
		await settle();
		expect(press('/').defaultPrevented).toBe(false);
		expect(press('Escape').defaultPrevented).toBe(false);
		router.replaceByPath('/settings/timeline');
		await settle();
		expect(panel()).toBeNull();
		expect(press('/').defaultPrevented).toBe(true);
	});

	test('ホームでは欄が初めから出ていて、ボタンと / はその欄に移る。板は開かない', async () => {
		await mount('/settings');
		for (const open of [() => opener().click(), () => press('/')]) {
			heading().focus();
			open();
			await settle();
			expect(focused()).toBe(main().querySelector('input'));
			expect(panel()).toBeNull();
		}
		expect(opener().hasAttribute('aria-expanded')).toBe(false);
		expect(root.querySelectorAll('[role="search"]')).toHaveLength(1);
	});

	test('一覧を出さない幅のホームでは、帯に検索のボタンを出さない。すぐ下に欄があるため。カテゴリーへ移ると出る', async () => {
		await mount('/settings');
		expect(root.querySelector('[data-hub-bar]')).not.toBeNull();
		expect(root.querySelector('[data-hub-bar] [data-hub-search]')).toBeNull();
		expect(main().contains(input())).toBe(true);
		router.pushByPath('/settings/timeline', 'forcePage');
		await settle();
		expect(root.querySelector('[data-hub-bar] [data-hub-search]')).not.toBeNull();
	});

	test('ウィンドウの中のホームには、帯とそのボタンが無い。/ は本文の欄に移る。カテゴリーへ移ると帯とボタンが出る', async () => {
		await mount('/settings', { inWindow: true });
		expect(root.querySelector('[data-hub-bar]')).toBeNull();
		expect([...root.querySelectorAll('[data-hub-search]')].filter(el => el.closest('nav') == null)).toEqual([]);
		expect(main().contains(input())).toBe(true);
		heading().focus();
		expect(press('/').defaultPrevented).toBe(true);
		await settle();
		expect(focused()).toBe(input());
		expect(panel()).toBeNull();
		router.pushByPath('/settings/timeline', 'forcePage');
		await settle();
		expect(opener('[data-hub-bar]')).toBeDefined();
	});

	test.each(['/settings', '/settings/timeline'])('%s で候補を選ぶと、板を閉じ、渡されたルーターでそのページへ移って、項目を示す', async path => {
		await mount(path);
		const push = vi.spyOn(router, 'pushByPath');
		press('/');
		await settle();
		await type('新しいタブで開く');
		press('Enter');
		await settle();
		expect(push.mock.calls).toEqual([['/settings/timeline/media', 'forcePage']]);
		expect(mocks.mainRouter.pushByPath).not.toHaveBeenCalled();
		expect(panel()).toBeNull();
		expect(currentPage()).toBe('画像と動画');
		expect(focused()).toBe(toggle('imgNewTab'));
		expect(marked()).toEqual(['imgNewTab']);
	});

	test('同じページの項目なら、履歴を増やさずに示す。前に見ていた位置には戻さない', async () => {
		await mount('/settings/timeline/media');
		main().scrollTop = 300;
		const push = vi.spyOn(router, 'pushByPath');
		press('/');
		await settle();
		await type('新しいタブで開く');
		hit('imgNewTab').querySelector('button')!.click();
		await settle();
		expect(push).not.toHaveBeenCalled();
		expect(focused()).toBe(toggle('imgNewTab'));
		expect(marked()).toEqual(['imgNewTab']);
	});

	test('検索の中で切り替えても板は閉じず、「元に戻す」のあとは、その行に戻る', async () => {
		await mount('/settings/timeline');
		press('/');
		await settle();
		await type('新しいタブで開く');
		const row = () => hit('imgNewTab').querySelector<HTMLElement>('[role="switch"]')!;
		row().click();
		await settle();
		expect(panel()).not.toBeNull();
		expect(row().getAttribute('aria-checked')).toBe('true');
		// 知らせは板の後ろで触れなくなる物（inert）の中に無い
		expect(button('元に戻す').closest('[inert]')).toBeNull();
		button('元に戻す').click();
		await settle();
		expect(row().getAttribute('aria-checked')).toBe('false');
		expect(focused()).toBe(row());
		expect(panel()).not.toBeNull();
	});

	test('changes on the hub are recorded as recent settings', async () => {
		const { store } = await import('@/store.js');
		await store.set('settingsRecent', []);
		await mount('/settings/timeline/media');
		toggle('imgNewTab').click();
		await settle();
		expect(store.s.settingsRecent).toEqual(['imgNewTab']);
		// 「元に戻す」は数えない
		await store.set('settingsRecent', []);
		button('元に戻す').click();
		await settle();
		expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('false');
		expect(store.s.settingsRecent).toEqual([]);
	});

	test('板を開いたまま戻ると、板は閉じて、見出しに移る', async () => {
		await mount('/settings/timeline');
		press('/');
		await settle();
		router.replaceByPath('/settings/timeline/media');
		await settle();
		expect(panel()).toBeNull();
		expect(focused()).toBe(heading());
	});
});

describe('「？」', () => {
	const dialog = () => root.querySelector<HTMLElement>('[data-hub-help]');
	const helpButton = () => root.querySelector<HTMLButtonElement>('[data-setting="separateQuote"] [data-help-open]')!;
	const focused = () => window.document.activeElement;
	const press = (key: string) => (focused() ?? window.document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

	beforeEach(() => {
		const def = settingDefs.get('separateQuote')!;
		const before = def.help;
		(def as { help?: SettingDef['help'] }).help = { sentence: '引用を、リノートと分けて表示します。', sample: 'none' };
		onTestFinished(() => { (def as { help?: SettingDef['help'] }).help = before; });
	});

	test('one overlay at a time', async () => {
		await mount('/settings/timeline/buttons');
		helpButton().click();
		await settle();
		expect(dialog()).not.toBeNull();
		expect(focused()).toBe(dialog());
		expect(helpButton().getAttribute('aria-expanded')).toBe('true');
		expect(main().hasAttribute('inert')).toBe(true);
		// 検索の板を開くと、説明は閉じる
		button('設定を検索', root.querySelector('nav')!).click();
		await settle();
		expect(dialog()).toBeNull();
		expect(root.querySelector('[role="dialog"][aria-label="設定を検索"]')).not.toBeNull();
		// 説明を開くと、検索の板は閉じる
		helpButton().click();
		await settle();
		expect(dialog()).not.toBeNull();
		expect(root.querySelector('[role="dialog"][aria-label="設定を検索"]')).toBeNull();
		expect(root.querySelectorAll('[role="dialog"]')).toHaveLength(1);
	});

	test('Esc and the scrim close it and focus returns', async () => {
		await mount('/settings/timeline/buttons');
		for (const close of [() => press('Escape'), () => root.querySelector<HTMLElement>('[data-hub-help-veil]')!.click()]) {
			helpButton().click();
			await settle();
			expect(dialog()).not.toBeNull();
			close();
			await settle();
			expect(dialog()).toBeNull();
			expect(focused()).toBe(helpButton());
			expect(helpButton().getAttribute('aria-expanded')).toBe('false');
			expect(main().hasAttribute('inert')).toBe(false);
		}
	});

	test('moving to another page closes it', async () => {
		await mount('/settings/timeline/buttons');
		helpButton().click();
		await settle();
		router.pushByPath('/settings/post/form', 'forcePage');
		await settle();
		expect(dialog()).toBeNull();
	});
});

describe('focusSetting 付きの URL', () => {
	const marked = () => [...root.querySelectorAll<HTMLElement>('[data-hub-mark]')].map(el => el.dataset.setting);

	test('開いたときに項目を示す', async () => {
		await mount('/settings?focusSetting=gap');
		expect(window.document.activeElement).toBe(toggle('gap'));
		expect(marked()).toEqual(['gap']);
	});

	test('示す位置を決めるときには、上に残る見出しの高さが入っている', async () => {
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(250);
		const heights: string[] = [];
		vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (this: Element) {
			if (this.tagName === 'MAIN') heights.push(this.querySelector('[data-hub-group]')!.closest<HTMLElement>('[data-from]')!.style.getPropertyValue('--st-stage'));
		});
		await mount('/settings?focusSetting=gap');
		expect(heights).toEqual(['250px']);
	});

	test('設定の中にいるときに移ってきても示す。同じページの中でも', async () => {
		await mount('/settings/timeline');
		router.pushByPath('/settings?focusSetting=gap', 'forcePage');
		await settle();
		expect(currentPage()).toBe('ノートの表示');
		expect(marked()).toEqual(['gap']);
		router.pushByPath('/settings/timeline/note?focusSetting=bubble', 'forcePage');
		await settle();
		expect(window.document.activeElement).toBe(toggle('bubble'));
		expect(marked()).toEqual(['bubble']);
	});

	test('戻ってきたときは、示し直さずに、見ていた位置へ戻す', async () => {
		await mount('/settings?focusSetting=gap');
		main().scrollTop = 300;
		pageTab('画像と動画').click();
		await settle();
		router.replaceByPath('/settings?focusSetting=gap');
		await settle();
		expect(main().scrollTop).toBe(300);
		expect(window.document.activeElement).toBe(heading());
	});

	test('設定の外から、残してある画面に開いても示す', async () => {
		window.localStorage.setItem('settingsHub', 'true');
		onTestFinished(() => window.localStorage.removeItem('settingsHub'));
		await mount('/settings/timeline/note', { component: RouterView });
		const shown = main();
		for (const path of ['/notes', '/settings/timeline/note?focusSetting=bubble', '/notes', '/settings/timeline/note']) {
			router.pushByPath(path, 'forcePage');
			await settle();
			if (path.includes('bubble')) expect(marked()).toEqual(['bubble']);
		}
		// 隠れている間にも届いているが、あとで示し直さない
		expect(main()).toBe(shown);
		expect(window.document.activeElement).not.toBe(toggle('bubble'));
	});
});

describe('再読み込みの知らせ', () => {
	test('何度頼まれても 1 つだけ出し、ページを移っても残る。押すと再読み込みする', async () => {
		await mount('/settings/timeline/note');
		expect(reloadButtons()).toHaveLength(0);
		suggestReload();
		suggestReload();
		await nextTick();
		expect(reloadButtons()).toHaveLength(1);
		pageTab('画像と動画').click();
		await settle();
		expect(reloadButtons()).toHaveLength(1);
		reloadButtons()[0].click();
		await settle();
		expect(mocks.unisonReload).toHaveBeenCalledTimes(1);
	});

	test('ためた変更があれば、聞いてから再読み込みする。ブラウザーの確認は重ねない', async () => {
		remake('imgNewTab', { federated: { patch: (value: boolean) => ({ isCat: value }) } });
		const warned = vi.fn();
		mocks.unisonReload.mockImplementationOnce(() => warned(!window.dispatchEvent(new Event('beforeunload', { cancelable: true }))));
		await mount('/settings/timeline/media', { inWindow: true });
		toggle('imgNewTab').click();
		suggestReload();
		await nextTick();
		reloadButtons()[0].click();
		await settle();
		expect(mocks.actions).toHaveBeenCalledTimes(1);
		expect(mocks.unisonReload).not.toHaveBeenCalled();
		expect(staged.size.value).toBe(1);
		mocks.actions.mockResolvedValue({ canceled: false, result: 'discard' });
		reloadButtons()[0].click();
		await settle();
		expect(warned.mock.calls).toEqual([[false]]);
	});

	test('保存の途中なら、終わってから再読み込みする。失敗したら再読み込みせず、知らせる', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const replies: PromiseWithResolvers<void>[] = [];
		remake('imgNewTab', { store: serverStore({ read: () => false, write: () => {
			const reply = Promise.withResolvers<void>();
			replies.push(reply);
			return reply.promise;
		} }) });
		await mount('/settings/timeline/media', { inWindow: true });
		suggestReload();
		await nextTick();
		toggle('imgNewTab').click();
		reloadButtons()[0].click();
		await settle();
		expect(mocks.unisonReload).not.toHaveBeenCalled();
		replies[0].reject(new Error('offline'));
		await settle();
		expect(mocks.unisonReload).not.toHaveBeenCalled();
		expect(root.querySelector('[role="alert"]')!.textContent).toContain('保存できませんでした');
		toggle('imgNewTab').click();
		reloadButtons()[0].click();
		await settle();
		replies[1].resolve();
		await settle();
		expect(mocks.unisonReload).toHaveBeenCalledTimes(1);
	});

	test('「スキップ」で閉じるとフォーカスは見出しに移り、再読み込みの要る設定を変えるとまた出る', async () => {
		await mount('/settings/timeline/media');
		// 再読み込みの要る項目はまだ無いので、あとのカテゴリーの項目の代わりにする
		const def = settingDefs.get('imgNewTab')!;
		const after = def.after;
		onTestFinished(() => { def.after = after; });
		def.after = ['reload'];
		toggle('imgNewTab').click();
		await settle();
		expect(reloadButtons()).toHaveLength(1);
		button('スキップ').focus();
		button('スキップ').click();
		await settle();
		expect(shouldSuggestReload.value).toBe(false);
		expect(mocks.unisonReload).not.toHaveBeenCalled();
		expect(reloadButtons()).toHaveLength(0);
		expect(window.document.activeElement).toBe(heading());
		toggle('imgNewTab').click();
		await settle();
		expect(reloadButtons()).toHaveLength(1);
	});

	// この 2 つは、画面の上に今の知らせがある
	test.each(['default', 'deck'])('%s では、枠の中に出さない', async ui => {
		setActiveUi(ui);
		await mount('/settings/timeline');
		suggestReload();
		await nextTick();
		expect(reloadButtons()).toHaveLength(0);
	});

	test.each([null, 'hataskey3', 'code', 'virtual', 'zen'])('%s では出す', async ui => {
		setActiveUi(ui);
		await mount('/settings/timeline');
		suggestReload();
		await nextTick();
		expect(reloadButtons()).toHaveLength(1);
	});
});

describe('通知のボタンを押したあとのフォーカス', () => {
	test('「元に戻す」は、変えた項目へ戻す', async () => {
		await mount('/settings/timeline/media');
		toggle('imgNewTab').click();
		await settle();
		const undo = button('元に戻す');
		undo.focus();
		undo.click();
		await settle();
		expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('false');
		expect(window.document.activeElement).toBe(toggle('imgNewTab'));
	});

	test('選択肢の項目は、選ばれている選択肢へ戻す', async () => {
		await mount('/settings/timeline/media');
		const radios = () => [...root.querySelectorAll<HTMLButtonElement>('[data-setting="nsfwOpen"] [role="radio"]')];
		const before = radios().findIndex(radio => radio.getAttribute('aria-checked') === 'true');
		radios()[1 - before].click();
		await settle();
		button('元に戻す').click();
		await settle();
		expect(window.document.activeElement).toBe(radios()[before]);
	});

	test('「再試行」と「閉じる」も、変えた項目へ戻す', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await mount('/settings/timeline/media');
		fixture.save = () => { throw new Error('quota'); };
		toggle('imgNewTab').click();
		await settle();
		button('再試行').click();
		await settle();
		expect(window.document.activeElement).toBe(toggle('imgNewTab'));
		heading().focus();
		button('閉じる').click();
		await settle();
		expect(window.document.activeElement).toBe(toggle('imgNewTab'));
		// 通知は、消える動きが終わってから無くなる
		await vi.waitFor(() => expect(button('再試行', root.querySelector('[role="alert"]')!)).toBeUndefined());
	});

	test('その項目がもう画面に無ければ、ページの見出しへ移す', async () => {
		await mount('/settings/timeline/media');
		toggle('imgNewTab').click();
		await settle();
		pageTab('ノートの表示').click();
		await settle();
		button('元に戻す').focus();
		button('元に戻す').click();
		await settle();
		expect(window.document.activeElement).toBe(heading());
	});
});

/** 今ある項目を、試しの間だけ作り替える */
function remake(key: string, change: Partial<SettingDef>): void {
	const def = settingDefs.get(key)!;
	const before = { ...def };
	onTestFinished(() => {
		for (const name of Object.keys(change)) delete def[name as keyof SettingDef];
		Object.assign(def, before);
	});
	Object.assign(def, change);
}

describe('「反映」の帯', () => {
	const tray = () => root.querySelector<HTMLElement>('[data-hub-tray]')!;
	const shown = () => !tray().hasAttribute('inert');
	const pending = () => [...root.querySelectorAll('[data-pending]')].map(el => el.closest<HTMLElement>('[data-setting]')!.dataset.setting);

	// ほかのサーバーに送信される項目はまだ無いので、あとのカテゴリーの項目の代わりにする
	beforeEach(() => {
		remake('imgNewTab', { federated: { patch: (value: boolean) => ({ isCat: value }) } });
	});

	test('変えると、帯と点が出て、ページを移っても残る。「取り消す」で戻り、焦点は見出しに移る', async () => {
		await mount('/settings/timeline/media');
		expect(shown()).toBe(false);
		toggle('imgNewTab').click();
		await settle();
		expect(shown()).toBe(true);
		expect(tray().textContent).toContain('1件の変更');
		expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('true');
		expect(pending()).toEqual(['imgNewTab']);
		expect(mocks.misskeyApi.mock.calls.filter(([endpoint]) => endpoint === 'i/update')).toEqual([]);
		pageTab('ノートの表示').click();
		await settle();
		expect(shown()).toBe(true);
		pageTab('画像と動画').click();
		await settle();
		button('取り消す').focus();
		button('取り消す').click();
		await settle();
		expect(shown()).toBe(false);
		expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('false');
		expect(pending()).toEqual([]);
		expect(window.document.activeElement).toBe(heading());
	});

	test('「反映」で送って、知らせる。失敗したら帯は残る', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await mount('/settings/timeline/media');
		toggle('imgNewTab').click();
		await settle();
		button('反映').click();
		await settle();
		expect(root.querySelector('[role="alert"]')!.textContent).toContain('反映できませんでした');
		expect(shown()).toBe(true);
		mocks.misskeyApi.mockReset().mockResolvedValue({ isCat: true });
		button('反映').click();
		await settle();
		expect(mocks.misskeyApi.mock.calls).toEqual([['i/update', { isCat: true }]]);
		expect(shown()).toBe(false);
		expect([...root.querySelectorAll('[role="status"]')].some(el => el.textContent!.includes('反映しました'))).toBe(true);
	});

	test('親の項目を変えただけで（反映の前に）、その下の項目が開く。数の項目は 0 より大きければ開く', () => {
		const def = settingDefs.get('imgNewTab')!;
		expect(isRevealOpen('imgNewTab')).toBe(false);
		staged.stage(def, true);
		expect(isRevealOpen('imgNewTab')).toBe(true);
		for (const [value, open] of [[0, false], [30, true], [null, false], ['a', false]] as const) {
			staged.discard();
			remake('imgNewTab', { store: serverStore<unknown>({ read: () => value, write: async () => {} }) });
			expect(isRevealOpen('imgNewTab'), String(value)).toBe(open);
		}
	});

	test('ためたまま外へ移ると聞き、キャンセルなら場所は変わらない。ウィンドウを閉じて開き直しても残る', async () => {
		await mount('/settings/timeline/media', { inWindow: true });
		toggle('imgNewTab').click();
		await settle();
		router.pushByPath('/', 'forcePage');
		await settle();
		expect(mocks.actions).toHaveBeenCalledTimes(1);
		expect(router.getCurrentFullPath()).toBe('/settings/timeline/media');
		unmount();
		await mount('/settings', { inWindow: true });
		expect(mocks.actions).toHaveBeenCalledTimes(1);
		expect(shown()).toBe(true);
	});

	test('隠しページへ移るときも、未反映の変更を確認する', async () => {
		staged.stage(settingDefs.get('imgNewTab')!, true);
		await mount('/settings');
		router.pushByPath('/old/settings', 'forcePage');
		await settle();
		expect(router.getCurrentFullPath()).toBe('/settings');
		expect(staged.size.value).toBe(1);
		mocks.actions.mockResolvedValue({ canceled: false, result: 'discard' });
		router.pushByPath('/old/settings', 'forcePage');
		await settle();
		expect(router.getCurrentFullPath()).toBe('/old/settings');
		expect(staged.size.value).toBe(0);
	});
});

/** ダイアログは次のタスクで出る。混んでいると settle では足りず、次の試しに持ち越す */
const alerted = (times: number) => vi.waitFor(() => expect(mocks.alert).toHaveBeenCalledTimes(times));

test('保存の途中で離れたあとに失敗したら、ダイアログで知らせる。見えている間は出さない', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const replies: PromiseWithResolvers<void>[] = [];
	remake('imgNewTab', { store: serverStore({ read: () => false, write: () => {
		const reply = Promise.withResolvers<void>();
		replies.push(reply);
		return reply.promise;
	} }) });
	await mount('/settings/timeline/media');
	toggle('imgNewTab').click();
	replies[0].reject(new Error('offline'));
	await settle();
	expect(mocks.alert).not.toHaveBeenCalled();
	toggle('imgNewTab').click();
	unmount();
	replies[1].reject(new Error('offline'));
	await alerted(1);
	expect(mocks.alert.mock.lastCall![0]).toMatchObject({ type: 'error', title: '保存できませんでした', text: settingDefs.get('imgNewTab')!.label });
	unmount = () => {};
});

test('離れたあとに続けて失敗した物は、1 枚のダイアログにまとめる。開いている間に失敗した物は、閉じてから出す', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const keys = ['imgNewTab', 'mediaGrid', 'nativePlayer'];
	const labels = keys.map(key => settingDefs.get(key)!.label);
	const replies = keys.map(() => Promise.withResolvers<void>());
	keys.forEach((key, i) => remake(key, { store: serverStore({ read: () => false, write: () => replies[i].promise }) }));
	const closed = Promise.withResolvers<void>();
	mocks.alert.mockReturnValueOnce(closed.promise);
	await mount('/settings/timeline/media');
	for (const key of keys) toggle(key).click();
	unmount();
	unmount = () => {};
	replies[0].reject(new Error('offline'));
	replies[1].reject(new Error('offline'));
	await alerted(1);
	expect(mocks.alert.mock.calls).toEqual([[{ type: 'error', title: '保存できませんでした', text: `${labels[0]}\n${labels[1]}` }]]);
	replies[2].reject(new Error('offline'));
	await settle();
	expect(mocks.alert).toHaveBeenCalledTimes(1);
	closed.resolve();
	await alerted(2);
	expect(mocks.alert.mock.calls.slice(1)).toEqual([[{ type: 'error', title: '保存できませんでした', text: labels[2] }]]);
});

test('離れたあとに、反映とその場の保存の両方が失敗したら、どちらの理由も 1 枚に出す', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const reply = Promise.withResolvers<void>();
	remake('imgNewTab', { federated: { patch: (value: boolean) => ({ isCat: value }) } });
	remake('mediaGrid', { store: serverStore({ read: () => false, write: () => reply.promise }) });
	await mount('/settings/timeline/media');
	mocks.misskeyApi.mockReset().mockImplementation(() => reply.promise);
	toggle('imgNewTab').click();
	toggle('mediaGrid').click();
	await settle();
	button('反映').click();
	unmount();
	unmount = () => {};
	reply.reject(Object.assign(new Error(), { code: 'RATE_LIMIT_EXCEEDED' }));
	await alerted(1);
	const { title, text } = mocks.alert.mock.lastCall![0];
	expect(title).toBe('保存できませんでした');
	expect(text.split('\n')).toHaveLength(2);
	expect(text).toContain(`${settingDefs.get('mediaGrid')!.label}: ${i18n.ts.cannotPerformTemporaryDescription}`);
	expect(text).toContain('反映できませんでした');
});

test('どの UI でも、空のページと、見出しだけのまとまりを出さない', async () => {
	for (const ui of ['simple', 'hataskey3', 'code', 'virtual', 'default']) {
		setActiveUi(ui);
		for (const [category, page] of settingCategories.flatMap(category => category.pages.map(page => [category, page] as const))) {
			await mount(`/settings/${page.path}`);
			// ロールで使えない機能だけのページ（マスコットなど）は開かず、カテゴリーの先頭のページを出す
			const at = isPageShown(page) ? page : category.pages[0];
			const groups = [...root.querySelectorAll('[data-hub-group]')];
			expect(groups, `${ui} ${page.path}`).toHaveLength(groupsFor(at, currentUiId()).filter(group => hasShownRows(group.rows, group.ui != null)).length);
			expect(groups.length, `${ui} ${page.path}`).toBeGreaterThan(0);
			for (const group of groups) expect(group.querySelector('button, input, textarea')).not.toBeNull();
			unmount();
		}
	}
	unmount = () => {};
	// 5 つの UI で全ページを開くので、ほかの試しと並べて回すと 20 秒を超えることがある
}, 40000);

test('新しい画面の外で outlet を描くと、そのルーターだけを /settings へ置き換える', async () => {
	const replace = vi.spyOn(Nirax.prototype, 'replaceByPath');
	await mount('/settings/timeline/note', { component: Outlet });
	expect(replace.mock.calls).toEqual([['/settings']]);
	expect(router.getCurrentFullPath()).toBe('/settings');
	expect(mocks.mainRouter.replaceByPath).not.toHaveBeenCalled();
});

test('outlet は、読み込んでいる間にほかの所へ移っていたら、何もしない', async () => {
	const replace = vi.spyOn(Nirax.prototype, 'replaceByPath');
	for (const path of ['/notes', '/settings/timeline', '/settings']) {
		await mount(path, { component: Outlet });
		unmount();
	}
	unmount = () => {};
	expect(replace).not.toHaveBeenCalled();
});
