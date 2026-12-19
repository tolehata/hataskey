/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { SettingRow } from '../catalog.js';
import type { SettingDef } from '../types.js';

// 項目・保存先・反映は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(), alert: vi.fn(), select: vi.fn(), actions: vi.fn(), confirm: vi.fn(), authenticateDialog: vi.fn(), apiWithDialog: vi.fn() },
	/** i/update のほかの API */
	api: vi.fn(),
	suggestReload: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ federation: 'all', enableConcrntSignin: false }) }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: (data: object) => { Object.assign($i!, data); } };
});
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => endpoint === 'i/update'
		? (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params)
		: mocks.api(endpoint, params),
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { autoDeleteFailed, autoDeleteReady, forgetAutoDelete, loadAutoDelete, parseAutoDeleteDays } = await import('../auto-delete.js');
const { canChangeSetting, hasRowOf, isPageShown, isSettingShown, pageOf, settingCategories, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { flushAccount } = await import('../server-stores.js');
const { staged } = await import('../staged.js');
const { instance } = await import('@/instance.js');
const { i18n } = await import('@/i18n.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const server = createAccountServer();
holder.server = server;

// 付表の「プライバシー」
const KEYS: Record<string, string[]> = {
	'privacy/visibility': ['locked', 'autoAccept', 'lockNew', 'followingVis', 'followersVis', 'publicReactions', 'online'],
	'privacy/discover': ['explorable', 'noCrawle', 'noAi'],
	'privacy/dm': ['chatScope', 'chatSender'],
	'privacy/past': ['requireSignin', 'pastFollowers', 'pastPrivate'],
	'privacy/cp': ['truncate', 'autoDelete', 'autoDeleteKeep'],
};

const initial = {
	id: 'me', username: 'hata', isLocked: true, autoAcceptFollowed: true, followApprovalLocalSeconds: null, followApprovalRemoteSeconds: null,
	followingVisibility: 'public', followersVisibility: 'public', publicReactions: true, hideOnlineStatus: false,
	isExplorable: true, noCrawle: false, preventAiLearning: false, chatScope: 'mutual', isDeleted: false,
	requireSigninToViewContents: false, makeNotesFollowersOnlyBefore: null, makeNotesHiddenBefore: null, policies: { chatAvailability: 'available' },
};

const fixture = createPreferFixture();
const saved = { autoDeleteNotesAfterDays: 90 as number | null, autoDeleteKeepFavorites: true };
let changer: ReturnType<typeof createSettingChanger>;

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, structuredClone(initial));
	server.reset(initial);
	changer = createSettingChanger();
	for (const mock of [...Object.values(mocks.os), mocks.api, mocks.suggestReload]) mock.mockReset();
	mocks.os.waiting.mockReturnValue(vi.fn());
	mocks.os.confirm.mockResolvedValue({ canceled: false });
	mocks.os.authenticateDialog.mockResolvedValue({ canceled: false, result: { password: 'secret-pass', token: '123456' } });
	mocks.os.apiWithDialog.mockImplementation((endpoint: string, params: object) => mocks.api(endpoint, params));
	mocks.api.mockImplementation(async (endpoint: string) => endpoint === 'i/auto-delete-settings' ? { ...saved } : undefined);
	instance.federation = 'all';
	forgetAutoDelete();
});
afterEach(() => {
	staged.discard();
	vi.restoreAllMocks();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

function keysInRows(rows: readonly SettingRow[]): string[] {
	return rows.flatMap(row => row.as === 'note' ? [] : 'rows' in row ? keysInRows(row.rows) : 'items' in row && Array.isArray(row.items) ? row.items.map(item => item.key) : 'key' in row ? [row.key] : []);
}

async function apply(changes: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const [key, value] of Object.entries(changes)) await changer.change(def(key), value);
	expect(server.sent).toEqual([]);
	expect(await changer.applyStaged()).toBe(true);
	expect(server.sent).toHaveLength(1);
	return server.sent[0];
}

async function save(key: string, value: unknown): Promise<void> {
	const saving = changer.change(def(key), value);
	await Promise.resolve();
	flushAccount();
	await saving;
}

const sentDays = () => mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'i/update-auto-delete-settings').map(([, params]) => params);

describe('項目の並び', () => {
	const category = settingCategories.find(c => c.id === 'privacy')!;

	test('付表のプライバシーの 18 の鍵が、定義とページの両方にある', () => {
		expect(settingCategories.map(c => c.id)).toEqual(['account', 'privacy', 'mute', 'look', 'ui', 'timeline', 'post', 'reaction', 'notify', 'system', 'apps', 'link', 'data']);
		// 「投稿」の項目を添えた行
		const guests: Record<string, string[]> = { 'privacy/visibility': ['defaultNoteVisibility'], 'privacy/dm': ['chatEnter'] };
		expect(category.pages.map(page => page.path)).toEqual(Object.keys(KEYS));
		for (const [path, keys] of Object.entries(KEYS)) {
			expect([...settingDefs.values()].filter(d => d.page === path).map(d => d.key).sort(), path).toEqual([...keys].sort());
			expect(pageOf(path)!.groups.flatMap(group => keysInRows(group.rows)).sort(), path).toEqual([...keys, ...guests[path] ?? []].sort());
			for (const key of keys) expect(hasRowOf(category, pageOf(path)!, key), key).toBe(true);
		}
		expect(Object.values(KEYS).flat()).toHaveLength(18);
	});

	test('行の種類と項目の種類が合い、開く先か、すること、保存先のどれかがある', () => {
		const kinds: Partial<Record<SettingRow['as'], string[]>> = { tiles: ['switch'], links: ['nav', 'action'], pictures: ['segment'], choices: ['segment'], custom: ['custom'] };
		const check = (rows: readonly SettingRow[]) => {
			for (const row of rows) {
				if ('rows' in row) check(row.rows);
				else for (const key of keysInRows([row])) expect(kinds[row.as], key).toContain(def(key).kind);
			}
		};
		for (const page of category.pages) check(page.groups.flatMap(group => group.rows));
		for (const key of Object.values(KEYS).flat()) {
			const d = def(key);
			expect(d.kind === 'nav' ? d.panel : d.kind === 'action' ? d.run : d.store, key).toBeTruthy();
			if (d.store != null && key !== 'chatSender') expect(d.resettable, key).toBe(false);
		}
	});

	test('ためるのは、ほかのサーバーに送信される項目だけ', () => {
		expect(Object.values(KEYS).flat().filter(key => def(key).federated != null).sort())
			.toEqual(['explorable', 'followersVis', 'followingVis', 'locked', 'pastFollowers', 'pastPrivate', 'requireSignin']);
	});

	test('チャットを使えないロールには、ダイレクトメッセージのページごと出さない', () => {
		expect(isPageShown(pageOf('privacy/dm')!)).toBe(true);
		$i.policies.chatAvailability = 'unavailable';
		expect([isSettingShown(def('chatScope')), isSettingShown(def('chatSender')), isPageShown(pageOf('privacy/dm')!)]).toEqual([false, false, false]);
	});
});

describe('フォローの承認制', () => {
	test('オフにして反映すると確認が出て、キャンセルすると i/update は 0 回で、ためたまま', async () => {
		await changer.change(def('locked'), false);
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		expect(await changer.applyStaged()).toBe(false);
		expect(mocks.os.confirm).toHaveBeenCalledTimes(1);
		expect(mocks.os.confirm.mock.lastCall![0]).toMatchObject({ type: 'warning', text: i18n.ts._hata._settingsHub._privacy._confirm.unlock });
		expect(server.sent).toEqual([]);
		expect(staged.valueOf(def('locked'))).toBe(false);
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		expect(await changer.applyStaged()).toBe(true);
		expect(server.sent).toEqual([{ isLocked: false }]);
	});

	test('新しいアカウントの承認制があるときは、残るリクエストがあることも書く', async () => {
		$i.followApprovalRemoteSeconds = 86400;
		await apply({ locked: false });
		expect(mocks.os.confirm.mock.lastCall![0].text).toBe(i18n.ts._hata._settingsHub._privacy._confirm.unlockWithPeriod);
	});

	test('オンにするときは聞かない', async () => {
		$i.isLocked = false;
		expect(await apply({ locked: true })).toEqual({ isLocked: true });
		expect(mocks.os.confirm).not.toHaveBeenCalled();
	});

	test('自動の承認は、承認制がオフでも変えられる', async () => {
		$i.isLocked = false;
		expect(canChangeSetting(def('autoAccept'))).toBe(true);
		await save('autoAccept', false);
		expect(server.sent).toEqual([{ autoAcceptFollowed: false }]);
	});

	test('2 つの期間は、変えた方だけを送る', async () => {
		expect(def('lockNew').store!.get()).toEqual({ local: null, remote: null });
		await save('lockNew', { local: 0, remote: null });
		await save('lockNew', { local: 0, remote: 604800 });
		expect(server.sent).toEqual([{ followApprovalLocalSeconds: 0 }, { followApprovalRemoteSeconds: 604800 }]);
	});

	test('期間を保存できなければ、前の値に戻す', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		server.defer().reject(new Error('offline'));
		await save('lockNew', { local: 3600, remote: 3600 });
		expect(def('lockNew').store!.get()).toEqual({ local: null, remote: null });
		expect(changer.notice.value?.kind).toBe('failed');
	});
});

describe('送る引数', () => {
	test('ためた物は 1 回にまとまる', async () => {
		expect(await apply({ followingVis: 'followers', followersVis: 'private', explorable: false, pastFollowers: -604800, pastPrivate: 1700000000 })).toEqual({
			followingVisibility: 'followers', followersVisibility: 'private', isExplorable: false, makeNotesFollowersOnlyBefore: -604800, makeNotesHiddenBefore: 1700000000,
		});
	});

	test.each([
		['publicReactions', false, { publicReactions: false }],
		['online', false, { hideOnlineStatus: true }],
		['noCrawle', true, { noCrawle: true }],
		['noAi', true, { preventAiLearning: true }],
		['chatScope', 'none', { chatScope: 'none' }],
	])('%s は、その場で送る', async (key, value, sent) => {
		await save(key, value);
		expect(server.sent).toEqual([sent]);
	});

	test('送信者の名前の表示を変えると、再読み込みをすすめる', async () => {
		await changer.change(def('chatSender'), !changer.valueOf(def('chatSender')));
		expect(mocks.suggestReload).toHaveBeenCalledTimes(1);
		expect(server.sent).toEqual([]);
	});

	test('ログインの必須は、ほかのサーバーがあるときだけ、反映の前に確かめる', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await changer.change(def('requireSignin'), true);
		expect(await changer.applyStaged()).toBe(false);
		expect(mocks.os.confirm.mock.lastCall![0].text).toContain(i18n.ts.acknowledgeNotesAndEnable);
		expect(server.sent).toEqual([]);
		instance.federation = 'none';
		mocks.os.confirm.mockClear();
		expect(await changer.applyStaged()).toBe(true);
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		server.sent.length = 0;
		instance.federation = 'all';
		expect(await apply({ requireSignin: false })).toEqual({ requireSigninToViewContents: false });
		expect(mocks.os.confirm).not.toHaveBeenCalled();
	});
});

describe('ノートの自動削除', () => {
	test.each([['', null], [' ', null], ['1', 1], ['3650', 3650], ['３０', 30], ['0', undefined], ['3651', undefined], ['1.5', undefined], ['-1', undefined], ['1e3', undefined], ['a', undefined]])('「%s」は %s', (text, days) => {
		expect(parseAutoDeleteDays(text)).toBe(days);
	});

	test('ページを開くまで読み込まず、読み込めるまでは変えられない', async () => {
		expect(mocks.api).not.toHaveBeenCalled();
		expect([canChangeSetting(def('autoDelete')), canChangeSetting(def('autoDeleteKeep'))]).toEqual([false, false]);
		await pageOf('privacy/cp')!.onShown!();
		expect(mocks.api).toHaveBeenCalledTimes(1);
		expect([canChangeSetting(def('autoDelete')), canChangeSetting(def('autoDeleteKeep'))]).toEqual([true, true]);
		expect(changer.valueOf(def('autoDelete'))).toBe(90);
	});

	test('読み込めなければ変えられず、聞き直せる', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mocks.api.mockRejectedValueOnce(new Error('offline'));
		await loadAutoDelete();
		expect([autoDeleteFailed.value, autoDeleteReady.value, canChangeSetting(def('autoDelete'))]).toEqual([true, false, false]);
		await loadAutoDelete();
		expect([autoDeleteFailed.value, autoDeleteReady.value]).toEqual([false, true]);
	});

	test('片方を変えても、もう片方は送らない', async () => {
		await loadAutoDelete();
		await Promise.all([changer.change(def('autoDeleteKeep'), false), changer.change(def('autoDelete'), 30)]);
		expect(sentDays()).toEqual([{ autoDeleteKeepFavorites: false }, { autoDeleteNotesAfterDays: 30 }]);
		expect([changer.valueOf(def('autoDelete')), changer.valueOf(def('autoDeleteKeep'))]).toEqual([30, false]);
		await changer.change(def('autoDelete'), null);
		expect(sentDays().at(-1)).toEqual({ autoDeleteNotesAfterDays: null });
		expect(canChangeSetting(def('autoDeleteKeep'))).toBe(false);
	});

	test('読み込みを待つ間に変えた値は、遅れた返事で戻らない', async () => {
		await loadAutoDelete();
		const reply = Promise.withResolvers<typeof saved>();
		mocks.api.mockReturnValueOnce(reply.promise);
		const loading = loadAutoDelete();
		await changer.change(def('autoDelete'), 7);
		reply.resolve({ ...saved });
		await loading;
		expect(changer.valueOf(def('autoDelete'))).toBe(7);
	});

	test('保存できなければ、前の日数に戻す', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await loadAutoDelete();
		mocks.api.mockRejectedValueOnce(new Error('offline'));
		await changer.change(def('autoDelete'), 7);
		expect(changer.valueOf(def('autoDelete'))).toBe(90);
		expect(changer.notice.value?.kind).toBe('failed');
	});
});

describe('アカウントの整理', () => {
	test('確認と本人確認のあとに送る', async () => {
		const [first, second] = [def('truncate').run!(), def('truncate').run!()];
		await Promise.all([first, second]);
		expect(mocks.os.confirm).toHaveBeenCalledTimes(1);
		expect(mocks.os.confirm.mock.lastCall![0].text).toContain(i18n.ts.truncateAccountConfirm);
		expect(mocks.api.mock.calls).toEqual([['i/truncate-account', { password: 'secret-pass', token: '123456' }]]);
		expect(mocks.os.alert).toHaveBeenCalledTimes(1);
	});

	test.each(['confirm', 'authenticateDialog'] as const)('%s をキャンセルすると、通信は 0 回', async name => {
		mocks.os[name].mockResolvedValue({ canceled: true });
		await def('truncate').run!();
		expect(mocks.api).not.toHaveBeenCalled();
		expect(mocks.os.alert).not.toHaveBeenCalled();
	});

	test('失敗したら、始まったとは言わない', async () => {
		mocks.os.apiWithDialog.mockRejectedValue(new Error('denied'));
		await def('truncate').run!();
		expect(mocks.os.alert).not.toHaveBeenCalled();
	});
});
