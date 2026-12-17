/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp } from 'vue';
import type { RouteDef } from '@/lib/nirax.js';
import type { PreferencesManager } from '@/preferences/manager.js';
import type { Router } from '@/router.js';
import type { MenuItem } from '@/types/menu.js';
import { createAccountServer, createPreferFixture } from '@/settings/test-fixtures.js';

// 「プライバシー」と「ミュートとブロック」を、枠・部品・保存まで本物で動かし、送る・送らないの境目を、API に届いた引数で確かめる
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown, mainRouter: {} as unknown }));
const mocks = vi.hoisted(() => ({
	os: {
		waiting: vi.fn(() => () => {}), alert: vi.fn(), select: vi.fn(), actions: vi.fn(), confirm: vi.fn(), popupMenu: vi.fn(), popup: vi.fn(), success: vi.fn(), contextMenu: vi.fn(),
		authenticateDialog: vi.fn(), apiWithDialog: vi.fn(), promiseDialog: vi.fn(), pickEmoji: vi.fn(), selectUser: vi.fn(),
	},
	// preferences/utility.ts は、読み込んだときに控えの一覧を聞く
	api: vi.fn(async (_endpoint: string, _params?: unknown): Promise<unknown> => []),
	updateMutedUserState: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', instanceName: 'Hataskey', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@/os.js', async () => ({ ...mocks.os, pageFolderTeleportCount: (await import('vue')).ref(0) }));
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ federation: 'all', enableConcrntSignin: true, policies: {} }) }));
vi.mock('@/i.js', async () => {
	const $i = (await import('vue')).reactive({} as Record<string, unknown>);
	return { $i, ensureSignin: () => $i, iAmAdmin: false };
});
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: (data: object) => { Object.assign($i!, data); }, getAccounts: async () => [] };
});
vi.mock('@/signout.js', () => ({ signout: vi.fn(), signoutAll: vi.fn() }));
vi.mock('@/stream.js', () => ({ useStream: vi.fn() }));
vi.mock('@/utility/muted-users.js', async importOriginal => ({ ...await importOriginal<object>(), updateMutedUserState: mocks.updateMutedUserState }));
vi.mock('@/utility/misskey-api.js', () => {
	const misskeyApi = (endpoint: string, params: Record<string, unknown>) => endpoint === 'i/update'
		? (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params)
		: mocks.api(endpoint, params);
	return { misskeyApi, misskeyApiGet: misskeyApi };
});
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('./scenes/index.js', () => ({ scenes: new Proxy({}, { get: () => ({ load: async () => ({ default: { render: () => null } }) }) }) }));
vi.mock('@/router.js', async () => {
	const { inject } = await import('vue');
	const { DI } = await import('@/di.js');
	return { get mainRouter() { return holder.mainRouter; }, useRouter: () => inject(DI.router) };
});

const { components } = await import('@/components/index.js');
const { directives } = await import('@/directives/index.js');
const { DI } = await import('@/di.js');
const { globalEvents } = await import('@/events.js');
const { i18n } = await import('@/i18n.js');
const { Nirax } = await import('@/lib/nirax.js');
const { forgetAutoDelete } = await import('@/settings/auto-delete.js');
const { settingDefs } = await import('@/settings/catalog.js');
const { flushAccount } = await import('@/settings/server-stores.js');
const { staged } = await import('@/settings/staged.js');
const { getHiddenReactions, hideReaction } = await import('@/utility/hidden-reactions.js');
const { default: Hub } = await import('./index.vue');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const server = createAccountServer();
holder.server = server;
const fixture = createPreferFixture();
let prefer: PreferencesManager;

const initial = {
	id: 'me', username: 'hata', host: null, name: 'はた太郎', avatarUrl: 'https://example.test/a', avatarDecorations: [], fields: [], securityKeysList: [],
	isLocked: false, followApprovalLocalSeconds: null, followApprovalRemoteSeconds: 0, makeNotesFollowersOnlyBefore: null, makeNotesHiddenBefore: null,
	mutedWords: [], hardMutedWords: [], mutedInstances: [], roles: [], policies: { chatAvailability: 'available' }, emojis: {}, onlineStatus: 'online',
};

const person = (id: string, more: object = {}) => ({ id, username: id, name: id, host: null, avatarUrl: `https://example.test/${id}`, avatarDecorations: [], emojis: {}, onlineStatus: 'unknown', badgeRoles: [], isBot: false, ...more });

const empty = { render: () => null };
const routes: RouteDef[] = [{ path: '/settings', component: empty, children: [{ path: '/:category/:page', component: empty }, { path: '/', component: empty }] }];
let router: Router;
let root: HTMLElement;
let unmount = () => {};

/** 段階ごとの返事。決めていない endpoint は空 */
let answers: Record<string, (params: any) => unknown>;

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, structuredClone(initial));
	server.reset(initial);
	answers = { 'i/auto-delete-settings': () => ({ autoDeleteNotesAfterDays: null, autoDeleteKeepFavorites: true }) };
	for (const mock of [...Object.values(mocks.os), mocks.api, mocks.updateMutedUserState]) (mock as ReturnType<typeof vi.fn>).mockReset();
	mocks.api.mockImplementation(async (endpoint: string, params: unknown) => endpoint in answers ? answers[endpoint](params) : []);
	mocks.os.waiting.mockReturnValue(() => {});
	mocks.os.popup.mockReturnValue({ dispose: vi.fn() });
	mocks.os.confirm.mockResolvedValue({ canceled: false });
	mocks.os.apiWithDialog.mockImplementation((endpoint: string, params: object) => mocks.api(endpoint, params));
	forgetAutoDelete();
	window.localStorage.removeItem('hiddenReactions');
});
afterEach(() => {
	unmount();
	unmount = () => {};
	staged.discard();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const settle = (ms = 8) => new Promise(resolve => window.setTimeout(resolve, ms));

async function mount(path: string): Promise<void> {
	router = new Nirax(routes, path, true, empty) as unknown as Router;
	holder.mainRouter = router;
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp(Hub);
	for (const [name, component] of Object.entries(components)) app.component(name, component);
	for (const [name, directive] of Object.entries(directives)) app.directive(name, directive);
	app.provide(DI.router, router);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await settle();
}

const panel = () => root.querySelector<HTMLElement>('[data-hub-panel]');

async function open(key: string): Promise<HTMLElement> {
	await mount(`/settings/${settingDefs.get(key)!.page}?open=${key}`);
	// 中身は、開くときに読み込む
	await vi.waitFor(() => {
		expect(panel()).not.toBeNull();
		expect(panel()!.querySelector('[class*="spin"]')).toBeNull();
	}, { timeout: 20_000 });
	await settle(30);
	return panel()!;
}

const button = (name: string, within: ParentNode = root) => [...within.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)!;
const row = (key: string) => root.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;
const field = (key: string) => row(key).querySelector('input')!;
const errorOf = (key: string) => row(key).querySelector('p[role="alert"]')!.textContent;

async function type(input: HTMLInputElement, value: string): Promise<void> {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	await settle();
}

async function leave(input: HTMLInputElement): Promise<void> {
	input.dispatchEvent(new Event('blur'));
	await settle();
}

async function enter(input: HTMLInputElement, init: KeyboardEventInit = {}): Promise<void> {
	input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...init }));
	await settle();
}

/** 最後に開いたメニューから選ぶ */
async function choose(text: string): Promise<void> {
	const items = mocks.os.popupMenu.mock.lastCall![0] as MenuItem[];
	(items.find(item => 'text' in item && item.text === text) as unknown as { action: () => void }).action();
	await settle();
}

const sentTo = (endpoint: string) => mocks.api.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params);

describe('パネルの中身', () => {
	const navs = [...settingDefs.values()].filter(def => /^(privacy|mute)\//.test(def.page) && def.kind === 'nav').map(def => def.key);

	test.each(navs)('%s は、誤りを出さずに描ける', async key => {
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		await prefer.commit('simpleUi.hideBotsInTimeline', true);
		const content = await open(key);
		expect(content.querySelector('[role="alert"]')).toBeNull();
		expect(content.textContent!.length).toBeGreaterThan(settingDefs.get(key)!.label.length);
		// 訳の Proxy は、開発のときだけ、Vue が印を確かめるのも知らせる
		expect(errors.mock.calls.map(call => String(call[0])).filter(text => !text.endsWith('__v_isRef'))).toEqual([]);
	}, 30_000);
});

test('チャットを使えないロールには、ダイレクトメッセージのタブを出さず、URL で開いても先頭のページを出す', async () => {
	const tabs = () => [...root.querySelectorAll('[data-hub-pages] button')].map(tab => tab.textContent!.trim());
	await mount('/settings/privacy/dm');
	expect(tabs()).toContain(i18n.ts.directMessage);
	expect(row('chatScope')).not.toBeNull();
	unmount();
	$i.policies.chatAvailability = 'unavailable';
	await mount('/settings/privacy/dm');
	expect(tabs()).not.toContain(i18n.ts.directMessage);
	expect(row('chatScope')).toBeNull();
	expect(row('online')).not.toBeNull();
});

describe('自動で削除するまでの日数', () => {
	const PATH = '/settings/privacy/cp';
	const sent = () => sentTo('i/update-auto-delete-settings');
	const warning = () => row('autoDelete').textContent!.includes('削除したノートは元に戻せません。');

	test('ほかのページでは読み込まない', async () => {
		await mount('/settings/privacy/past');
		expect(sentTo('i/auto-delete-settings')).toEqual([]);
	});

	test('打っている間は保存せず、離れるか Enter で保存する', async () => {
		await mount(PATH);
		expect(warning()).toBe(false);
		await type(field('autoDelete'), '3');
		await type(field('autoDelete'), '30');
		expect(sent()).toEqual([]);
		expect(warning()).toBe(true);
		await enter(field('autoDelete'), { keyCode: 229 });
		expect(sent()).toEqual([]);
		await enter(field('autoDelete'));
		await leave(field('autoDelete'));
		expect(sent()).toEqual([{ autoDeleteNotesAfterDays: 30 }]);
		expect(warning()).toBe(true);
		await type(field('autoDelete'), '');
		await leave(field('autoDelete'));
		expect(sent()).toEqual([{ autoDeleteNotesAfterDays: 30 }, { autoDeleteNotesAfterDays: null }]);
		expect(warning()).toBe(false);
	});

	test.each(['0', '3651', '1.5', 'abc', '-1'])('%s は保存せず、理由を出す', async text => {
		await mount(PATH);
		await type(field('autoDelete'), text);
		await leave(field('autoDelete'));
		expect(sent()).toEqual([]);
		expect(errorOf('autoDelete')).toContain('3650');
		expect(field('autoDelete').value).toBe(text);
		await type(field('autoDelete'), '５');
		expect(errorOf('autoDelete')).toBe('');
		await leave(field('autoDelete'));
		expect(sent()).toEqual([{ autoDeleteNotesAfterDays: 5 }]);
		expect(field('autoDelete').value).toBe('5');
	});

	test('読み込めなければ変えられず、再試行で直る', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const good = answers['i/auto-delete-settings'];
		answers['i/auto-delete-settings'] = () => { throw new Error('offline'); };
		await mount(PATH);
		expect(field('autoDelete').disabled).toBe(true);
		answers['i/auto-delete-settings'] = good;
		button(i18n.ts.retry, row('autoDelete')).click();
		await settle();
		expect(field('autoDelete').disabled).toBe(false);
		expect(button(i18n.ts.retry, row('autoDelete'))).toBeUndefined();
	});
});

describe('過去のノート', () => {
	const PATH = '/settings/privacy/past';
	const options = i18n.ts._hata._settingsHub._privacy._options;
	const pick = async (key: string, text: string) => {
		row(key).querySelector('button')!.click();
		await settle();
		await choose(text);
	};
	const stagedOf = (key: string) => staged.has(key) ? staged.valueOf(settingDefs.get(key)!) : undefined;

	test('期間は、選ぶとためる。注意も出る', async () => {
		await mount(PATH);
		expect(row('pastPrivate').textContent).not.toContain(i18n.ts._accountSettings.mayNotEffectSomeSituations);
		await pick('pastPrivate', i18n.ts.oneWeek);
		expect(stagedOf('pastPrivate')).toBe(-604800);
		expect(row('pastPrivate').textContent).toContain(i18n.ts._accountSettings.makeNotesHiddenBeforeDescription);
		expect(row('pastPrivate').textContent).toContain(i18n.ts._accountSettings.mayNotEffectSomeSituations);
		expect(server.sent).toEqual([]);
		await pick('pastPrivate', i18n.ts.none);
		expect(staged.size.value).toBe(0);
	});

	test('月数は、決めるまでためない', async () => {
		await mount(PATH);
		await pick('pastFollowers', options.months);
		expect(staged.size.value).toBe(0);
		await type(field('pastFollowers'), '1');
		await type(field('pastFollowers'), '12');
		expect(staged.size.value).toBe(0);
		await leave(field('pastFollowers'));
		// 12 か月は「1年」と同じ値
		expect(stagedOf('pastFollowers')).toBe(-31104000);
		await pick('pastFollowers', options.months);
		await type(field('pastFollowers'), '0');
		await enter(field('pastFollowers'));
		expect(stagedOf('pastFollowers')).toBe(-31104000);
		expect(errorOf('pastFollowers')).toBe(i18n.ts.invalidValue);
		await type(field('pastFollowers'), '２');
		await enter(field('pastFollowers'));
		expect(stagedOf('pastFollowers')).toBe(-5184000);
		expect(field('pastFollowers').value).toBe('2');
	});

	test('日付は、決めるまでためない。空のまま離れると、前の値に戻る', async () => {
		$i.makeNotesFollowersOnlyBefore = -604800;
		await mount(PATH);
		await pick('pastFollowers', options.date);
		expect(field('pastFollowers').type).toBe('date');
		await leave(field('pastFollowers'));
		expect(row('pastFollowers').querySelector('input')).toBeNull();
		expect(row('pastFollowers').querySelector('button')!.textContent).toContain(i18n.ts.oneWeek);
		expect(staged.size.value).toBe(0);
		await pick('pastFollowers', options.date);
		await type(field('pastFollowers'), '0202-01-01');
		await type(field('pastFollowers'), '2024-01-01');
		expect(staged.size.value).toBe(0);
		await leave(field('pastFollowers'));
		expect(stagedOf('pastFollowers')).toBe(new Date(2024, 0, 1).getTime() / 1000);
		staged.discard();
		await settle();
		expect(row('pastFollowers').querySelector('input')).toBeNull();
	});
});

describe('新しいアカウントの承認制', () => {
	const inputs = () => [...panel()!.querySelectorAll('input')].filter(input => input.type === 'number');

	test('期間は、打ち終えてから変えた方だけを送る。正しくない期間は送らない', async () => {
		$i.followApprovalLocalSeconds = 86400;
		await open('lockNew');
		expect(inputs()).toHaveLength(1);
		await type(inputs()[0], '0');
		await settle(1100);
		flushAccount();
		await settle();
		expect(server.sent).toEqual([]);
		expect(panel()!.textContent).toContain(i18n.ts._followApproval.invalidPeriod);
		await type(inputs()[0], '3');
		expect(server.sent).toEqual([]);
		await settle(1100);
		flushAccount();
		await settle();
		expect(server.sent).toEqual([{ followApprovalLocalSeconds: 3 * 86400 }]);
	});

	test('打ってすぐ承認制の解除を反映しても、期間が先に送られる', async () => {
		Object.assign($i, { isLocked: true, followApprovalLocalSeconds: 86400 });
		staged.stage(settingDefs.get('locked')!, false);
		await open('lockNew');
		await type(inputs()[0], '2');
		inputs()[0].dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		expect(await staged.apply()).toBe(true);
		expect(server.sent).toEqual([{ followApprovalLocalSeconds: 2 * 86400 }, { isLocked: false }]);
	});

	test('打ってすぐ閉じても、保存する', async () => {
		$i.followApprovalLocalSeconds = 86400;
		await open('lockNew');
		await type(inputs()[0], '2');
		button(i18n.ts.goBack, panel()!).click();
		await settle(30);
		unmount();
		unmount = () => {};
		flushAccount();
		await settle();
		expect(server.sent).toEqual([{ followApprovalLocalSeconds: 2 * 86400 }]);
	});

	test('承認制がオンの間は、効かないことを示して触れないようにする', async () => {
		$i.isLocked = true;
		await open('lockNew');
		expect(panel()!.textContent).toContain(i18n.ts._followApproval.inactiveDescription);
		expect(panel()!.querySelector('[inert]')).not.toBeNull();
	});
});

describe('ミュートとブロックの一覧', () => {
	const createdAt = '2026-01-01T00:00:00.000Z';
	const rows = () => panel()!.querySelectorAll('[data-user-row]').length;
	const release = (name: string) => [...panel()!.querySelectorAll('button')].find(b => b.getAttribute('aria-label')?.startsWith(name))!;

	test.each([
		['mutedUsers', 'mute/list', 'mute/delete', 'mutee', i18n.ts.unmute],
		['renoteMuted', 'renote-mute/list', 'renote-mute/delete', 'mutee', i18n.ts.renoteUnmute],
		['blocked', 'blocking/list', 'blocking/delete', 'blockee', i18n.ts.unblock],
	])('%s の解除は 1 回だけ送り、できたら行が消える', async (key, list, remove, field, name) => {
		const unblocked = vi.fn();
		globalEvents.on('userBlockingChanged', unblocked);
		answers[list] = () => [{ id: 'x1', createdAt, expiresAt: null, [field]: person('u1') }, { id: 'x2', createdAt, expiresAt: null, [field]: person('u2') }];
		await open(key);
		expect(rows()).toBe(2);
		const reply = Promise.withResolvers<void>();
		answers[remove] = () => reply.promise;
		release(name).click();
		await choose(name);
		await choose(name);
		expect(release(name).disabled).toBe(true);
		expect(rows()).toBe(2);
		reply.resolve();
		await settle();
		expect(sentTo(remove)).toEqual([{ userId: 'u1' }]);
		expect(rows()).toBe(1);
		expect(mocks.updateMutedUserState.mock.calls).toEqual(key === 'mutedUsers' ? [['u1', false]] : []);
		expect(unblocked.mock.calls).toEqual(key === 'blocked' ? [[{ userId: 'u1' }]] : []);
		globalEvents.off('userBlockingChanged', unblocked);
	});

	test('解除できなければ、行は残り、もう一度押せる', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		answers['mute/list'] = () => [{ id: 'x1', createdAt, expiresAt: '2027-01-01T00:00:00.000Z', mutee: person('u1') }];
		answers['mute/delete'] = () => { throw new Error('offline'); };
		await open('mutedUsers');
		expect(panel()!.textContent).toContain('2027');
		release(i18n.ts.unmute).click();
		await choose(i18n.ts.unmute);
		expect(rows()).toBe(1);
		expect(release(i18n.ts.unmute).disabled).toBe(false);
		expect(mocks.updateMutedUserState).not.toHaveBeenCalled();
	});

	test('読み込めなければ、聞き直せる', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		answers['blocking/list'] = () => { throw new Error('offline'); };
		await open('blocked');
		answers['blocking/list'] = () => [{ id: 'x1', createdAt, blockee: person('u1') }];
		button(i18n.ts.retry, panel()!).click();
		await settle(30);
		expect(rows()).toBe(1);
	});
});

describe('ミュートする絵文字', () => {
	test('追加は今の一覧の後ろに足し、重なりは知らせ、外すときは確かめる', async () => {
		await prefer.commit('mutingEmojis', [':a:']);
		await open('muteEmoji');
		mocks.os.pickEmoji.mockResolvedValue(':b@.:');
		button(i18n.ts.add, panel()!).click();
		await settle();
		expect(prefer.s.mutingEmojis).toEqual([':a:', ':b:']);
		button(i18n.ts.add, panel()!).click();
		await settle();
		expect(prefer.s.mutingEmojis).toEqual([':a:', ':b:']);
		expect(mocks.os.alert).toHaveBeenCalledTimes(1);
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		button(`${i18n.ts.emojiUnmute}: :a:`, panel()!).click();
		await settle();
		expect(prefer.s.mutingEmojis).toHaveLength(2);
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		button(`${i18n.ts.emojiUnmute}: :a:`, panel()!).click();
		await settle();
		expect(prefer.s.mutingEmojis).toEqual([':b:']);
	});
});

describe('表示を許可する Bot', () => {
	const ids = () => prefer.s['simpleUi.botAllowlist'];

	test('Bot でない物と消えた物は、保存した一覧からも外す', async () => {
		await prefer.commit('simpleUi.hideBotsInTimeline', true);
		await prefer.commit('simpleUi.botAllowlist', ['bot1', 'human', 'gone']);
		answers['users/show'] = () => [person('bot1', { isBot: true }), person('human')];
		await open('botAllow');
		expect(ids()).toEqual(['bot1']);
		expect(panel()!.querySelectorAll('[data-user-row]')).toHaveLength(1);
		mocks.os.selectUser.mockResolvedValue(person('human'));
		button(i18n.ts.add, panel()!).click();
		await settle();
		expect(ids()).toEqual(['bot1']);
		expect(mocks.os.alert.mock.lastCall![0].type).toBe('warning');
		mocks.os.selectUser.mockResolvedValue(person('bot2', { isBot: true }));
		button(i18n.ts.add, panel()!).click();
		await settle();
		expect(ids()).toEqual(['bot1', 'bot2']);
		expect(panel()!.querySelectorAll('[data-user-row]')).toHaveLength(2);
	});

	test('読み込めなければ、保存した一覧に触らない', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await prefer.commit('simpleUi.hideBotsInTimeline', true);
		await prefer.commit('simpleUi.botAllowlist', ['bot1']);
		answers['users/show'] = () => { throw new Error('offline'); };
		await open('botAllow');
		expect(ids()).toEqual(['bot1']);
		expect(button(i18n.ts.add, panel()!)).toBeUndefined();
		expect(button(i18n.ts.retry, panel()!)).toBeDefined();
	});
});

describe('非表示にしたリアクション', () => {
	test('1 つずつ、ノートごと、すべてを戻せる', async () => {
		for (const [note, reaction] of [['n1', '❤'], ['n1', '🎉'], ['n2', '❤'], ['n3', '🍛']]) hideReaction(note, reaction);
		await open('hiddenReactions');
		const notes = () => panel()!.querySelectorAll('[data-hidden-note]').length;
		expect(notes()).toBe(3);
		button(`${i18n.ts.restore}: 🍛`, panel()!).click();
		await settle();
		expect(notes()).toBe(2);
		button(i18n.ts._hata._hiddenReactions.restoreAll, panel()!).click();
		await settle();
		expect(mocks.os.confirm).toHaveBeenCalledTimes(1);
		expect(notes()).toBe(1);
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		button(i18n.ts._hata._hiddenReactions.clearAll, panel()!).click();
		await settle();
		expect(notes()).toBe(1);
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		button(i18n.ts._hata._hiddenReactions.clearAll, panel()!).click();
		await settle();
		expect(getHiddenReactions()).toEqual([]);
		expect(panel()!.textContent).toContain(i18n.ts._hata._hiddenReactions.empty);
	});
});
