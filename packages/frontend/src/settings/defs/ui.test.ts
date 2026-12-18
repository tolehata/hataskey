/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { Component } from 'vue';
import type { SettingRow } from '../catalog.js';
import type { Feed } from '../rss-feeds.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目・保存先・反映の待ちは本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { alert: vi.fn(), actions: vi.fn(), confirm: vi.fn(), popupMenu: vi.fn() },
	suggestReload: vi.fn(),
	api: vi.fn(),
	pushByPath: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { federation: 'all', policies: {} } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: (data: object) => { Object.assign($i!, data); } };
});
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: mocks.pushByPath } }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => endpoint.startsWith('hata/ui-c/') ? mocks.api(endpoint, params) : (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params),
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());
vi.mock('@/navbar.js', () => ({ navbarItemDef: Object.fromEntries(['notifications', 'externalNotifications', 'drive', 'search'].map(id => [id, { title: id, icon: 'ti ti-x' }])) }));
vi.mock('@/components/HataAppNavIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', async () => {
	const { h: create } = await import('vue');
	return { default: { render(this: any) { return create('button', this.$slots.default?.()); } } };
});
vi.mock('@/ui/chat/workspace.js', async () => {
	const { shallowRef } = await import('vue');
	const workspace = shallowRef<Record<string, unknown> | null>(null);
	return { workspace, editWorkspace: vi.fn(async (change: (next: Record<string, unknown>) => void) => {
		const next = { showWidgets: true, ...workspace.value };
		change(next);
		workspace.value = next;
	}) };
});

const { hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs } = await import('../catalog.js');
const { createSettingChanger, settingChangerKey } = await import('../change.js');
const { staged } = await import('../staged.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { workspace, editWorkspace } = await import('@/ui/chat/workspace.js') as unknown as { workspace: { value: Record<string, unknown> | null }; editWorkspace: ReturnType<typeof vi.fn> };
const { default: SetRows } = await import('@/components/settings-hub/SetRows.vue');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const server = createAccountServer();
holder.server = server;

// 付表の「画面の構成」（UI ごとの設定を除く）と、サイドメニューに統合した navMenu
const KEYS: Record<string, string[]> = {
	'ui/kind': ['ui', 'foldable', 'deviceKind'],
	'ui/nav': ['topNav', 'bottomNav', 'sideStudio', 'navMenu', 'tabBarBottom'],
	'ui/rss': ['rssAt', 'rssFeeds', 'sRssAuto', 'sRssSec', 'sRssRead'],
	'ui/parts': ['widgetAt', 'clockAt', 'onlineAt'],
};

const MOBILE_ORDER = 'hataskeyUi3MobileOrder';
const initial = { id: 'me', username: 'hata', name: 'はた', policies: { canUseUiC: true, ltlAvailable: true, gtlAvailable: true, btlAvailable: true } };

const fixture = createPreferFixture();
const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {});
const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;
let unmount = () => {};

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, structuredClone(initial));
	server.reset(initial);
	changer = createSettingChanger();
	for (const mock of [...Object.values(mocks.os), mocks.suggestReload, mocks.api, mocks.pushByPath, assign, reload]) mock.mockClear();
	mocks.os.confirm.mockResolvedValue({ canceled: false });
	mocks.os.actions.mockResolvedValue({ canceled: true });
	mocks.api.mockResolvedValue({ layout: null, revision: 0 });
	workspace.value = null;
	editWorkspace.mockClear();
	use('simple');
});
afterEach(() => {
	unmount();
	unmount = () => {};
	staged.discard();
	setActiveUi(undefined);
	window.localStorage.clear();
});

function use(ui: string): void {
	window.localStorage.setItem('ui', ui);
}

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

const change = (key: string, value: unknown) => changer.change(def(key), value);
const valueOf = (key: string) => changer.valueOf(def(key));
const undo = async () => {
	await vi.waitFor(() => expect(changer.notice.value?.undo).toBeDefined());
	await changer.notice.value!.undo!();
};

function keysInRows(rows: readonly SettingRow[]): string[] {
	return rows.flatMap(row => row.as === 'note' ? [] : 'rows' in row ? keysInRows(row.rows) : 'items' in row && Array.isArray(row.items) ? row.items.map(item => item.key) : 'key' in row ? [row.key] : []);
}

const mountRows = (path: string) => mount(SetRows, { rows: pageOf(path)!.groups.flatMap(group => group.rows) });

async function mount(component: Component, props: Record<string, unknown> = {}): Promise<HTMLElement> {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(component, props) });
	app.provide(settingChangerKey, changer);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await nextTick();
	return root;
}

test('付表の 4 ページの 15 の鍵と navMenu が、定義とページの両方にある', () => {
	const category = settingCategories.find(c => c.id === 'ui')!;
	// 「UI ごとの設定」は ui-each.test.ts
	expect(category.pages.map(page => page.path)).toEqual([...Object.keys(KEYS), 'ui/each']);
	for (const [path, keys] of Object.entries(KEYS)) {
		expect([...settingDefs.values()].filter(d => d.page === path).map(d => d.key).sort(), path).toEqual([...keys].sort());
		for (const key of keys) expect(hasRowOf(category, pageOf(path)!, key), key).toBe(true);
	}
	expect(Object.values(KEYS).flat()).toHaveLength(16);
	expect(keysInRows(pageOf('ui/parts')!.groups.flatMap(group => group.rows))).toContain('rssAt');
});

describe('使用する UI', () => {
	const choose = (ui: string) => def('ui').choose!(ui);

	test('確認してから保存し、画面ごと移る', async () => {
		await choose('s');
		expect(mocks.os.confirm).toHaveBeenCalledTimes(1);
		expect(window.localStorage.getItem('ui')).toBe('hataskey3');
		expect(assign).toHaveBeenCalledWith('/');
	});

	test('確認でキャンセルすると、何も変えない', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await choose('v');
		expect(mocks.os.confirm.mock.calls[0][0].text).toContain('3D');
		expect(window.localStorage.getItem('ui')).toBe('simple');
		expect([assign.mock.calls.length, reload.mock.calls.length]).toEqual([0, 0]);
	});

	test('ためた変更があれば、反映するかを聞く。キャンセルなら UI も変えない', async () => {
		await change('name', '新しい名前');
		expect(staged.size.value).toBe(1);
		await choose('s');
		expect(mocks.os.actions).toHaveBeenCalledTimes(1);
		expect(window.localStorage.getItem('ui')).toBe('simple');
		expect([assign.mock.calls.length, reload.mock.calls.length]).toEqual([0, 0]);
		expect(staged.size.value).toBe(1);
		expect(server.sent).toEqual([]);
	});

	test('使えない UI C は選べない', async () => {
		$i.policies.canUseUiC = false;
		const root = await mountRows('ui/kind');
		const card = root.querySelector<HTMLButtonElement>('[data-setting="ui"] [data-ui="c"]')!;
		expect(card.disabled).toBe(true);
		expect(card.querySelector('[data-set-lock]')).not.toBeNull();
		await choose('c');
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		expect(window.localStorage.getItem('ui')).toBe('simple');
	});

	test('Misskey UI は、標準とデッキのどちらかを選ぶ', async () => {
		mocks.os.actions.mockResolvedValue({ canceled: false, result: 'deck' });
		await choose('misskey');
		expect(window.localStorage.getItem('ui')).toBe('deck');
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		expect(reload).toHaveBeenCalledTimes(1);
		// 使っている間に、もう一方へも替えられる
		mocks.os.actions.mockResolvedValue({ canceled: false, result: 'default' });
		await choose('misskey');
		expect(window.localStorage.getItem('ui')).toBe('default');
	});

	test('今の UI を選んでも、何も起きない。一時的に表示している UI なら保存する', async () => {
		await choose('simple');
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		setActiveUi('hataskey3');
		await choose('s');
		expect(window.localStorage.getItem('ui')).toBe('hataskey3');
	});

	test('カードを押すと、保存の知らせは出さずに確認へ進む', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		const root = await mountRows('ui/kind');
		const card = (ui: string) => root.querySelector<HTMLButtonElement>(`[data-setting="ui"] [data-ui="${ui}"]`)!;
		expect(card('simple').getAttribute('aria-checked')).toBe('true');
		expect(card('s').querySelector('img')!.getAttribute('src')).toBe('/client-assets/settings/ui-s-light.jpg');
		card('s').click();
		await vi.waitFor(() => expect(mocks.os.confirm).toHaveBeenCalledTimes(1));
		expect(changer.notice.value).toBeNull();
	});
});

describe('タイムラインのタブ', () => {
	test('並びを変えると、見えない物と絵は残り、UI S の端末の並びは消える。元に戻すと全部戻る', async () => {
		const nav = prefer.s['simpleUi.topNav'].map(item => item.id === 'local' ? { ...item, icon: 'ti ti-star' } : item);
		await prefer.commit('simpleUi.topNav', nav);
		await prefer.commit('simpleUi.showTrendingTab', true);
		window.localStorage.setItem(MOBILE_ORDER, '{"ids":[]}');
		const before = JSON.stringify([prefer.s['simpleUi.topNav'], prefer.s['simpleUi.extraTabOrder']]);
		const tabs: string[] = valueOf('topNav');
		expect(tabs.filter(id => id !== 'hatady')).toEqual(['following', 'local', 'mixed', 'trending']);

		await change('topNav', ['trending', 'mixed', 'local', 'following']);
		expect(valueOf('topNav')).toEqual(['trending', 'mixed', 'local', 'following']);
		expect(prefer.s['simpleUi.topNav'].map(item => [item.id, item.visible])).toEqual([['mixed', true], ['local', true], ['social', false], ['following', true]]);
		expect(prefer.s['simpleUi.topNav'][1].icon).toBe('ti ti-star');
		expect(window.localStorage.getItem(MOBILE_ORDER)).toBeNull();

		await undo();
		expect(JSON.stringify([prefer.s['simpleUi.topNav'], prefer.s['simpleUi.extraTabOrder']])).toBe(before);
		expect(window.localStorage.getItem(MOBILE_ORDER)).toBe('{"ids":[]}');
	});

	test('隠した物を出すと並びの最後に入り、Hatady は別のスイッチで変わる', async () => {
		use('hataskey3');
		await change('topNav', ['following', 'hatady', 'social']);
		expect(valueOf('topNav')).toEqual(['following', 'hatady', 'social']);
		expect([prefer.s['simpleUi.showTrendingTab'], prefer.s['simpleUi.showHatadyTab']]).toEqual([false, true]);
	});

	test('ロールで使えないタイムラインは出さず、保存した値も変えない', async () => {
		$i.policies.gtlAvailable = false;
		expect(valueOf('topNav')).not.toContain('mixed');
		await change('topNav', ['local', 'following']);
		expect(prefer.s['simpleUi.topNav'].find(item => item.id === 'mixed')!.visible).toBe(true);
		use('default');
		const root = await mountRows('ui/nav');
		expect(root.querySelector('[data-setting="topNav"]')!.textContent).not.toContain('グローバル');
		await change('topNav', ['home']);
		expect([prefer.s.enableGlobalTimeline, prefer.s.enableLocalTimeline, prefer.s.enableListTimeline]).toEqual([true, false, false]);
		expect(mocks.suggestReload).toHaveBeenCalled();
	});

	test('UI V は順番と表示するかを、自分の値に保存する', async () => {
		use('virtual');
		const nav = JSON.stringify(prefer.s['simpleUi.topNav']);
		expect(valueOf('topNav')).toEqual(['home', 'local', 'social', 'global', 'media', 'bubble']);
		await change('topNav', ['global', 'home', 'local']);
		expect(valueOf('topNav')).toEqual(['global', 'home', 'local']);
		expect([prefer.s.enableSocialTimeline, prefer.s.enableListTimeline]).toEqual([false, true]);
		expect(JSON.stringify(prefer.s['simpleUi.topNav'])).toBe(nav);
		await undo();
		expect(valueOf('topNav')).toEqual(['home', 'local', 'social', 'global', 'media', 'bubble']);
		expect(prefer.s['virtual.timelineOrder']).toEqual([]);
	});

	test('UI C には出さない', () => {
		use('code');
		expect([isSettingShown(def('topNav')), isSettingShown(def('bottomNav')), isSettingShown(def('sideStudio')), isSettingShown(def('navMenu'))]).toEqual([false, false, true, false]);
	});
});

describe('下部のバー', () => {
	test('UI S でまだ変えていなければ Hataskey UI の値を見せ、変えるまで書かない', async () => {
		await change('bottomNav', ['notifications', 'home']);
		expect(prefer.s.hataskeyUi3BottomNav).toBeNull();
		const simple = JSON.stringify(prefer.s['simpleUi.bottomNav']);
		use('hataskey3');
		expect(valueOf('bottomNav')).toEqual(['notifications', 'home']);
		expect(prefer.s.hataskeyUi3BottomNav).toBeNull();

		await change('bottomNav', ['home', 'widgets', 'notifications']);
		expect(valueOf('bottomNav')).toEqual(['home', 'widgets', 'notifications']);
		expect(prefer.s.hataskeyUi3BottomNav!.every(item => item.icon !== '' && item.label !== '' && typeof item.visible === 'boolean')).toBe(true);
		expect(JSON.stringify(prefer.s['simpleUi.bottomNav'])).toBe(simple);
		await undo();
		expect(prefer.s.hataskeyUi3BottomNav).toBeNull();
	});

	test('Hataskey UI は 4 つまで。UI S は 5 つまでで、ホームは外せない', async () => {
		const row = pageOf('ui/nav')!.groups.flatMap(group => group.rows).find(r => r.as === 'order')!;
		expect([row.max, row.fixed, row.items().length]).toEqual([4, undefined, 5]);
		use('hataskey3');
		expect([row.max, row.fixed]).toEqual([5, ['home']]);
	});
});

test('サイドメニューは、設定を開いている所で開く', async () => {
	const router = { pushByPath: vi.fn() };
	await def('sideStudio').run!({ router: router as never });
	expect(router.pushByPath).toHaveBeenCalledWith('/hata-side-studio');
	await def('sideStudio').run!();
	expect(mocks.pushByPath).toHaveBeenCalledWith('/hata-side-studio');
});

test('Misskey UI のサイドメニューは、変えるたびに保存する', async () => {
	use('default');
	await prefer.commit('menu', ['notifications', '-', 'drive', '-']);
	const root = await mount(await def('navMenu').panel!());
	const rows = () => [...root.querySelectorAll<HTMLElement>('[data-menu-id]')];
	expect(rows()).toHaveLength(4);

	rows()[2].querySelector('[data-grip]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
	expect(prefer.s.menu).toEqual(['notifications', 'drive', '-', '-']);
	await nextTick();
	await nextTick();
	expect(window.document.activeElement).toBe(rows()[1].querySelector('[data-grip]'));
	rows()[3].querySelector<HTMLElement>('[data-remove]')!.click();
	expect(prefer.s.menu).toEqual(['notifications', 'drive', '-']);

	await nextTick();
	[...root.querySelectorAll('button')].find(button => button.textContent!.includes('項目を追加'))!.click();
	const items = mocks.os.popupMenu.mock.calls[0][0] as { text: string; action: () => void }[];
	expect(items.map(item => item.text)).toEqual(['search', '分割線']);
	items[0].action();
	expect(prefer.s.menu).toEqual(['notifications', 'drive', '-', 'search']);
	await undo();
	await nextTick();
	expect(rows()).toHaveLength(3);
});

describe('RSS', () => {
	const feed = (id: string): Feed => ({ id, url: `https://${id}.example/feed`, name: id });
	const store = async (deck: string[], s: string[]) => {
		await prefer.commit('simpleUi.deckRssFeeds', deck.map(feed));
		await prefer.commit('hataskeyUi3RssFeeds', s.map(feed));
	};
	const saved = () => [prefer.s['simpleUi.deckRssFeeds'].map(f => f.id), prefer.s.hataskeyUi3RssFeeds.map(f => f.id)];

	test('合わせて 7 件から 1 件を削除すると、残りは元の側に残る。元に戻せる', async () => {
		await store(['a', 'b', 'c', 'd'], ['e', 'f', 'g']);
		const root = await mountRows('ui/rss');
		expect(root.querySelector('[data-field="new"]')).toBeNull();
		root.querySelector<HTMLElement>('[data-feed-id="b"] [data-action="remove"]')!.click();
		await vi.waitFor(() => expect(saved()).toEqual([['a', 'c', 'd'], ['e', 'f', 'g']]));
		await undo();
		expect(saved()).toEqual([['a', 'b', 'c', 'd'], ['e', 'f', 'g']]);
	});

	const type = (input: HTMLInputElement, text: string) => {
		input.value = text;
		input.dispatchEvent(new Event('input', { bubbles: true }));
	};
	const enter = (input: HTMLInputElement) => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

	test('追加・名前・URL・順番の変更は、両方に入る', async () => {
		await store(['a'], ['b']);
		const root = await mountRows('ui/rss');
		const input = root.querySelector<HTMLInputElement>('[data-field="new"]')!;
		const add = async (url: string) => {
			type(input, url);
			await nextTick();
			root.querySelector<HTMLButtonElement>('[data-setting="rssFeeds"] [type="submit"]')!.click();
			await nextTick();
		};
		await add('javascript:alert(1)');
		expect(root.querySelector('[data-setting="rssFeeds"] [role="alert"]')).not.toBeNull();
		await add('https://a.example/feed');
		expect(valueOf('rssFeeds')).toHaveLength(2);
		await add(' https://c.example/feed ');
		expect(saved()[0]).toEqual(saved()[1]);
		expect(prefer.s.hataskeyUi3RssFeeds.map(f => f.url)).toEqual(['b', 'a', 'c'].map(id => `https://${id}.example/feed`));

		const name = root.querySelector<HTMLInputElement>('[data-feed-id="a"] [data-field="name"]')!;
		type(name, '<b>天気</b>');
		enter(name);
		await nextTick();
		expect(prefer.s['simpleUi.deckRssFeeds'][1].name).toBe('<b>天気</b>');
		expect(name.value).toBe('<b>天気</b>');
		const url = root.querySelector<HTMLInputElement>('[data-feed-id="a"] [data-field="url"]')!;
		type(url, 'https://b.example/feed');
		enter(url);
		await nextTick();
		expect(url.getAttribute('aria-invalid')).toBe('true');
		expect(prefer.s['simpleUi.deckRssFeeds'][1].url).toBe('https://a.example/feed');
		type(url, 'https://d.example/feed');
		enter(url);
		expect(prefer.s['simpleUi.deckRssFeeds'][1].url).toBe('https://d.example/feed');

		root.querySelector<HTMLElement>('[data-feed-id="a"] [data-action="up"]')!.click();
		await nextTick();
		await nextTick();
		expect(saved().map(ids => ids.slice(0, 2))).toEqual([['a', 'b'], ['a', 'b']]);
		expect(window.document.activeElement).toBe(root.querySelector('[data-feed-id="a"] [data-action="down"]'));
	});

	test('フィードの無い UI で表示すると、もう片方のフィードを写す。元に戻すと、写した物も消える', async () => {
		await store(['a', 'b'], []);
		await change('rssAt', ['s']);
		expect([prefer.s['simpleUi.deckRssEnabled'], prefer.s.hataskeyUi3RssEnabled]).toEqual([false, true]);
		expect(saved()).toEqual([['a', 'b'], ['a', 'b']]);
		await undo();
		expect(prefer.s.hataskeyUi3RssEnabled).toBe(false);
		expect(saved()).toEqual([['a', 'b'], []]);
	});
});

describe('ウィジェット', () => {
	test('UI C は、ページを開くとサーバーの値を読むが、何も作らない', async () => {
		mocks.api.mockResolvedValue({ layout: { showWidgets: false }, revision: 3 });
		await pageOf('ui/parts')!.onShown!();
		expect(mocks.api.mock.calls.map(([endpoint]) => endpoint)).toEqual(['hata/ui-c/get']);
		expect(editWorkspace).not.toHaveBeenCalled();
		expect(valueOf('widgetAt')).toEqual(['simple', 's', 'misskey']);

		await change('widgetAt', ['simple', 's', 'c', 'misskey']);
		expect(workspace.value!.showWidgets).toBe(true);
		expect(valueOf('widgetAt')).toContain('c');
		expect(prefer.s.enableWidgetsArea).toBe(true);
		await undo();
		expect(workspace.value!.showWidgets).toBe(false);
	});

	test('Misskey UI の値は、使っている間だけ再読み込みを勧める', async () => {
		$i.policies.canUseUiC = false;
		await change('widgetAt', ['simple', 's']);
		expect(prefer.s.enableWidgetsArea).toBe(false);
		expect(mocks.suggestReload).not.toHaveBeenCalled();
		use('default');
		await undo();
		expect(prefer.s.enableWidgetsArea).toBe(true);
		expect(mocks.suggestReload).toHaveBeenCalledTimes(1);
		expect(editWorkspace).not.toHaveBeenCalled();
	});

	test('選べない UI には理由を出す', async () => {
		$i.policies.canUseUiC = false;
		const root = await mountRows('ui/parts');
		const locked = [...root.querySelectorAll<HTMLButtonElement>('[data-setting="widgetAt"] [data-ui]')].filter(card => card.disabled).map(card => card.dataset.ui);
		expect(locked).toEqual(['simple', 's', 'c', 'v']);
		expect(root.querySelectorAll('[data-setting="widgetAt"] [data-part="widget"]')).toHaveLength(4);
	});
});
