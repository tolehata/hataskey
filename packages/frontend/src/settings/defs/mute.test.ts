/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { SettingRow } from '../catalog.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目・保存先・同期は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(), alert: vi.fn(), select: vi.fn(), actions: vi.fn(), confirm: vi.fn() },
	suggestReload: vi.fn(),
	muted: { fetchMutedUsers: vi.fn(async () => {}), invalidateMutedUsers: vi.fn(), invalidateMutedReactions: vi.fn() },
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
vi.mock('@/utility/muted-users.js', () => mocks.muted);
vi.mock('@/utility/muted-reactions.js', () => mocks.muted);
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params),
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { canChangeSetting, hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { flushAccount } = await import('../server-stores.js');
const { i18n } = await import('@/i18n.js');
const { instance } = await import('@/instance.js');
const { hideMutedReactionsLocal } = await import('@/utility/hatasaba-device-prefs.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const server = createAccountServer();
holder.server = server;

// 付表の「ミュートとブロック」
const KEYS: Record<string, string[]> = {
	'mute/words': ['muteWords', 'showMutedWord', 'hardMuteWords', 'muteEmoji', 'muteEmojiSync'],
	'mute/users': ['mutedUsers', 'renoteMuted', 'blocked', 'muteInstances'],
	'mute/hata': ['hideBots', 'botAllow', 'hideMutedReactions', 'hiddenReactions'],
};

const initial = { id: 'me', username: 'hata', mutedWords: [], hardMutedWords: ['old'], mutedInstances: ['a.test'], policies: {} };

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, structuredClone(initial));
	server.reset(initial);
	changer = createSettingChanger();
	for (const mock of [...Object.values(mocks.os), mocks.suggestReload]) mock.mockReset();
	for (const mock of Object.values(mocks.muted)) mock.mockClear();
	mocks.os.waiting.mockReturnValue(vi.fn());
	instance.federation = 'all';
	hideMutedReactionsLocal.value = false;
});
afterEach(() => {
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

async function save(key: string, value: unknown): Promise<void> {
	const saving = changer.change(def(key), value);
	await Promise.resolve();
	flushAccount();
	await saving;
}

describe('項目の並び', () => {
	const category = settingCategories.find(c => c.id === 'mute')!;

	test('付表のミュートとブロックの 13 の鍵が、定義とページの両方にある', () => {
		expect(category.pages.map(page => page.path)).toEqual(Object.keys(KEYS));
		for (const [path, keys] of Object.entries(KEYS)) {
			expect([...settingDefs.values()].filter(d => d.page === path).map(d => d.key).sort(), path).toEqual([...keys].sort());
			expect(pageOf(path)!.groups.flatMap(group => keysInRows(group.rows)).sort(), path).toEqual([...keys].sort());
			for (const key of keys) expect(hasRowOf(category, pageOf(path)!, key), key).toBe(true);
		}
		expect(Object.values(KEYS).flat()).toHaveLength(13);
	});

	test('開く先か、保存先のどちらかがある', () => {
		for (const key of Object.values(KEYS).flat()) expect(def(key).kind === 'nav' ? def(key).panel : def(key).store, key).toBeTruthy();
	});

	test('連合していないサーバーでは、サーバーのミュートを出さない', () => {
		expect(isSettingShown(def('muteInstances'))).toBe(true);
		instance.federation = 'none';
		expect(isSettingShown(def('muteInstances'))).toBe(false);
	});

	test('表示を許可する Bot は、Bot を表示しないときだけ変えられる', async () => {
		expect(canChangeSetting(def('botAllow'))).toBe(false);
		await changer.change(def('hideBots'), true);
		expect(canChangeSetting(def('botAllow'))).toBe(true);
	});
});

describe('保存', () => {
	test('ワードのミュートは、今と同じ形で送る', async () => {
		await save('muteWords', [['a', 'b'], '/c/']);
		expect(server.sent).toEqual([{ mutedWords: [['a', 'b'], '/c/'] }]);
	});

	test.each([
		['TOO_MANY_MUTED_WORDS', 'youCannotCreateAnymore'],
		['INVALID_REGEXP', 'regexpError'],
	] as const)('%s で断られたら理由を示し、再試行は出さない', async (code, message) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		server.defer().reject(Object.assign(new Error(), { code }));
		await save('muteWords', ['/(?=a)b/']);
		expect(changer.notice.value).toMatchObject({ kind: 'failed', key: 'muteWords', message: i18n.ts[message] });
		expect(changer.notice.value!.retry).toBeUndefined();
		expect(changer.valueOf(def('muteWords'))).toEqual([]);
	});

	test('完全に非表示にするワードとサーバーも、前からある物の並びを変えない', async () => {
		await Promise.all([save('hardMuteWords', ['old', ['new']]), save('muteInstances', ['a.test', 'b.test'])]);
		expect(server.sent).toEqual([{ hardMutedWords: ['old', ['new']], mutedInstances: ['a.test', 'b.test'] }]);
	});

	test('一致したワードの表示を変えると、再読み込みをすすめる', async () => {
		await changer.change(def('showMutedWord'), !prefer.s.showSoftWordMutedWord);
		expect(mocks.suggestReload).toHaveBeenCalledTimes(1);
	});

	test('ミュートしたユーザーのリアクションは、この端末だけに保存し、オンにしたら一覧を取り直す', async () => {
		await changer.change(def('hideMutedReactions'), true);
		expect(hideMutedReactionsLocal.value).toBe(true);
		await vi.waitFor(() => expect(mocks.muted.fetchMutedUsers).toHaveBeenCalledTimes(1));
		expect(mocks.muted.invalidateMutedUsers).toHaveBeenCalledTimes(1);
		expect(mocks.muted.invalidateMutedReactions).toHaveBeenCalledTimes(1);
		await changer.change(def('hideMutedReactions'), false);
		expect(hideMutedReactionsLocal.value).toBe(false);
		expect(mocks.muted.fetchMutedUsers).toHaveBeenCalledTimes(1);
		expect(server.sent).toEqual([]);
	});
});

describe('絵文字のミュートの同期', () => {
	const sync = () => changer.valueOf(def('muteEmojiSync'));

	test('オンにすると同期し、オフにすると外れる', async () => {
		expect(sync()).toBe(false);
		await changer.change(def('muteEmojiSync'), true);
		expect(prefer.isSyncEnabled('mutingEmojis')).toBe(true);
		expect(sync()).toBe(true);
		await changer.change(def('muteEmojiSync'), false);
		expect(prefer.isSyncEnabled('mutingEmojis')).toBe(false);
		expect(sync()).toBe(false);
	});

	test('確認を取り消すと、オフのままで、知らせも出ない', async () => {
		await prefer.commit('mutingEmojis', [':a:']);
		vi.spyOn((prefer as any).io, 'cloudGet').mockResolvedValue({ value: [':b:'] });
		mocks.os.select.mockResolvedValue({ canceled: true });
		await Promise.all([changer.change(def('muteEmojiSync'), true), changer.change(def('muteEmojiSync'), true)]);
		expect(mocks.os.select).toHaveBeenCalledTimes(1);
		expect(sync()).toBe(false);
		expect(prefer.s.mutingEmojis).toEqual([':a:']);
		expect(changer.notice.value).toBeNull();
	});

	test('保存できなければ、prefer の知らせだけを出してオフのまま', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		fixture.cloudSet = async () => { throw new Error('offline'); };
		await changer.change(def('muteEmojiSync'), true);
		expect(sync()).toBe(false);
		expect(mocks.os.alert).toHaveBeenCalledTimes(1);
		expect(changer.notice.value).toBeNull();
	});
});
