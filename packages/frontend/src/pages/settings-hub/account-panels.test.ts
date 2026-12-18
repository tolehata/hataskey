/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import type { RouteDef } from '@/lib/nirax.js';
import type { Router } from '@/router.js';
import { createAccountServer, createPreferFixture } from '@/settings/test-fixtures.js';

// 「アカウント」のパネルを、枠・部品・保存まで本物で動かし、送る・送らないの境目を、API に届いた引数で確かめる
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown, mainRouter: {} as unknown }));
const mocks = vi.hoisted(() => ({
	os: {
		waiting: vi.fn(() => () => {}), alert: vi.fn(), select: vi.fn(), actions: vi.fn(), confirm: vi.fn(), inputText: vi.fn(), popupMenu: vi.fn(), popup: vi.fn(), success: vi.fn(),
		authenticateDialog: vi.fn(), apiWithDialog: vi.fn(), promiseDialog: vi.fn(),
	},
	// preferences/utility.ts は、読み込んだときに控えの一覧を聞く
	api: vi.fn(async (_endpoint: string, _params?: unknown): Promise<unknown> => []),
	switchAccount: vi.fn(),
	removeAccount: vi.fn(),
	unisonReload: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', instanceName: 'Hataskey', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@/os.js', async () => ({ ...mocks.os, pageFolderTeleportCount: (await import('vue')).ref(0), claimZIndex: () => 1 }));
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ federation: 'all', enableEmail: true, enableConcrntSignin: false, policies: {} }) }));
vi.mock('@/i.js', async () => {
	const $i = (await import('vue')).reactive({} as Record<string, unknown>);
	return { $i, ensureSignin: () => $i, iAmAdmin: true };
});
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return {
		updateCurrentAccount: (data: object) => { Object.assign($i!, data); },
		getAccounts: async () => [{ host: 'example.test', id: 'me', username: 'hata', user: $i, token: 't' }, { host: 'example.test', id: 'sub', username: 'jiro', user: null, token: null }],
		switchAccount: mocks.switchAccount, removeAccount: mocks.removeAccount,
		login: vi.fn(), getAccountWithSigninDialog: vi.fn(), getAccountWithSignupDialog: vi.fn(),
	};
});
vi.mock('@/signout.js', () => ({ signout: vi.fn(), signoutAll: vi.fn() }));
vi.mock('@/stream.js', () => ({ useStream: vi.fn() }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload: mocks.unisonReload }));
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
vi.mock('./scenes/index.js', () => {
	const scene = { load: async () => ({ default: { render: () => null } }) };
	return { scenes: { timeline: scene, note: scene, buttons: scene, media: scene, arrival: scene, reply: scene, profile: scene, badges: scene, security: scene, accounts: scene, visibility: scene, discover: scene, message: scene, pastNotes: scene, mutedWords: scene, mutedUsers: scene, mutedReactions: scene, text: scene, glass: scene, scroll: scene, ui: scene, nav: scene, rss: scene, parts: scene, postForm: scene, picker: scene, receive: scene, toast: scene, push: scene, sound: scene, hata: scene, motion: scene, control: scene, lang: scene, data: scene, linkApi: scene, linkExt: scene, linkHata: scene, dataDrive: scene, dataBackup: scene, dataExport: scene, dataCache: scene } };
});
vi.mock('@/router.js', async () => {
	const { inject } = await import('vue');
	const { DI } = await import('@/di.js');
	return { get mainRouter() { return holder.mainRouter; }, useRouter: () => inject(DI.router) };
});

const { components } = await import('@/components/index.js');
const { directives } = await import('@/directives/index.js');
const { DI } = await import('@/di.js');
const { i18n } = await import('@/i18n.js');
const { instance } = await import('@/instance.js');
const { Nirax } = await import('@/lib/nirax.js');
const { settingDefs } = await import('@/settings/catalog.js');
const { forgetConcrntLink } = await import('@/settings/link-concrnt.js');
const { staged } = await import('@/settings/staged.js');
const { default: Hub } = await import('./index.vue');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const server = createAccountServer();
holder.server = server;
const fixture = createPreferFixture();

const initial = {
	id: 'me', username: 'hata', host: null, name: 'はた太郎', createdAt: '2026-01-01T00:00:00.000Z', avatarId: null, avatarUrl: 'https://example.test/a', avatarDecorations: [],
	fields: [{ name: 'Web', value: 'https://example.test' }, { name: '趣味', value: 'カレー' }],
	email: 'old@example.test', emailVerified: true, twoFactorEnabled: false, securityKeysList: [], alsoKnownAs: [], movedTo: null,
	roles: [], policies: { canUseNoteCharm: true, avatarDecorationLimit: 2 }, badgeRoles: [], emojis: {}, onlineStatus: 'online',
};

const empty = { render: () => null };
const routes: RouteDef[] = [{ path: '/settings', component: empty, children: [{ path: '/:category/:page', component: empty }, { path: '/', component: empty }] }];
let router: Router;
let root: HTMLElement;
let unmount = () => {};

/** 段階ごとの返事。決めていない endpoint は空 */
let answers: Record<string, (params: any) => unknown>;

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, structuredClone(initial));
	server.reset(initial);
	answers = {};
	for (const mock of [...Object.values(mocks.os), mocks.api, mocks.switchAccount, mocks.removeAccount, mocks.unisonReload]) (mock as ReturnType<typeof vi.fn>).mockReset();
	mocks.api.mockImplementation(async (endpoint: string, params: unknown) => endpoint in answers ? answers[endpoint](params) : []);
	mocks.os.waiting.mockReturnValue(() => {});
	mocks.os.popup.mockReturnValue({ dispose: vi.fn() });
	mocks.os.confirm.mockResolvedValue({ canceled: false });
	mocks.os.authenticateDialog.mockResolvedValue({ canceled: false, result: { password: 'secret-pass', token: '123456' } });
	mocks.os.apiWithDialog.mockImplementation((endpoint: string, params: object) => mocks.api(endpoint, params));
	mocks.os.promiseDialog.mockImplementation((promise: Promise<unknown>, _ok: unknown, failed: (err: unknown) => void) => { promise.catch(failed); });
	instance.enableConcrntSignin = false;
	instance.enableEmail = true;
	forgetConcrntLink();
});
afterEach(() => {
	staged.discard();
	unmount();
	unmount = () => {};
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
	await settle();
	return panel()!;
}

const button = (name: string, within: ParentNode = root) => [...within.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)!;
const inputs = () => [...panel()!.querySelectorAll('input')];

async function type(input: HTMLInputElement, value: string): Promise<void> {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	await settle();
}

async function applyTray(): Promise<void> {
	button(i18n.ts._hata._settingsHub._save.apply).click();
	await settle();
}

describe('パネルの中身', () => {
	const navs = [...settingDefs.values()].filter(def => def.page.startsWith('account/') && def.kind === 'nav').map(def => def.key);

	test.each(navs)('%s は、誤りを出さずに描ける', async key => {
		instance.enableConcrntSignin = true;
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		answers['users/stats'] = () => ({ notesCount: 12, driveUsage: 1024 });
		answers['hata/concrnt/signin/show'] = () => ({ linked: false });
		const content = await open(key);
		expect(content.querySelector('[role="alert"]')).toBeNull();
		expect(content.textContent!.length).toBeGreaterThan(settingDefs.get(key)!.label.length + 5);
		// 訳の Proxy は、開発のときだけ、Vue が印を確かめるのも知らせる
		expect(errors.mock.calls.map(call => String(call[0])).filter(text => !text.endsWith('__v_isRef'))).toEqual([]);
	}, 30_000);
});

describe('メールアドレス', () => {
	const sent = () => mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'i/update-email');

	test('「保存」を押すまで、本人確認も通信もしない。送ったあと、手元も変わる', async () => {
		answers['i/update-email'] = ({ email }) => ({ email, emailVerified: false });
		await open('email');
		const save = () => button(i18n.ts.save, panel()!);
		expect(save().disabled).toBe(true);
		await type(inputs()[0], 'new@example.test');
		inputs()[0].dispatchEvent(new Event('change', { bubbles: true }));
		inputs()[0].blur();
		await settle();
		expect(mocks.os.authenticateDialog).not.toHaveBeenCalled();
		save().click();
		save().click();
		await settle();
		expect(mocks.os.authenticateDialog).toHaveBeenCalledTimes(1);
		expect(sent()).toEqual([['i/update-email', { password: 'secret-pass', token: '123456', email: 'new@example.test' }]]);
		expect($i).toMatchObject({ email: 'new@example.test', emailVerified: false });
		expect(panel()!.textContent).toContain(i18n.ts.verificationEmailSent);
	});

	test('本人確認をキャンセルすると、通信は 0 回', async () => {
		mocks.os.authenticateDialog.mockResolvedValue({ canceled: true });
		await open('email');
		await type(inputs()[0], 'new@example.test');
		button(i18n.ts.save, panel()!).click();
		await settle();
		expect(mocks.os.authenticateDialog).toHaveBeenCalledTimes(1);
		expect(sent()).toEqual([]);
		expect($i.email).toBe('old@example.test');
	});

	test('メールを送れないサーバーでは、変えられない', async () => {
		instance.enableEmail = false;
		await open('email');
		expect(inputs()[0].disabled).toBe(true);
		expect(panel()!.textContent).toContain(i18n.ts.emailNotSupported);
	});
});

describe('本人確認を × で閉じたあと', () => {
	let os: typeof import('@/os.js');
	let layer: HTMLElement;
	let closeLayer = () => {};
	const dialogs = () => layer.querySelectorAll('input[type="password"]').length;

	beforeEach(async () => {
		// 重なりの層も、本物と同じく os.popups を描く
		os = await vi.importActual<typeof import('@/os.js')>('@/os.js');
		mocks.os.authenticateDialog.mockImplementation(os.authenticateDialog);
		layer = window.document.createElement('div');
		window.document.body.append(layer);
		const app = createApp({ render: () => os.popups.value.map(({ id, component, props, events }) => h(component, { key: id, ...props, ...Object.fromEntries(Object.entries(events).map(([name, fn]) => [`on${name[0].toUpperCase()}${name.slice(1)}`, fn])) })) });
		for (const [name, component] of Object.entries(components)) app.component(name, component);
		for (const [name, directive] of Object.entries(directives)) app.directive(name, directive);
		app.mount(layer);
		closeLayer = () => {
			app.unmount();
			layer.remove();
		};
	});
	afterEach(() => {
		closeLayer();
		os.popups.value = [];
	});

	async function closeByX(): Promise<void> {
		await vi.waitFor(() => expect(dialogs()).toBe(1), { timeout: 5000 });
		layer.querySelector<HTMLButtonElement>('[data-testid="modal-window-close"]')!.click();
		await vi.waitFor(() => expect(dialogs()).toBe(0), { timeout: 5000 });
		await settle();
	}

	test('メールアドレスを、もう一度保存できる。通信はしない', async () => {
		await open('email');
		await type(inputs()[0], 'new@example.test');
		for (let i = 0; i < 2; i++) {
			expect(button(i18n.ts.save, panel()!).disabled).toBe(false);
			button(i18n.ts.save, panel()!).click();
			await closeByX();
		}
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'i/update-email')).toEqual([]);
	}, 20_000);

	test.each(['password', 'regenToken', 'closeAccount'])('%s を、もう一度始められる', async key => {
		mocks.os.inputText.mockResolvedValue({ canceled: false, result: 'new-pass' });
		for (let i = 0; i < 2; i++) {
			const running = settingDefs.get(key)!.run!();
			await closeByX();
			await running;
		}
		expect(mocks.os.authenticateDialog).toHaveBeenCalledTimes(2);
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint.startsWith('i/') && !endpoint.startsWith('i/registry'))).toEqual([]);
	}, 20_000);

	test('入力して続ければ、その値が渡る。閉じる合図があとから来ても変わらない', async () => {
		const answer = os.authenticateDialog();
		await vi.waitFor(() => expect(dialogs()).toBe(1), { timeout: 5000 });
		await type(layer.querySelector('input')!, 'typed-pass');
		layer.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		expect(await answer).toEqual({ canceled: false, result: { password: 'typed-pass', token: null } });
		await vi.waitFor(() => expect(dialogs()).toBe(0), { timeout: 5000 });
	}, 20_000);
});

describe('追加情報', () => {
	const rows = () => panel()!.querySelectorAll('[data-field-row]').length;

	test('書いた行をためて、空の行を除いて 1 回で送る', async () => {
		await open('profileFields');
		await vi.waitFor(() => expect(rows()).toBe(2));
		button(i18n.ts.add, panel()!).click();
		await settle();
		expect(rows()).toBe(3);
		expect(staged.size.value).toBe(0);
		await type(inputs()[4], '名前だけ');
		expect(rows()).toBe(3);
		expect(staged.size.value).toBe(0);
		await type(inputs()[1], 'https://example.test/me');
		expect(staged.size.value).toBe(1);
		expect(server.sent).toEqual([]);
		await applyTray();
		expect(server.sent).toEqual([{ fields: [{ name: 'Web', value: 'https://example.test/me' }, { name: '趣味', value: 'カレー' }] }]);
	});

	test('欄には、サーバーの上限を付ける。足した行も同じ', async () => {
		await open('profileFields');
		await vi.waitFor(() => expect(rows()).toBe(2));
		button(i18n.ts.add, panel()!).click();
		await settle();
		expect(inputs().map(input => input.maxLength)).toEqual([256, 1500, 256, 1500, 256, 1500]);
	});

	test('帯で取り消すと、行も元に戻る', async () => {
		await open('profileFields');
		await vi.waitFor(() => expect(rows()).toBe(2));
		button(i18n.ts.delete, panel()!).click();
		await settle();
		expect(rows()).toBe(1);
		button(i18n.ts._hata._settingsHub._save.revert).click();
		await settle();
		expect(rows()).toBe(2);
		expect(inputs()[0].value).toBe('Web');
		expect(server.sent).toEqual([]);
	});
});

describe('アイコンの装飾', () => {
	const list = [{ id: 'd1', url: 'https://example.test/d1', name: 'リボン', roleIdsThatCanBeUsedThisDecoration: [] }, { id: 'd2', url: 'https://example.test/d2', name: '王冠', roleIdsThatCanBeUsedThisDecoration: [] }];
	const look = { angle: .1, flipH: false, offsetX: 0, offsetY: 0, scale: 1, opacity: 1 };
	const listeners = () => mocks.os.popup.mock.lastCall![2];
	const pick = async (name: string, nth = 0) => {
		[...panel()!.querySelectorAll('button')].filter(b => b.textContent!.includes(name))[nth].click();
		await settle();
	};

	test('付ける・変える・外すをためて、反映で url の無い引数を 1 回だけ送る', async () => {
		answers['get-avatar-decorations'] = () => list;
		await open('avatarDecoration');
		await pick('リボン');
		expect(mocks.os.popup.mock.lastCall![1]).toMatchObject({ usingIndex: null, worn: [] });
		listeners().attach(look);
		await settle();
		await pick('王冠');
		expect(mocks.os.popup.mock.lastCall![1].worn).toHaveLength(1);
		listeners().attach(look);
		await settle();
		// 「使用中」が先に並ぶ
		await pick('リボン');
		expect(mocks.os.popup.mock.lastCall![1]).toMatchObject({ usingIndex: 0 });
		listeners().update({ ...look, scale: 1.5 });
		await settle();
		await pick('王冠');
		listeners().detach();
		await settle();
		expect(server.sent).toEqual([]);
		await applyTray();
		expect(server.sent).toEqual([{ avatarDecorations: [{ id: 'd1', ...look, scale: 1.5 }] }]);
	});

	test('全部外すのは、確かめてから', async () => {
		answers['get-avatar-decorations'] = () => list;
		$i.avatarDecorations = [{ id: 'd1', url: 'https://example.test/d1' }];
		await open('avatarDecoration');
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		button(i18n.ts.detachAll, panel()!).click();
		await settle();
		expect(staged.size.value).toBe(0);
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		button(i18n.ts.detachAll, panel()!).click();
		await settle();
		expect(staged.valueOf(settingDefs.get('avatarDecoration')!)).toEqual([]);
	});
});

describe('移行', () => {
	const moves = () => mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'i/move');

	test('ほかのアカウントからは、「保存」で送る。帯にはためない', async () => {
		await open('migrateIn');
		await type(inputs()[0], ' @old@remote.test ');
		expect(staged.size.value).toBe(0);
		expect(server.sent).toEqual([]);
		button(i18n.ts.save, panel()!).click();
		button(i18n.ts.save, panel()!).click();
		await settle();
		expect(server.sent).toEqual([{ alsoKnownAs: ['@old@remote.test'] }]);
	});

	test('今の一覧を読めなければ、保存できない', async () => {
		$i.alsoKnownAs = ['u1'];
		answers['users/show'] = () => { throw new Error('offline'); };
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await open('migrateIn');
		expect(button(i18n.ts.save, panel()!)).toBeUndefined();
	});

	test('保存に失敗したら、サーバーの理由を出し、書いた字を残す', async () => {
		const reply = server.defer();
		await open('migrateIn');
		await type(inputs()[0], '@none@remote.test');
		button(i18n.ts.save, panel()!).click();
		reply.reject({ code: 'NO_SUCH_USER', message: 'No such user.', id: 'x' });
		await settle();
		expect(mocks.os.alert.mock.lastCall![0]).toMatchObject({ type: 'error', text: 'No such user.\nx' });
		expect(inputs()[0].value).toBe('@none@remote.test');
	});

	test('新しいアカウントへは、確かめてから 1 回だけ送り、読み込み直す', async () => {
		await open('migrateOut');
		const start = () => button(i18n.ts._accountMigration.startMigration, panel()!);
		expect(start().disabled).toBe(true);
		await type(inputs()[0], '@new@remote.test');
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		start().click();
		await settle();
		expect(moves()).toEqual([]);
		expect(mocks.unisonReload).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		start().click();
		start().click();
		await settle();
		expect(moves()).toEqual([['i/move', { moveToAccount: '@new@remote.test' }]]);
		expect(mocks.unisonReload).toHaveBeenCalledTimes(1);
	});

	test('反映していない変更は、確認のあとで片付ける。キャンセルしたら移行しない', async () => {
		await open('migrateOut');
		staged.stage(settingDefs.get('name')!, '書きかけ');
		await type(inputs()[0], '@new@remote.test');
		const start = () => button(i18n.ts._accountMigration.startMigration, panel()!);
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		start().click();
		await settle();
		expect(mocks.os.confirm).toHaveBeenCalledTimes(1);
		expect(mocks.os.actions).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		mocks.os.actions.mockResolvedValue({ canceled: true });
		start().click();
		await settle();
		expect(mocks.os.actions).toHaveBeenCalledTimes(1);
		expect(moves()).toEqual([]);
		expect(start().disabled).toBe(false);
	});

	test('移行に失敗したら、読み込み直さない', async () => {
		answers['i/move'] = () => Promise.reject({ code: 'X' });
		await open('migrateOut');
		await type(inputs()[0], '@new@remote.test');
		button(i18n.ts._accountMigration.startMigration, panel()!).click();
		await settle();
		expect(mocks.unisonReload).not.toHaveBeenCalled();
	});
});

test('アカウントの切り替えは、反映していない変更をどうするか聞いてから', async () => {
	await open('accounts');
	staged.stage(settingDefs.get('name')!, '書きかけ');
	button('@jiro@example.test', panel()!).click();
	const action = mocks.os.popupMenu.mock.lastCall![0][0].action;
	mocks.os.actions.mockResolvedValue({ canceled: true });
	await action();
	expect(mocks.switchAccount).not.toHaveBeenCalled();
	mocks.os.actions.mockResolvedValue({ canceled: false, result: 'discard' });
	await action();
	expect(mocks.switchAccount).toHaveBeenCalledWith('example.test', 'sub');
	expect(server.sent).toEqual([]);
});

describe('コンカレントでのログイン（管理者の切り替えがオフ）', () => {
	const asked = () => mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/concrnt/signin/show').length;
	const row = () => root.querySelector<HTMLElement>('[data-setting="concrntSignin"]');
	const linkedReply = { linked: true, ccid: 'con1sample', name: 'sample', domain: 'concrnt.test', linkedAt: '2026-12-01T00:00:00.000Z', lastUsedAt: null };

	test('ホームとほかのページでは聞かず、ログインとセキュリティを開いたときに 1 回だけ聞く', async () => {
		answers['hata/concrnt/signin/show'] = () => linkedReply;
		await mount('/settings');
		router.pushByPath('/settings/account/profile', 'forcePage');
		await settle();
		expect(asked()).toBe(0);
		router.pushByPath('/settings/account/security', 'forcePage');
		await settle();
		expect(asked()).toBe(1);
		expect(row()).not.toBeNull();
	});

	test('連携していなければ、行は出ない', async () => {
		answers['hata/concrnt/signin/show'] = () => ({ linked: false });
		await mount('/settings/account/security');
		expect(row()).toBeNull();
		expect(root.querySelector('[data-setting="email"]')).not.toBeNull();
	});

	test('直接開いたパネルは、連携していると分かってから開く', async () => {
		const reply = Promise.withResolvers<typeof linkedReply>();
		answers['hata/concrnt/signin/show'] = () => reply.promise;
		await mount('/settings/account/security?open=concrntSignin');
		expect(panel()).toBeNull();
		reply.resolve(linkedReply);
		await settle();
		expect(panel()!.querySelector('h2')!.textContent).toBe(settingDefs.get('concrntSignin')!.label);
	});

	test('検索や案内から項目を示すときも、出てから示す', async () => {
		const reply = Promise.withResolvers<typeof linkedReply>();
		answers['hata/concrnt/signin/show'] = () => reply.promise;
		await mount('/settings?focusSetting=concrntSignin');
		expect(row()).toBeNull();
		reply.resolve(linkedReply);
		await settle();
		expect(window.document.activeElement).toBe(row()!.querySelector('button'));
	});
});
