/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '../test-fixtures.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目と保存先は本物を使い、外に出る物（ダイアログ・サーバー・コンカレント・外部のサーバー）だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: {
		waiting: vi.fn(() => () => {}), alert: vi.fn(async () => undefined), select: vi.fn(), confirm: vi.fn(), toast: vi.fn(), success: vi.fn(), actions: vi.fn(),
		popupMenu: vi.fn(async () => undefined), popup: vi.fn(() => ({ dispose: vi.fn() })), popupAsyncWithDialog: vi.fn(),
	},
	api: vi.fn(),
	copy: vi.fn(),
	pushByPath: vi.fn(),
	concrntInit: vi.fn(async () => undefined),
	concrntUpdate: vi.fn(async () => undefined),
	concrntRecheck: vi.fn(async () => undefined),
	concrntClear: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { enableConcrntSignin: true } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: {} } as Record<string, any>) }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: mocks.copy }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/notification-unread-sync.js', () => ({ refreshNotificationUnreadState: vi.fn() }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: vi.fn() } }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: mocks.pushByPath } }));
vi.mock('@/utility/external-notification-stream.js', () => ({ restartExternalNotificationStream: vi.fn() }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ busy: false, status: 'connected', error: '', connection: null as object | null, settings: { enabled: true, notifications: true, popups: true } }),
		initializeConcrnt: mocks.concrntInit,
		updateConcrntSettings: mocks.concrntUpdate,
		recheckConcrnt: mocks.concrntRecheck,
		clearConcrntCache: mocks.concrntClear,
	};
});
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { canChangeSetting, hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs, settingPlaces } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { concrntState } = await import('@/utility/concrnt/runtime.js');
const { linkCounts } = await import('./link.js');

// 付表の「連携と拡張」の 24 の鍵から、段階 3 に回す css と、読む処理が無い expTranslate を除き、決めて足した 3 つを加えた物
const KEYS = [
	'appsList', 'tokenNew', 'webhook', 'apiConsole',
	'plugins', 'devMode', 'registry', 'expRender', 'expStack', 'expFolder',
	'extOn', 'extHost', 'extHome', 'extLocal', 'extEmoji', 'extUnlink', 'extNotify', 'ccOn', 'ccProfile', 'ccCheck', 'ccCache', 'ccOpen',
];
const EXTERNAL_LOCKED = ['extOn', 'extHome', 'extLocal', 'extEmoji', 'extUnlink', 'extNotify'];

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	changer = createSettingChanger();
	for (const mock of [mocks.api, mocks.copy, mocks.pushByPath, mocks.concrntRecheck, mocks.concrntClear, ...Object.values(mocks.os)]) mock.mockClear();
	mocks.os.confirm.mockReset();
	Object.assign(concrntState, { busy: false, status: 'connected', error: '', connection: null });
	Object.assign(concrntState.settings, { enabled: true });
	window.localStorage.clear();
	setActiveUi('simple');
});
afterEach(() => {
	setActiveUi(undefined);
	window.localStorage.clear();
	window.history.replaceState({}, '', '/');
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

async function link(): Promise<void> {
	await prefer.commit('external.host', 'social.example');
	await prefer.commit('external.token', 'tok');
	await prefer.commit('external.userId', 'u1');
	await prefer.commit('external.username', 'alice');
}

describe('定義とページ', () => {
	test('付表の link の鍵と extUnlink・extNotify・ccOpen が、定義とページの両方にある。concrntSignin の行が link/external にもある', () => {
		const category = settingCategories.find(c => c.id === 'link')!;
		expect(category.hue).toBe(280);
		expect(category.icon).toBe('ti ti-plug-connected');
		expect(category.pages.map(p => p.path)).toEqual(['link/external', 'link/api', 'link/ext']);
		for (const key of KEYS) {
			const owner = def(key);
			const page = category.pages.find(p => p.path === owner.page);
			expect(page, key).toBeDefined();
			expect(hasRowOf(category, page!, key), key).toBe(true);
		}
		expect([...settingDefs.values()].filter(d => d.page.startsWith('link/')).map(d => d.key).sort()).toEqual([...KEYS].sort());
		for (const key of ['css', 'expTranslate']) expect(settingDefs.has(key), key).toBe(false);
		// 持ち主は「ログインとセキュリティ」のまま、連携のページにも行がある
		expect(def('concrntSignin').page).toBe('account/security');
		expect(settingPlaces.get('concrntSignin')?.page.path).toBe('account/security');
		expect(hasRowOf(category, pageOf('link/external')!, 'concrntSignin')).toBe(true);
	});

	test('どの項目にも、名前と検索の語がある', () => {
		for (const key of KEYS) {
			expect(def(key).label.trim(), key).not.toBe('');
			expect(def(key).aliases?.length ?? 0, key).toBeGreaterThan(0);
		}
	});

	test('描画とページの項目は、変えたら再読み込みを案内する。ページを重ねるのは Misskey UI だけ', () => {
		for (const key of ['expRender', 'expStack', 'expFolder']) expect(def(key).after, key).toEqual(['reload']);
		expect(def('expStack').uis).toEqual(['misskey']);
		expect(def('expFolder').uis).toBeUndefined();
	});

	test('プラグインは、初期値に戻す（すべて消す）を出さない', () => {
		expect(def('plugins').resettable).toBe(false);
		expect(def('plugins').store!.prefKeys).toEqual(['plugins']);
	});
});

describe('外部アカウント', () => {
	test('未連携なら extOn・extHome・extLocal・extEmoji・extUnlink・extNotify は押せず、理由を出す', () => {
		for (const key of EXTERNAL_LOCKED) {
			expect(isSettingShown(def(key)), key).toBe(true);
			expect(canChangeSetting(def(key)), key).toBe(false);
			expect(def(key).reason!(), key).toBe('外部アカウントと連携すると設定できます');
		}
		// 接続先（連携を始める所）は押せる
		expect(canChangeSetting(def('extHost'))).toBe(true);
	});

	test('未連携のとき extUnlink の行に「外部アカウントと連携すると設定できます」が出て、aria-describedby でつながる', async () => {
		const { createApp, h } = await import('vue');
		const { settingChangerKey } = await import('../change.js');
		const { default: SetRows } = await import('@/components/settings-hub/SetRows.vue');
		const root = window.document.createElement('div');
		window.document.body.append(root);
		const app = createApp({ render: () => h(SetRows, { rows: [{ as: 'links', items: [{ key: 'extUnlink', icon: 'ti ti-unlink', danger: true }] }] }) });
		app.provide(settingChangerKey, changer);
		app.mount(root);
		try {
			const row = () => root.querySelector<HTMLButtonElement>('[data-setting="extUnlink"] button')!;
			expect(row().disabled).toBe(true);
			const id = row().getAttribute('aria-describedby');
			expect(id).not.toBeNull();
			expect(window.document.getElementById(id!)?.textContent).toBe('外部アカウントと連携すると設定できます');
			// 連携すると押せるようになり、理由は消える
			await link();
			await new Promise(resolve => window.setTimeout(resolve, 3));
			expect(row().disabled).toBe(false);
			expect(row().getAttribute('aria-describedby')).toBeNull();
			expect(root.textContent).not.toContain('外部アカウントと連携すると設定できます');
		} finally {
			app.unmount();
			root.remove();
		}
	});

	test('連携していて、extOn がオフなら、extHome・extLocal だけが押せない', async () => {
		await link();
		await prefer.commit('external.enabled', true);
		for (const key of EXTERNAL_LOCKED) expect(canChangeSetting(def(key)), key).toBe(true);
		await changer.change(def('extOn'), false);
		expect(prefer.s['external.enabled']).toBe(false);
		expect(['extOn', 'extHome', 'extLocal', 'extEmoji'].map(key => canChangeSetting(def(key)))).toEqual([true, false, false, true]);
		expect(def('extHome').reason!()).toContain('この連携を利用する');
	});

	test('extUnlink をキャンセルすると token は残る。進めると、連携の情報だけを消す', async () => {
		await link();
		await prefer.commit('external.enabled', true);
		mocks.os.confirm.mockResolvedValueOnce({ canceled: true });
		await def('extUnlink').run!({});
		expect(prefer.s['external.token']).toBe('tok');
		mocks.os.confirm.mockResolvedValueOnce({ canceled: false });
		await def('extUnlink').run!({});
		expect([prefer.s['external.token'], prefer.s['external.userId'], prefer.s['external.username'], prefer.s['external.avatarUrl']]).toEqual([null, null, null, null]);
		expect(prefer.s['external.host']).toBe('social.example');
		expect(prefer.s['external.enabled']).toBe(true);
		expect(canChangeSetting(def('extOn'))).toBe(false);
	});

	test('extNotify は、設定を開いている所で外部アカウントの通知を開く', async () => {
		await link();
		const router = { pushByPath: vi.fn() };
		await def('extNotify').run!({ router: router as never });
		expect(router.pushByPath).toHaveBeenCalledWith('/my/external-notifications');
	});

	test('連携の画面から戻ってきたら（?miauth=）、連携のページを開いたときに連携を終え、URL から消す', async () => {
		window.history.replaceState({}, '', '/settings/link/external?miauth=s1');
		window.localStorage.setItem('miauth_session', 's1');
		window.localStorage.setItem('miauth_host', 'misskey.hatachanoima.net');
		const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: true, token: 'new-token', user: { id: 'u2', username: 'bob' } })));
		vi.stubGlobal('fetch', fetcher);
		mocks.api.mockResolvedValue(undefined);
		await pageOf('link/external')!.onShown!();
		expect(window.location.pathname + window.location.search).toBe('/settings/link/external');
		expect(fetcher).toHaveBeenCalledWith('https://misskey.hatachanoima.net/api/miauth/s1/check', { method: 'POST' });
		expect([prefer.s['external.token'], prefer.s['external.userId'], prefer.s['external.enabled']]).toEqual(['new-token', 'u2', true]);
		expect(canChangeSetting(def('extOn'))).toBe(true);
	});

	test('この端末で始めていない連携の ?miauth= は受けない', async () => {
		window.history.replaceState({}, '', '/settings/link/external?miauth=s1');
		const fetcher = vi.fn();
		vi.stubGlobal('fetch', fetcher);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await pageOf('link/external')!.onShown!();
		expect(fetcher).not.toHaveBeenCalled();
		expect(prefer.s['external.token']).toBeNull();
		expect(window.location.search).toBe('');
	});
});

describe('コンカレント', () => {
	test('連携していなければ、ccOn・ccCheck・ccCache・ccOpen は出ない。手順のパネル（ccProfile）は出る', async () => {
		await pageOf('link/external')!.onShown!();
		for (const key of ['ccOn', 'ccCheck', 'ccCache', 'ccOpen']) expect(isSettingShown(def(key)), key).toBe(false);
		expect(isSettingShown(def('ccProfile'))).toBe(true);
	});

	test('ccOn は、接続の確認中は押せない。変えると端末のストレージに保存する', async () => {
		concrntState.connection = { domain: 'concrnt.example', ccid: 'cc1', ckid: 'ck1' };
		await pageOf('link/external')!.onShown!();
		expect(isSettingShown(def('ccOn'))).toBe(true);
		expect(canChangeSetting(def('ccOn'))).toBe(true);
		concrntState.busy = true;
		expect(canChangeSetting(def('ccOn'))).toBe(false);
		expect(canChangeSetting(def('ccCheck'))).toBe(false);
		concrntState.busy = false;
		await changer.change(def('ccOn'), false);
		expect(mocks.concrntUpdate).toHaveBeenCalledWith({ enabled: false });
	});

	test('接続を確認できなければ、理由を知らせる', async () => {
		concrntState.connection = { domain: 'concrnt.example', ccid: 'cc1', ckid: 'ck1' };
		mocks.concrntRecheck.mockImplementationOnce(async () => { Object.assign(concrntState, { status: 'offline', error: '接続できません' }); });
		await def('ccCheck').run!({});
		expect(mocks.os.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', text: '接続できません' }));
	});

	test('表示キャッシュの削除は、確認してから', async () => {
		concrntState.connection = { domain: 'concrnt.example', ccid: 'cc1', ckid: 'ck1' };
		mocks.os.confirm.mockResolvedValueOnce({ canceled: true });
		await def('ccCache').run!({});
		expect(mocks.concrntClear).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValueOnce({ canceled: false });
		await def('ccCache').run!({});
		expect(mocks.concrntClear).toHaveBeenCalledOnce();
	});
});

describe('アプリと API', () => {
	test('ページを開くと、連携アプリと Webhook の件数を 1 回ずつ聞く。取れなかった物は空', async () => {
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'i/apps') return [{ id: 'a' }, { id: 'b' }];
			throw new Error('offline');
		});
		await pageOf('link/api')!.onShown!();
		expect(mocks.api.mock.calls.map(([endpoint]) => endpoint).sort()).toEqual(['i/apps', 'i/webhooks/list']);
		expect(linkCounts.value).toEqual({ apps: 2, webhooks: null });
	});

	test('アクセストークンは、発行したら 1 回だけ見せ、閉じたらコピーする', async () => {
		let done: ((result: { name: string | null; permissions: string[] }) => Promise<void>) | undefined;
		mocks.os.popupAsyncWithDialog.mockImplementation(async (_component: unknown, _props: unknown, events: { done: typeof done }) => {
			done = events.done;
			return { dispose: vi.fn() };
		});
		mocks.api.mockResolvedValue({ token: 'secret-token' });
		await def('tokenNew').run!({});
		await done!({ name: 'bot', permissions: ['read:account'] });
		expect(mocks.api).toHaveBeenCalledWith('miauth/gen-token', { session: null, name: 'bot', permission: ['read:account'] });
		expect(mocks.os.alert).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(mocks.copy).toHaveBeenCalledWith('secret-token'));
		expect(mocks.copy).toHaveBeenCalledTimes(1);
		expect(mocks.os.toast).not.toHaveBeenCalled();
	});

	test('API コンソールは、設定を開いている所で開く', async () => {
		await def('apiConsole').run!({});
		expect(mocks.pushByPath).toHaveBeenCalledWith('/api-console');
	});
});
