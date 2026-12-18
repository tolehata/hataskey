/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目・保存先は本物を使い、外に出る物（ダイアログ・サーバー・ドライブ・再読み込み）だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: {
		waiting: vi.fn(() => () => {}), alert: vi.fn(async () => undefined), select: vi.fn(), actions: vi.fn(), confirm: vi.fn(), toast: vi.fn(), success: vi.fn(),
		form: vi.fn(), inputText: vi.fn(), popup: vi.fn(() => ({ dispose: vi.fn() })), apiWithDialog: vi.fn(async () => undefined),
	},
	api: vi.fn(),
	folder: vi.fn(),
	file: vi.fn(),
	utility: {
		cloudBackup: vi.fn(async () => undefined),
		restoreFromCloudBackup: vi.fn(async () => undefined),
		listCloudBackups: vi.fn(async () => []),
		deleteCloudBackup: vi.fn(async () => undefined),
		enableAutoBackup: vi.fn(async () => undefined),
		shouldSuggestRestoreBackup: { value: true },
	},
	clearCache: vi.fn(async () => undefined),
	unison: vi.fn(),
	refreshMuted: vi.fn(),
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
vi.mock('@/preferences/utility.js', () => mocks.utility);
vi.mock('@/utility/drive.js', () => ({ selectDriveFolder: mocks.folder, selectFile: mocks.file, chooseDriveFile: vi.fn() }));
vi.mock('@/utility/clear-cache.js', () => ({ clearCache: mocks.clearCache }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload: mocks.unison }));
vi.mock('@/utility/muted-users.js', () => ({ refreshMutedUsers: mocks.refreshMuted }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => endpoint === 'i/update' ? (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params) : mocks.api(endpoint, params),
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { canChangeSetting, hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { driveSummary, requestedJobs } = await import('../drive-summary.js');
const { importProfileFile, isProfileShape, removeCloudBackup, restoreFromCloud } = await import('../profile-actions.js');
const { flushAccount } = await import('../server-stores.js');
const { store } = await import('@/store.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const server = createAccountServer();
holder.server = server;

// 付表の「ドライブとデータ」の 36 の鍵
const PAGES: Record<string, string[]> = {
	'data/drive': ['driveUsage', 'driveClean', 'uploadFolder', 'keepFilename', 'alwaysSensitive', 'autoSensitive', 'imgQ', 'movQ', 'watermark', 'watermarkDefault', 'watermarkSync'],
	'data/backup': ['autoBackup', 'profileNow', 'profilesList', 'cloudBackup', 'hataTransfer'],
	'data/export': ['expNotes', 'expFav', 'expClip', 'expFollow', 'expList', 'expMute', 'expBlock', 'expAnt', 'impFollow', 'impList', 'impMute', 'impBlock', 'impAnt', 'impReplies', 'expNoMute', 'expNoIdle'],
	'data/cache': ['clearCache', 'tips', 'tipsOff', 'readChats'],
};
/** 保存せず、書き出し・読み込みの前に聞くスイッチ。ページに行は無い */
const ASKED = ['impReplies', 'expNoMute', 'expNoIdle'];
const IMPORT_POLICIES: Record<string, string> = { impFollow: 'canImportFollowing', impList: 'canImportUserLists', impMute: 'canImportMuting', impBlock: 'canImportBlocking', impAnt: 'canImportAntennas' };

const initial = { id: 'me', username: 'hata', alwaysMarkNsfw: false, autoSensitive: false, movedTo: null, policies: { watermarkAvailable: true, chatAvailability: 'available', ...Object.fromEntries(Object.values(IMPORT_POLICIES).map(p => [p, true])) } };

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
	for (const mock of [...Object.values(mocks.os), mocks.api, mocks.folder, mocks.file, mocks.clearCache, mocks.unison, mocks.refreshMuted, ...Object.entries(mocks.utility).flatMap(([, v]) => typeof v === 'function' ? [v] : [])]) mock.mockReset();
	mocks.os.waiting.mockReturnValue(vi.fn());
	mocks.os.popup.mockReturnValue({ dispose: vi.fn() });
	mocks.os.alert.mockResolvedValue(undefined);
	mocks.os.apiWithDialog.mockResolvedValue(undefined);
	mocks.utility.cloudBackup.mockResolvedValue(undefined);
	mocks.utility.restoreFromCloudBackup.mockResolvedValue(undefined);
	mocks.utility.listCloudBackups.mockResolvedValue([]);
	mocks.utility.deleteCloudBackup.mockResolvedValue(undefined);
	mocks.utility.shouldSuggestRestoreBackup.value = true;
	mocks.api.mockResolvedValue(undefined);
	requestedJobs.clear();
	driveSummary.value = { usage: null, capacity: null, folder: null };
	window.localStorage.clear();
	await store.set('enablePreferencesAutoCloudBackup', false);
	for (const key of ASKED) await def(key).store!.reset();
});
afterEach(() => {
	vi.restoreAllMocks();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

async function save(key: string, value: unknown): Promise<void> {
	const saving = changer.change(def(key), value);
	await Promise.resolve();
	flushAccount();
	await saving;
}

describe('定義とページ', () => {
	const category = settingCategories.find(c => c.id === 'data')!;

	test('付表の data の 36 の鍵が、定義とページの両方にある。保存しない 3 つは確認の中で、定義だけ', () => {
		expect(category.hue).toBe(215);
		expect(category.icon).toBe('ti ti-database');
		expect(category.pages.map(p => p.path)).toEqual(Object.keys(PAGES));
		expect(Object.values(PAGES).flat()).toHaveLength(36);
		for (const [path, keys] of Object.entries(PAGES)) {
			const page = category.pages.find(p => p.path === path)!;
			for (const key of keys) {
				expect(def(key).page, key).toBe(path);
				expect(hasRowOf(category, page, key), key).toBe(!ASKED.includes(key));
			}
		}
		expect([...settingDefs.values()].filter(d => d.page.startsWith('data/')).map(d => d.key).sort()).toEqual(Object.values(PAGES).flat().sort());
		// 持ち主は「ドライブ」。「バックアップ」にも添える
		expect(hasRowOf(category, pageOf('data/backup')!, 'watermarkSync')).toBe(true);
	});

	test('どの項目にも、名前と検索の語がある。保存しない 3 つは、保存の鍵を持たない', () => {
		for (const key of Object.values(PAGES).flat()) {
			expect(def(key).label.trim(), key).not.toBe('');
			expect(def(key).aliases?.length ?? 0, key).toBeGreaterThan(0);
		}
		for (const key of ASKED) expect(def(key).store!.prefKeys, key).toEqual([]);
	});

	test('移した端末の鍵は、画面の項目が持つ', () => {
		const keys = [...settingDefs.values()].filter(d => d.page.startsWith('data/')).flatMap(d => d.store?.prefKeys ?? []);
		expect(keys.sort()).toEqual(['defaultImageCompressionLevel', 'defaultVideoCompressionLevel', 'defaultWatermarkPresetId', 'keepOriginalFilename', 'uploadFolder', 'watermarkPresets']);
	});

	test('圧縮は 4 択で、初期値は「中」。ウォーターマークは、すべて消す（初期値に戻す）を出さない', () => {
		for (const key of ['imgQ', 'movQ']) expect(def(key).options!.map(o => o.value), key).toEqual([0, 1, 2, 3]);
		expect(def('imgQ').store!.initial()).toBe(2);
		expect(def('watermark').resettable).toBe(false);
	});
});

describe('ドライブ', () => {
	test('ページを開くと、使用量と保存先のフォルダーの名前を 1 回ずつ聞く。取れなければ空', async () => {
		await prefer.commit('uploadFolder', 'fld1');
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'drive') return { capacity: 1000, usage: 250 };
			throw new Error('offline');
		});
		await pageOf('data/drive')!.onShown!();
		expect(mocks.api.mock.calls.map(([endpoint]) => endpoint).sort()).toEqual(['drive', 'drive/folders/show']);
		expect(driveSummary.value).toEqual({ usage: 250, capacity: 1000, folder: null });
	});

	test('保存先のフォルダーを選ぶと保存し、名前を取り直す。ルートを選べば null', async () => {
		mocks.folder.mockResolvedValueOnce([{ id: 'fld1' }]);
		mocks.api.mockImplementation(async (endpoint: string) => endpoint === 'drive' ? { capacity: 1, usage: 0 } : { name: '写真' });
		await def('uploadFolder').run!({ changer });
		expect(prefer.s.uploadFolder).toBe('fld1');
		expect(driveSummary.value.folder).toBe('写真');
		mocks.folder.mockResolvedValueOnce([null]);
		await def('uploadFolder').run!({ changer });
		expect(prefer.s.uploadFolder).toBeNull();
	});

	test('ロールで alwaysMarkNsfw の人は、alwaysSensitive がオンで押せず、autoSensitive を変えると i/update の引数は { autoSensitive } だけ', async () => {
		$i.policies.alwaysMarkNsfw = true;
		expect(def('alwaysSensitive').store!.get()).toBe(true);
		expect(canChangeSetting(def('alwaysSensitive'))).toBe(false);
		expect(def('alwaysSensitive').reason!()).toBe('ロールで設定されています');
		expect(def('alwaysSensitive').locked!(false)).toBe('ロールで設定されています');
		expect(def('alwaysSensitive').locked!(true)).toBeNull();
		await save('autoSensitive', true);
		expect(server.sent).toEqual([{ autoSensitive: true }]);
	});

	test('ロールで強いられていない人は、alwaysSensitive を変えられ、i/update の引数は { alwaysMarkNsfw } だけ', async () => {
		expect(canChangeSetting(def('alwaysSensitive'))).toBe(true);
		expect(def('alwaysSensitive').reason!()).toBeNull();
		await save('alwaysSensitive', true);
		expect(server.sent).toEqual([{ alwaysMarkNsfw: true }]);
	});

	test('ウォーターマークは、使えるロールの人にだけ出す。使うウォーターマークの選択肢は、プリセットの名前', async () => {
		for (const key of ['watermark', 'watermarkDefault', 'watermarkSync']) expect(isSettingShown(def(key), true), key).toBe(true);
		await prefer.commit('watermarkPresets', [{ id: 'w1', name: '', layers: [] }, { id: 'w2', name: '署名', layers: [] }] as never);
		expect(def('watermarkDefault').options!.map(o => [o.value, o.label])).toEqual([[null, 'なし'], ['w1', '(名前はありません)'], ['w2', '署名']]);
		$i.policies.watermarkAvailable = false;
		for (const key of ['watermark', 'watermarkDefault', 'watermarkSync']) expect(isSettingShown(def(key), true), key).toBe(false);
	});
});

describe('バックアップ', () => {
	test('autoBackup をオンにして名前の入力をキャンセルすると、オフのまま。名前が要ると知らせる', async () => {
		mocks.os.inputText.mockResolvedValueOnce({ canceled: true });
		await changer.change(def('autoBackup'), true);
		expect(store.s.enablePreferencesAutoCloudBackup).toBe(false);
		expect(mocks.utility.cloudBackup).not.toHaveBeenCalled();
		expect(mocks.os.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }));
	});

	test('名前を付ければオンになり、すぐに 1 回バックアップする。名前があれば聞かない。オフにしても何も送らない', async () => {
		mocks.os.inputText.mockResolvedValueOnce({ canceled: false, result: 'メイン' });
		await changer.change(def('autoBackup'), true);
		expect(prefer.profile.name).toBe('メイン');
		expect(store.s.enablePreferencesAutoCloudBackup).toBe(true);
		expect(mocks.utility.cloudBackup).toHaveBeenCalledOnce();
		await changer.change(def('autoBackup'), false);
		expect(store.s.enablePreferencesAutoCloudBackup).toBe(false);
		await changer.change(def('autoBackup'), true);
		expect(mocks.os.inputText).toHaveBeenCalledOnce();
		expect(mocks.utility.cloudBackup).toHaveBeenCalledTimes(2);
	});

	test('今すぐバックアップは、名前が無ければ先に聞く。取れたら知らせ、取れなければ理由を出す', async () => {
		mocks.os.inputText.mockResolvedValueOnce({ canceled: true });
		await def('cloudBackup').run!({});
		expect(mocks.utility.cloudBackup).not.toHaveBeenCalled();
		prefer.renameProfile('メイン');
		await def('cloudBackup').run!({});
		expect(mocks.utility.cloudBackup).toHaveBeenCalledOnce();
		expect(mocks.os.success).toHaveBeenCalledOnce();
		mocks.utility.cloudBackup.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'SOMETHING', message: '保存できません' }));
		await def('cloudBackup').run!({});
		expect(mocks.os.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
	});

	test('クラウドから復元をキャンセルすると localStorage は変わらず、今の復元も呼ばない。進めたら、復元に渡す', async () => {
		window.localStorage.setItem('preferences', 'before');
		mocks.os.confirm.mockResolvedValueOnce({ canceled: true });
		await restoreFromCloud();
		expect(window.localStorage.getItem('preferences')).toBe('before');
		expect(mocks.utility.restoreFromCloudBackup).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValueOnce({ canceled: false });
		await restoreFromCloud();
		expect(mocks.utility.restoreFromCloudBackup).toHaveBeenCalledOnce();
	});

	test('ファイルから読み込むときも、確認をキャンセルすれば何も変えない', async () => {
		window.localStorage.setItem('preferences', 'before');
		mocks.os.confirm.mockResolvedValueOnce({ canceled: true });
		await importProfileFile();
		expect(window.localStorage.getItem('preferences')).toBe('before');
		expect(mocks.unison).not.toHaveBeenCalled();
	});

	test('保存したプロファイルの削除は、確認してから。キャンセルなら消さない', async () => {
		mocks.os.confirm.mockResolvedValueOnce({ canceled: true });
		expect(await removeCloudBackup('メイン')).toBe(false);
		expect(mocks.utility.deleteCloudBackup).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValueOnce({ canceled: false });
		expect(await removeCloudBackup('メイン')).toBe(true);
		expect(mocks.utility.deleteCloudBackup).toHaveBeenCalledWith('メイン');
	});

	test('Hataskey 独自設定の書き出しと読み込みは、今の窓を開く', async () => {
		await def('hataTransfer').run!({});
		expect(mocks.os.popup).toHaveBeenCalledOnce();
	});
});

describe('アカウントデータ', () => {
	test('書き出しを押すと、依頼して知らせ、その行は押せなくなる。失敗すれば、押せるまま', async () => {
		expect(canChangeSetting(def('expNotes'))).toBe(true);
		await def('expNotes').run!({});
		expect(mocks.api).toHaveBeenCalledWith('i/export-notes', {});
		expect(mocks.os.alert).toHaveBeenCalledWith({ type: 'info', text: expect.stringContaining('エクスポートをリクエストしました') });
		expect(canChangeSetting(def('expNotes'))).toBe(false);
		expect(def('expNotes').reason!()).toBe('依頼しました');
		// ほかの行は押せる
		expect(canChangeSetting(def('expFav'))).toBe(true);
		mocks.api.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'RATE_LIMIT_EXCEEDED' }));
		await def('expFav').run!({});
		expect(canChangeSetting(def('expFav'))).toBe(true);
		expect(mocks.os.alert).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'error' }));
	});

	test('フォローの書き出しは、除外するかを先に聞き、答えを引数にする。キャンセルなら送らない', async () => {
		mocks.os.form.mockResolvedValueOnce({ canceled: true });
		await def('expFollow').run!({});
		expect(mocks.api).not.toHaveBeenCalled();
		mocks.os.form.mockResolvedValueOnce({ canceled: false, result: { excludeMuting: true, excludeInactive: false } });
		await def('expFollow').run!({});
		expect(mocks.api).toHaveBeenCalledWith('i/export-following', { excludeMuting: true, excludeInactive: false });
		// 聞いた答えは、この画面を開いている間だけ覚える
		expect(def('expNoMute').store!.get()).toBe(true);
		expect(def('expNoIdle').store!.get()).toBe(false);
	});

	test('フォローの読み込みの確認に「ほかのサーバーへも送られます」がある。進めたら、選んだファイルと返信の指定で送る', async () => {
		mocks.os.form.mockResolvedValueOnce({ canceled: false, result: { withReplies: true } });
		mocks.os.confirm.mockResolvedValueOnce({ canceled: false });
		mocks.file.mockResolvedValueOnce({ id: 'file1' });
		await def('impFollow').run!({});
		expect(mocks.os.confirm).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('ほかのサーバーへも送られます') }));
		expect(mocks.api).toHaveBeenCalledWith('i/import-following', { fileId: 'file1', withReplies: true });
		expect(canChangeSetting(def('impFollow'))).toBe(false);
	});

	test('ブロックも同じく、確認にほかのサーバーへ送られると出る。リストとミュートは出ない。キャンセルなら、ファイルも選ばない', async () => {
		mocks.os.confirm.mockResolvedValueOnce({ canceled: true });
		await def('impBlock').run!({});
		expect(mocks.os.confirm).toHaveBeenLastCalledWith(expect.objectContaining({ text: expect.stringContaining('ほかのサーバーへも送られます') }));
		expect(mocks.file).not.toHaveBeenCalled();
		expect(mocks.api).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValueOnce({ canceled: true });
		await def('impList').run!({});
		expect(mocks.os.confirm.mock.calls.at(-1)![0].text).not.toContain('ほかのサーバー');
	});

	test('ファイル選びをやめたあとも、もう一度押すとまた選べる', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		mocks.file.mockReturnValueOnce(new Promise(() => {}));
		void def('impAnt').run!({});
		await vi.waitFor(() => expect(mocks.file).toHaveBeenCalledTimes(1));
		mocks.file.mockResolvedValueOnce({ id: 'file2' });
		await def('impAnt').run!({});
		expect(mocks.file).toHaveBeenCalledTimes(2);
		expect(mocks.api).toHaveBeenCalledWith('i/import-antennas', { fileId: 'file2' });
		mocks.os.confirm.mockReset();
	});

	test('ファイルが決まって送っている間は、2 度目を送らない', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		let finish!: () => void;
		mocks.api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
		mocks.file.mockResolvedValue({ id: 'file3' });
		const first = def('impAnt').run!({});
		await vi.waitFor(() => expect(mocks.api).toHaveBeenCalledTimes(1));
		await def('impAnt').run!({});
		expect(mocks.api).toHaveBeenCalledTimes(1);
		finish();
		await first;
		mocks.os.confirm.mockReset();
		mocks.file.mockReset();
	});

	test('プロファイルの形でないファイルは読み込まない', () => {
		expect(isProfileShape({})).toBe(false);
		expect(isProfileShape({ preferences: [] })).toBe(false);
		expect(isProfileShape({ preferences: { a: 1 } })).toBe(false);
		expect(isProfileShape(null)).toBe(false);
		expect(isProfileShape({ preferences: { a: [], b: [1] } })).toBe(true);
	});

	test('ミュートの読み込みのあとは、ミュートした人の一覧を段階的に取り直す', async () => {
		mocks.os.confirm.mockResolvedValueOnce({ canceled: false });
		mocks.file.mockResolvedValueOnce({ id: 'file1' });
		await def('impMute').run!({});
		expect(mocks.api).toHaveBeenCalledWith('i/import-muting', { fileId: 'file1' });
		expect(mocks.refreshMuted).toHaveBeenCalledOnce();
	});

	test('読み込みは、ロールのポリシーと、移行済みでないときだけ出す。書き出しは常に出す', () => {
		for (const [key, policy] of Object.entries(IMPORT_POLICIES)) {
			expect(isSettingShown(def(key), true), key).toBe(true);
			$i.policies[policy] = false;
			expect(isSettingShown(def(key), true), key).toBe(false);
			$i.policies[policy] = true;
		}
		$i.movedTo = 'someone';
		for (const key of Object.keys(IMPORT_POLICIES)) expect(isSettingShown(def(key), true), key).toBe(false);
		expect(isSettingShown(def('expNotes'), true)).toBe(true);
	});
});

describe('キャッシュと初期化', () => {
	test('キャッシュの削除は、確認してから。キャンセルなら何もしない。進めたら、ためた変更を片付けて消す', async () => {
		mocks.os.confirm.mockResolvedValueOnce({ canceled: true });
		await def('clearCache').run!({});
		expect(mocks.clearCache).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValueOnce({ canceled: false });
		await def('clearCache').run!({});
		expect(mocks.os.confirm.mock.calls[0][0].text).toContain('設定と下書きは消えません');
		expect(mocks.clearCache).toHaveBeenCalledOnce();
	});

	test('ヒントの再表示と非表示は、確認なしで、知らせる', async () => {
		await def('tipsOff').run!({});
		expect(Object.keys(store.s.tips).length).toBeGreaterThan(0);
		await def('tips').run!({});
		expect(store.s.tips).toEqual({});
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		expect(mocks.os.success).toHaveBeenCalledTimes(2);
	});

	test('すべて既読は、チャットを使えるロールのときだけ出る。確認なしで chat/read-all を呼ぶ', async () => {
		expect(isSettingShown(def('readChats'), true)).toBe(true);
		await def('readChats').run!({});
		expect(mocks.os.apiWithDialog).toHaveBeenCalledWith('chat/read-all', {});
		$i.policies.chatAvailability = 'unavailable';
		expect(isSettingShown(def('readChats'), true)).toBe(false);
	});
});
