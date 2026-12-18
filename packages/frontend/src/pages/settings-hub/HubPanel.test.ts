/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import type { RouteDef } from '@/lib/nirax.js';
import type { Router } from '@/router.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';
import type { SettingDef } from '@/settings/types.js';

// 枠・ルーター・履歴の動きは本物と同じにし、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, mainRouter: {} as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), actions: vi.fn(), select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: null, iAmAdmin: true }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: async () => { throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' }); } }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('./scenes/index.js', () => {
	const scene = { load: async () => ({ default: { render: () => null } }) };
	return { scenes: { timeline: scene, note: scene, buttons: scene, media: scene, arrival: scene, reply: scene, profile: scene, badges: scene, security: scene, accounts: scene, visibility: scene, discover: scene, message: scene, pastNotes: scene, mutedWords: scene, mutedUsers: scene, mutedReactions: scene, text: scene, glass: scene, scroll: scene, ui: scene, nav: scene, rss: scene, parts: scene, postForm: scene, picker: scene, receive: scene, toast: scene, push: scene, sound: scene, hata: scene, motion: scene, control: scene, lang: scene, data: scene, linkApi: scene, linkExt: scene, linkHata: scene, dataDrive: scene, dataBackup: scene, dataExport: scene, dataCache: scene } };
});
vi.mock('@/router.js', async () => {
	const { inject } = await import('vue');
	const { DI } = await import('@/di.js');
	return { get mainRouter() { return holder.mainRouter; }, useRouter: () => inject(DI.router) };
});

const { DI } = await import('@/di.js');
const { Nirax } = await import('@/lib/nirax.js');
const { pageOf, settingDefs } = await import('@/settings/catalog.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { hubPanelAt } = await import('./hub-route.js');
const { hubProductVars } = await import('./product-vars.js');
const { default: Hub } = await import('./index.vue');

const empty = { render: () => null };
const routes: RouteDef[] = [
	{ path: '/notes', component: empty },
	{ path: '/settings', component: empty, children: [{ path: '/:category/:page', component: empty }, { path: '/:category', component: empty }, { path: '/', component: empty }] },
];
const defs = settingDefs as Map<string, SettingDef>;
const PAGE = '/settings/timeline/note';
const PANEL = `${PAGE}?open=testPanel`;
const load = vi.fn<() => Promise<any>>();
let router: Router;
/** 履歴。ブラウザーか、MkPageWindow の _history_ と同じ */
let trail: string[];
let root: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
	holder.prefer = await createPreferFixture().boot();
	setActiveUi('simple');
	load.mockReset().mockResolvedValue({ render: () => h('div', { 'data-inside': '' }, [h('button', 'パネルの中')]) });
	defs.set('testPanel', { key: 'testPanel', page: 'timeline/note', label: 'パネルの名前', kind: 'nav', store: null, panel: load });
	pageOf('timeline/note')!.groups.push({ rows: [{ as: 'links', items: [{ key: 'testPanel', icon: 'ti ti-list' }] }] });
});
afterEach(() => {
	unmount();
	unmount = () => {};
	defs.delete('testPanel');
	pageOf('timeline/note')!.groups.pop();
	setActiveUi(undefined);
	vi.restoreAllMocks();
});

async function mount(path: string, { inWindow = false, before = [] as string[] } = {}): Promise<void> {
	router = new Nirax(routes, path, true, empty) as unknown as Router;
	trail = [...before, path];
	router.addListener('push', ({ fullPath }) => { trail.push(fullPath); });
	router.addListener('replace', ({ fullPath }) => { trail.splice(-1, 1, fullPath); });
	holder.mainRouter = inWindow ? {} : router;
	// ブラウザーの「戻る」は、あとから届く
	vi.spyOn(window.history, 'back').mockImplementation(() => {
		if (inWindow) throw new Error('the window must not move the browser');
		window.setTimeout(goBack);
	});
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp(Hub);
	app.provide(DI.router, router);
	if (inWindow) app.provide(DI.pageWindowClose, () => {});
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await settle();
}

/** ブラウザーかウィンドウの「戻る」 */
function goBack(): void {
	trail.pop();
	router.replaceByPath(trail.at(-1)!);
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 6));
const main = () => root.querySelector<HTMLElement>('main')!;
const panel = () => root.querySelector<HTMLElement>('[data-hub-panel]');
const row = () => root.querySelector<HTMLButtonElement>('[data-setting="testPanel"] button')!;
const back = () => panel()!.querySelector<HTMLButtonElement>('button[aria-label="戻る"]')!;
const bar = () => root.querySelector<HTMLElement>('[data-hub-bar]')!;
const focused = () => window.document.activeElement;
const tab = (name: string) => [...root.querySelectorAll<HTMLButtonElement>('[data-hub-pages] button')].find(b => b.textContent!.trim() === name)!;

async function open(): Promise<void> {
	main().scrollTop = 300;
	row().focus();
	row().click();
	await settle();
	expect(panel()).not.toBeNull();
}

describe.each([['本体の画面', false], ['ウィンドウの中', true]])('パネルの開閉（%s）', (_, inWindow) => {
	test('行を押すとパネルに差し替わり、ヒーローとタブは残る。本文の先頭から見せ、フォーカスは見出し', async () => {
		await mount(PAGE, { inWindow });
		await open();
		expect(trail).toEqual([PAGE, PANEL]);
		expect(panel()!.querySelector('h2')!.textContent).toBe('パネルの名前');
		expect(panel()!.querySelector('[data-inside]')).not.toBeNull();
		expect(root.querySelector('h1')).not.toBeNull();
		expect(tab('ノートの表示').getAttribute('aria-current')).toBe('page');
		expect(root.querySelector('[data-setting]')).toBeNull();
		expect(main().scrollTop).toBe(0);
		expect(focused()).toBe(panel()!.querySelector('h2'));
	});

	test.each([['パネルの「戻る」', () => back().click()], ['ブラウザーかウィンドウの「戻る」', goBack]])('%s で、開く前の位置と、開いた行へ戻る', async (_name, leave) => {
		await mount(PAGE, { inWindow });
		await open();
		leave();
		await settle();
		expect(panel()).toBeNull();
		expect(router.getCurrentFullPath()).toBe(PAGE);
		expect(main().scrollTop).toBe(300);
		expect(focused()).toBe(row());
	});

	test('URL を直接開いたときの「戻る」は、ページに置き換える。そのあと戻っても、パネルへ戻らない', async () => {
		await mount(PANEL, { inWindow, before: ['/notes'] });
		expect(panel()).not.toBeNull();
		back().click();
		await settle();
		expect(window.history.back).not.toHaveBeenCalled();
		expect(trail).toEqual(['/notes', PAGE]);
		expect(panel()).toBeNull();
		expect(focused()).toBe(row());
	});

	test('ほかの画面からパネルへ直接来たときも、前の画面ではなくページに移る', async () => {
		await mount(PAGE, { inWindow });
		await open();
		goBack();
		await settle();
		router.pushByPath('/settings', 'forcePage');
		await settle();
		router.pushByPath(PANEL, 'forcePage');
		await settle();
		back().click();
		await settle();
		expect(trail).toEqual([PAGE, '/settings', PAGE]);
	});

	test('開いて戻るのを繰り返しても、履歴は増え続けない', async () => {
		await mount(PAGE, { inWindow });
		for (let i = 0; i < 4; i++) {
			await open();
			back().click();
			await settle();
		}
		expect(trail).toEqual(inWindow ? [PAGE, PAGE] : [PAGE]);
		// ウィンドウの「戻る」で重なりが消えたあとも、開けば戻れる
		if (inWindow) goBack();
		await open();
		goBack();
		await settle();
		expect(trail).toEqual([PAGE]);
		expect(panel()).toBeNull();
	});

	test('選んでいるタブを押しても、パネルを閉じてページに戻る。ほかのタブはそのまま移る', async () => {
		await mount(PAGE, { inWindow });
		await open();
		tab('ノートの表示').click();
		await settle();
		expect(panel()).toBeNull();
		await open();
		tab('画像と動画').click();
		await settle();
		expect(panel()).toBeNull();
		expect(focused()).toBe(root.querySelector('h1'));
		goBack();
		await settle();
		expect(panel()).not.toBeNull();
		back().click();
		await settle();
		expect(router.getCurrentFullPath()).toBe(PAGE);
	});
});

test('続けて 2 回押しても、1 つしか戻らない', async () => {
	await mount(PAGE, { before: ['/notes'] });
	await open();
	for (const detail of [1, 2]) back().dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
	await settle();
	expect(trail).toEqual(['/notes', PAGE]);
});

test('上の帯は、パネルの名前を出し、「戻る」でパネルを閉じる', async () => {
	await mount(PAGE);
	await open();
	expect(bar().textContent).toContain('パネルの名前');
	bar().querySelector<HTMLButtonElement>('button[aria-label="戻る"]')!.click();
	await settle();
	expect(trail).toEqual([PAGE]);
	expect(bar().textContent).not.toContain('パネルの名前');
});

describe('出せない ?open は、ふつうにページを出す', () => {
	const change = (key: string, patch: Partial<SettingDef>) => Object.assign(defs.get(key)!, patch);

	test.each<[string, string, Partial<SettingDef>]>([
		['無い鍵', `${PAGE}?open=nothing`, {}],
		['nav でない鍵', `${PAGE}?open=gap`, {}],
		['when が false', PANEL, { when: () => false }],
		['今の UI で効かない', PANEL, { uis: ['v'] }],
		['開く先が無い', PANEL, { panel: undefined }],
		['ほかのページの物', '/settings/timeline/media?open=testPanel', {}],
		['ホーム', '/settings?open=testPanel', {}],
	])('%s', async (_, path, patch) => {
		change('testPanel', patch);
		expect(hubPanelAt(path)).toBeNull();
		await mount(path);
		expect(panel()).toBeNull();
		expect(load).not.toHaveBeenCalled();
		expect(root.querySelector('h1')).not.toBeNull();
	});

	test('行を置いたページなら、持ち主のページでなくても開く', () => {
		change('testPanel', { page: 'timeline/media' });
		expect(hubPanelAt(PANEL)?.key).toBe('testPanel');
	});
});

test('検索で選ぶと、パネルではなく行を示す', async () => {
	await mount(`${PANEL}&focusSetting=testPanel`);
	expect(panel()).toBeNull();
	expect(focused()).toBe(row());
	await open();
	router.pushByPath(`${PAGE}?focusSetting=gap`, 'forcePage');
	await settle();
	expect(panel()).toBeNull();
	expect(focused()!.closest<HTMLElement>('[data-setting]')!.dataset.setting).toBe('gap');
});

test('ワードの一覧を検索で選ぶと、先頭の「削除」ではなく入力欄へ', async () => {
	const value = [['a']];
	defs.set('testWords', { key: 'testWords', page: 'timeline/note', label: 'ワード', kind: 'custom', resettable: false, store: { get: () => value, set: async () => {}, reset: async () => {}, initial: () => [], snapshot: () => async () => {}, prefKeys: [] } });
	pageOf('timeline/note')!.groups.at(-1)!.rows.push({ as: 'words', key: 'testWords', icon: 'ti ti-fold', placeholder: '' });
	try {
		await mount(`${PAGE}?focusSetting=testWords`);
		expect(root.querySelector('[data-setting="testWords"] button')!.getAttribute('aria-label')).toBe('「a」を削除');
		expect(focused()).toBe(root.querySelector('[data-setting="testWords"] input'));
	} finally {
		defs.delete('testWords');
	}
});

test('読み込みの間と失敗を見せ、再試行で開ける', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const first = Promise.withResolvers<any>();
	load.mockReturnValueOnce(first.promise);
	await mount(PANEL);
	expect(panel()!.querySelector('[role="status"]')!.getAttribute('aria-label')).toBe('読み込み中');
	first.reject(new Error('offline'));
	await settle();
	const alert = panel()!.querySelector('[role="alert"]')!;
	expect(alert.textContent).toContain('読み込めませんでした');
	const retry = [...alert.querySelectorAll('button')].find(b => b.textContent!.includes('再試行'))!;
	retry.focus();
	retry.click();
	await settle();
	expect(load).toHaveBeenCalledTimes(2);
	expect(panel()!.querySelector('[data-inside]')).not.toBeNull();
	expect(panel()!.querySelector('[role="alert"]')).toBeNull();
	expect(focused()).toBe(panel()!.querySelector('h2'));
});

test('製品の部品の色は、パネルの中身にだけ付ける', async () => {
	await mount(PANEL);
	const themed = [...root.querySelectorAll<HTMLElement>('[style]')].filter(el => el.style.getPropertyValue('--MI_THEME-panel') !== '');
	expect(themed).toHaveLength(1);
	expect(panel()!.contains(themed[0])).toBe(true);
	expect(themed[0].querySelector('[data-inside]')).not.toBeNull();
	// 端末の明暗で選ばれる、仮のテーマ
	expect(['night', 'day'].map(theme => hubProductVars(theme as 'night' | 'day')['--MI_THEME-panel'])).toContain(themed[0].style.getPropertyValue('--MI_THEME-panel'));
});
