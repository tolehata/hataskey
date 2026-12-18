/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { SettingRow } from '../catalog.js';
import type { SettingDef } from '../types.js';
import type { MenuItem } from '@/types/menu.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目・保存先・反映は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: {
		waiting: vi.fn(), alert: vi.fn(), select: vi.fn(), actions: vi.fn(), confirm: vi.fn(), inputText: vi.fn(), popupMenu: vi.fn(),
		authenticateDialog: vi.fn(), apiWithDialog: vi.fn(), chooseFileFromPc: vi.fn(), cropImageFile: vi.fn(), launchUploader: vi.fn(),
	},
	/** i/update のほかの API */
	api: vi.fn(),
	signout: vi.fn(),
	signoutAll: vi.fn(),
	cloudBackup: vi.fn(),
	claimAchievement: vi.fn(),
	chooseDriveFile: vi.fn(),
	suggestReload: vi.fn(),
	push: vi.fn(),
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
vi.mock('@/signout.js', () => ({ signout: mocks.signout, signoutAll: mocks.signoutAll }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: mocks.cloudBackup }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: mocks.claimAchievement }));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile: mocks.chooseDriveFile }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: mocks.push } }));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => endpoint === 'i/update'
		? (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params)
		: mocks.api(endpoint, params),
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { forgetConcrntLink } = await import('../link-concrnt.js');
const { flushAccount } = await import('../server-stores.js');
const { staged } = await import('../staged.js');
const { store } = await import('@/store.js');
const { instance } = await import('@/instance.js');
const { i18n } = await import('@/i18n.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const server = createAccountServer();
holder.server = server;

// 付表の「アカウント」
const KEYS: Record<string, string[]> = {
	'account/profile': ['avatar', 'banner', 'name', 'bio', 'location', 'birthday', 'profileLang', 'profileFields', 'qr', 'avatarDecoration', 'followedMessage', 'reactionAcceptance', 'isBot', 'isCat'],
	'account/security': ['email', 'password', 'twoFactor', 'passkey', 'passwordless', 'signins', 'regenToken', 'concrntSignin'],
	'account/manage': ['accounts', 'accountStats', 'accountInfo', 'migrateIn', 'migrateOut', 'logout', 'logoutAll', 'closeAccount'],
	'account/hata': ['noteCharm', 'badgeUtageOk', 'badgeUtageNg', 'badgeFlower'],
};

const initial = {
	id: 'me', username: 'hata', name: 'はた太郎', description: '空', location: null, birthday: null, followedMessage: null, lang: null,
	avatarId: 'a1', avatarUrl: 'https://example.test/a1', avatarBlurhash: 'x', bannerId: null, bannerUrl: null, bannerBlurhash: null,
	avatarDecorations: [], fields: [], isCat: false, isBot: false, email: null, emailVerified: false,
	twoFactorEnabled: false, securityKeysList: [], usePasswordLessLogin: false, isDeleted: false, policies: { canUseNoteCharm: true },
};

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
	for (const mock of [...Object.values(mocks.os), mocks.api, mocks.signout, mocks.signoutAll, mocks.cloudBackup, mocks.claimAchievement, mocks.chooseDriveFile, mocks.suggestReload, mocks.push]) mock.mockReset();
	mocks.os.waiting.mockReturnValue(vi.fn());
	mocks.os.confirm.mockResolvedValue({ canceled: false });
	mocks.os.authenticateDialog.mockResolvedValue({ canceled: false, result: { password: 'secret-pass', token: '123456' } });
	mocks.os.apiWithDialog.mockImplementation((endpoint: string, params: object) => mocks.api(endpoint, params));
	mocks.api.mockResolvedValue({});
	instance.enableConcrntSignin = false;
	await store.set('enablePreferencesAutoCloudBackup', false);
	forgetConcrntLink();
});
afterEach(() => {
	staged.discard();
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

describe('項目の並び', () => {
	test('付表のアカウントの 34 の鍵が、定義とページの両方にある', () => {
		const category = settingCategories.find(c => c.id === 'account')!;
		expect(settingCategories[0]).toBe(category);
		expect(category.pages.map(page => page.path)).toEqual(Object.keys(KEYS));
		for (const [path, keys] of Object.entries(KEYS)) {
			expect([...settingDefs.values()].filter(d => d.page === path).map(d => d.key).sort(), path).toEqual([...keys].sort());
			expect(pageOf(path)!.groups.flatMap(group => keysInRows(group.rows)).sort(), path).toEqual([...keys].sort());
			for (const key of keys) expect(hasRowOf(category, pageOf(path)!, key), key).toBe(true);
		}
		expect(Object.values(KEYS).flat()).toHaveLength(34);
	});

	test('行の種類と項目の種類が合い、開く先か、すること、保存先のどれかがある', () => {
		const kinds: Partial<Record<SettingRow['as'], string[]>> = { tiles: ['switch'], links: ['nav', 'action'], fields: ['text', 'area'], select: ['select'] };
		const check = (rows: readonly SettingRow[]) => {
			for (const row of rows) {
				if ('rows' in row) check(row.rows);
				else for (const key of keysInRows([row])) expect(kinds[row.as], key).toContain(def(key).kind);
			}
		};
		for (const path of Object.keys(KEYS)) check(pageOf(path)!.groups.flatMap(group => group.rows));
		for (const key of Object.values(KEYS).flat()) {
			const d = def(key);
			expect(d.kind === 'nav' ? d.panel : d.kind === 'action' ? d.run : d.store, key).toBeTruthy();
		}
	});

	test('サーバーに保存する項目には「初期値に戻す」が無い', () => {
		for (const key of Object.values(KEYS).flat()) {
			if (def(key).store != null && key !== 'reactionAcceptance') expect(def(key).resettable, key).toBe(false);
		}
	});

	test('赤く見せるのは、アカウントの閉鎖だけ', () => {
		const danger = pageOf('account/manage')!.groups.flatMap(group => group.rows).flatMap(row => row.as === 'links' ? row.items.filter(item => item.danger).map(item => item.key) : []);
		expect(danger).toEqual(['closeAccount']);
	});

	test('すべての端末からログアウトするのは再生成で、「全アカウント」のログアウトと名前を混ぜない', () => {
		expect(def('logoutAll').label).toBe(i18n.ts.logoutAll);
		expect(def('logoutAll').label).not.toContain('端末');
	});
});

describe('反映で送る引数', () => {
	test('名前を空にして反映すると name: null', async () => {
		expect(await apply({ name: '' })).toEqual({ name: null });
		expect($i.name).toBeNull();
	});

	test('字の欄は、空なら null、ほかはそのまま。1 回にまとまる', async () => {
		expect(await apply({ bio: '', location: '東京', birthday: '2000-01-02', followedMessage: 'ありがとう' }))
			.toEqual({ description: null, location: '東京', birthday: '2000-01-02', followedMessage: 'ありがとう' });
		expect(mocks.claimAchievement).toHaveBeenCalledWith('profileFilled');
	});

	test('追加情報の空の行は送らない', async () => {
		expect(await apply({ profileFields: [{ id: 'x', name: 'Web', value: 'https://example.test' }, { name: '', value: 'a' }, { name: 'b', value: '' }, { name: '', value: '' }] }))
			.toEqual({ fields: [{ name: 'Web', value: 'https://example.test' }] });
	});

	test('空の行を足しただけなら、変更に数えない', async () => {
		await changer.change(def('profileFields'), [{ name: '', value: '' }]);
		expect(staged.size.value).toBe(0);
	});

	test('装飾の url は送らない', async () => {
		const sent = await apply({ avatarDecoration: [{ id: 'd1', url: 'https://example.test/d1', availableUntil: null, angle: .25, scale: 1.2 }, { id: 'd2', url: 'https://example.test/d2', flipH: true, offsetX: .1, offsetY: -.1, opacity: .5 }] });
		expect(sent).toEqual({ avatarDecorations: [
			{ id: 'd1', angle: .25, flipH: false, offsetX: 0, offsetY: 0, scale: 1.2, opacity: 1 },
			{ id: 'd2', angle: 0, flipH: true, offsetX: .1, offsetY: -.1, scale: 1, opacity: .5 },
		] });
	});

	test('アイコンは id だけを送り、返事の URL が手元に入る。外すと null', async () => {
		const api = vi.spyOn(server, 'api').mockImplementation(async (_, patch) => {
			server.sent.push(patch);
			return { avatarId: patch.avatarId, avatarUrl: 'https://example.test/new', avatarBlurhash: 'y' };
		});
		expect(await apply({ avatar: { id: 'a2', url: 'https://example.test/file' } })).toEqual({ avatarId: 'a2' });
		expect($i).toMatchObject({ avatarId: 'a2', avatarUrl: 'https://example.test/new', avatarBlurhash: 'y' });
		expect(mocks.claimAchievement.mock.calls).toEqual([['profileFilled']]);
		mocks.claimAchievement.mockClear();
		server.sent.length = 0;
		expect(await apply({ avatar: null })).toEqual({ avatarId: null });
		expect(mocks.claimAchievement).not.toHaveBeenCalled();
		api.mockRestore();
	});

	test.each([['syuilo', 'setNameToSyuilo'], ['NoriDev', 'setNameToNoriDev'], ['hatacha', 'setNameToHatacha']])('名前を %s にした実績', async (name, achievement) => {
		await apply({ name });
		expect(mocks.claimAchievement).toHaveBeenCalledWith(achievement);
	});

	test('ネコにすると、投稿ボタンの名前も変わる。自分で決めた名前は、ネコをやめても戻さない', async () => {
		await prefer.commit('renameTheButtonInPostFormToNya', false);
		await apply({ isCat: true });
		expect(mocks.claimAchievement).toHaveBeenCalledWith('markedAsCat');
		expect(prefer.s.renameTheButtonInPostFormToNya).toBe(true);
		expect(prefer.s.renameTheButtonInPostFormToNyaManualSet).toBe(false);
		expect(mocks.suggestReload).toHaveBeenCalledTimes(1);
		server.sent.length = 0;
		await apply({ isCat: false });
		expect(prefer.s.renameTheButtonInPostFormToNya).toBe(false);
		server.sent.length = 0;
		await prefer.commit('renameTheButtonInPostFormToNya', true);
		await prefer.commit('renameTheButtonInPostFormToNyaManualSet', true);
		mocks.suggestReload.mockClear();
		await apply({ isCat: true });
		server.sent.length = 0;
		await apply({ isCat: false });
		expect(prefer.s.renameTheButtonInPostFormToNya).toBe(true);
		expect(mocks.suggestReload).not.toHaveBeenCalled();
	});
});

describe('その場で保存する項目', () => {
	test('記録のバッジは、値が無ければオンに見え、オフだけを送る', async () => {
		expect(['badgeUtageOk', 'badgeUtageNg', 'badgeFlower'].map(key => changer.valueOf(def(key)))).toEqual([true, true, true]);
		const saving = changer.change(def('badgeUtageNg'), false);
		flushAccount();
		await saving;
		expect(server.sent).toEqual([{ showUtageInterruptionCount: false }]);
	});

	test('言語', async () => {
		const saving = changer.change(def('profileLang'), 'ja');
		flushAccount();
		await saving;
		expect(server.sent).toEqual([{ lang: 'ja' }]);
		expect(def('profileLang').options!.length).toBeGreaterThan(50);
	});

	test('パスキーが無い・二段階認証が無いとき、passwordless は押せない', () => {
		const states = [[false, []], [true, []], [false, [{ id: 'k' }]], [true, [{ id: 'k' }]]] as const;
		expect(states.map(([twoFactorEnabled, securityKeysList]) => {
			Object.assign($i, { twoFactorEnabled, securityKeysList });
			return def('passwordless').enabled!();
		})).toEqual([false, false, false, true]);
	});

	test('passwordless は専用の API に送り、返事のあと手元も変える', async () => {
		Object.assign($i, { twoFactorEnabled: true, securityKeysList: [{ id: 'k' }] });
		await changer.change(def('passwordless'), true);
		expect(mocks.api.mock.calls).toEqual([['i/2fa/password-less', { value: true }]]);
		expect($i.usePasswordLessLogin).toBe(true);
		expect(server.sent).toEqual([]);
	});
});

describe('アイコンとバナーのメニュー', () => {
	async function menu(key: string): Promise<MenuItem[]> {
		await def(key).run!();
		return mocks.os.popupMenu.mock.lastCall![0];
	}

	const action = (items: MenuItem[], text: string) => (items.find(item => 'text' in item && item.text === text && 'action' in item) as { action: () => unknown } | undefined)?.action;

	test('ドライブから選ぶと、送らずにためる', async () => {
		mocks.chooseDriveFile.mockResolvedValue([{ id: 'f1', url: 'https://example.test/f1', type: 'image/png' }]);
		const anchor = window.document.createElement('button');
		await def('avatar').run!({ anchor });
		expect(mocks.os.popupMenu.mock.lastCall![1]).toBe(anchor);
		await action(mocks.os.popupMenu.mock.lastCall![0], i18n.ts.fromDrive)!();
		expect(mocks.chooseDriveFile).toHaveBeenCalledWith({ multiple: false, excludeSensitive: true });
		expect(staged.valueOf(def('avatar'))).toEqual({ id: 'f1', url: 'https://example.test/f1' });
		expect(server.sent).toEqual([]);
	});

	test.each([['avatar', 1], ['banner', 2]])('アップロードは、切り抜くかを聞く（%s）', async (key, aspectRatio) => {
		const [picked, cropped] = [new File([], 'a.png'), new File([], 'b.png')];
		mocks.os.chooseFileFromPc.mockResolvedValue([picked]);
		mocks.os.cropImageFile.mockResolvedValue(cropped);
		mocks.os.launchUploader.mockResolvedValue([{ id: 'up', url: 'https://example.test/up', type: 'image/webp' }]);
		await action(await menu(key), i18n.ts.upload)!();
		expect(mocks.os.cropImageFile).toHaveBeenCalledWith(picked, { aspectRatio });
		expect(mocks.os.launchUploader).toHaveBeenLastCalledWith([cropped], { multiple: false });
		expect(staged.valueOf(def(key))).toEqual({ id: 'up', url: 'https://example.test/up' });
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await action(await menu(key), i18n.ts.upload)!();
		expect(mocks.os.launchUploader).toHaveBeenLastCalledWith([picked], { multiple: false });
	});

	test('「外す」は、画像があるときだけ。ためた画像も外せる', async () => {
		expect(action(await menu('banner'), i18n.ts.detach)).toBeUndefined();
		await changer.change(def('banner'), { id: 'b1', url: 'https://example.test/b1' });
		await action(await menu('banner'), i18n.ts.detach)!();
		expect(staged.size.value).toBe(0);
		await action(await menu('avatar'), i18n.ts.detach)!();
		expect(staged.valueOf(def('avatar'))).toBeNull();
	});
});

describe('サーバーが断る画像', () => {
	const items = async (key: string): Promise<string[]> => {
		await def(key).run!();
		return (mocks.os.popupMenu.mock.lastCall![0] as MenuItem[]).flatMap(item => 'text' in item && 'action' in item ? [String(item.text)] : []);
	};
	const choose = async (key: string, file: object) => {
		mocks.chooseDriveFile.mockResolvedValue([{ id: 'f1', url: 'https://example.test/f1', isSensitive: false, ...file }]);
		await def(key).run!();
		await (mocks.os.popupMenu.mock.lastCall![0] as { text?: string; action: () => unknown }[]).find(item => item.text === i18n.ts.fromDrive)!.action();
	};

	test.each(['avatar', 'banner'])('画像でない物とセンシティブな物は、ためずに知らせる（%s）', async key => {
		await choose(key, { type: 'video/mp4' });
		expect(mocks.os.alert.mock.lastCall![0]).toEqual({ type: 'error', text: '画像ファイルを選んでください。' });
		await choose(key, { type: 'image/png', isSensitive: true });
		expect(mocks.os.alert.mock.lastCall![0]).toEqual({ type: 'error', title: i18n.ts.cannotSelectSensitiveMedia, text: i18n.ts.cannotSelectSensitiveMediaDescription });
		expect(mocks.os.alert).toHaveBeenCalledTimes(2);
		expect(staged.size.value).toBe(0);
	});

	test('ロールで更新を許されていなければ、外すことだけができる', async () => {
		$i.policies = { canUpdateBioMedia: false };
		expect(await items('avatar')).toEqual([i18n.ts.detach]);
		expect(def('avatar').enabled!()).toBe(true);
		// 画像が無ければ、できることが無い
		expect(def('banner').enabled!()).toBe(false);
		$i.policies = { canUpdateBioMedia: true };
		expect(def('banner').enabled!()).toBe(true);
		expect(await items('banner')).toEqual([i18n.ts.upload, i18n.ts.fromDrive]);
	});

	test('ロールで断られたら、断られうる変更の名前を示す。自己紹介は断られない', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const fail = async () => {
			const reply = server.defer();
			const applying = changer.applyStaged();
			reply.reject({ code: 'RESTRICTED_BY_ROLE', message: 'This feature is restricted by your role.', id: 'x' });
			expect(await applying).toBe(false);
			return changer.notice.value!.message;
		};
		await changer.change(def('name'), '新しい名前');
		await changer.change(def('bio'), '自己紹介');
		await changer.change(def('avatar'), { id: 'f1', url: 'https://example.test/f1' });
		// 外すのは断られない
		$i.bannerId = 'b1';
		await changer.change(def('banner'), null);
		expect(await fail()).toBe(`アイコン画像: ${i18n.ts.permissionDeniedErrorDescription}`);
		await changer.change(def('avatarDecoration'), [{ id: 'd1', url: 'https://example.test/d1' }]);
		expect(await fail()).toBe(`アイコン画像 / ${def('avatarDecoration').label}: ${i18n.ts.permissionDeniedErrorDescription}`);
	});

	test('ログアウトの前に反映して失敗したときも、理由を示す', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await changer.change(def('avatar'), { id: 'f1', url: 'https://example.test/f1' });
		mocks.os.actions.mockResolvedValue({ canceled: false, result: 'apply' });
		const reply = server.defer();
		const running = def('logout').run!();
		reply.reject({ code: 'AVATAR_NOT_AN_IMAGE', message: 'x', id: 'x' });
		await running;
		expect(mocks.os.alert.mock.lastCall![0]).toEqual({ type: 'error', title: '反映できませんでした', text: 'アイコン画像: 画像ファイルを選んでください。' });
		expect(mocks.signout).not.toHaveBeenCalled();
	});
});

describe('本人確認の要る操作', () => {
	const cancel = () => mocks.os.authenticateDialog.mockResolvedValue({ canceled: true, result: undefined });
	const typed = (...values: (string | null)[]) => {
		for (const value of values) mocks.os.inputText.mockResolvedValueOnce(value == null ? { canceled: true } : { canceled: false, result: value });
	};

	test.each(['password', 'regenToken', 'closeAccount'])('本人確認をキャンセルすると、%s の通信は 0 回', async key => {
		cancel();
		typed('new-pass', 'new-pass');
		await def(key).run!();
		expect(mocks.os.authenticateDialog).toHaveBeenCalledTimes(1);
		expect(mocks.api).not.toHaveBeenCalled();
		expect(mocks.cloudBackup).not.toHaveBeenCalled();
		expect(mocks.signout).not.toHaveBeenCalled();
	});

	test('パスワード：2 回とも同じときだけ、本人確認をして送る', async () => {
		typed('one', 'two');
		await def('password').run!();
		expect(mocks.os.alert).toHaveBeenCalledWith({ type: 'error', text: i18n.ts.retypedNotMatch });
		expect(mocks.os.authenticateDialog).not.toHaveBeenCalled();
		typed('one', null);
		await def('password').run!();
		expect(mocks.os.authenticateDialog).not.toHaveBeenCalled();
		typed('one', 'one');
		await def('password').run!();
		expect(mocks.api.mock.calls).toEqual([['i/change-password', { currentPassword: 'secret-pass', token: '123456', newPassword: 'one' }]]);
	});

	test('再生成：控えを取ってから送り、ログアウトする。控えの失敗では止めない', async () => {
		const order: string[] = [];
		await store.set('enablePreferencesAutoCloudBackup', true);
		mocks.os.waiting.mockImplementation(() => { order.push('waiting'); return vi.fn(); });
		mocks.cloudBackup.mockImplementation(async () => { order.push('backup'); throw new Error('offline'); });
		mocks.api.mockImplementation(async endpoint => { order.push(endpoint); });
		mocks.signout.mockImplementation(async () => { order.push('signout'); });
		await def('regenToken').run!();
		expect(order).toEqual(['waiting', 'backup', 'i/regenerate-token', 'signout']);
		expect(mocks.api).toHaveBeenCalledWith('i/regenerate-token', { password: 'secret-pass', token: '123456' });
		expect(mocks.signout).toHaveBeenCalledWith(false);
	});

	test('再生成の失敗：待つ表示を消し、ログアウトしない。知らせに秘密は出ない', async () => {
		const hide = vi.fn();
		mocks.os.waiting.mockReturnValue(hide);
		mocks.api.mockRejectedValue({ message: 'Wrong', code: 'X', id: 'some-id' });
		await def('regenToken').run!();
		expect(hide).toHaveBeenCalledTimes(1);
		expect(mocks.signout).not.toHaveBeenCalled();
		expect(mocks.os.alert).toHaveBeenCalledTimes(1);
		expect(JSON.stringify(mocks.os.alert.mock.calls)).not.toMatch(/secret-pass|123456/);
	});

	test('再生成の失敗：英語のままにせず、パスワードの誤りもありうることを示す', async () => {
		// パスワードの誤りも、サーバー内部のエラーとして届く
		mocks.api.mockRejectedValue({ message: 'Internal error occurred.', code: 'INTERNAL_ERROR', id: 'x' });
		await def('regenToken').run!();
		expect(mocks.os.alert.mock.lastCall![0]).toEqual({
			type: 'error', title: i18n.ts.internalServerError,
			text: `${i18n.ts.internalServerErrorDescription}\nパスワードが間違っている可能性もあります。`,
		});
		mocks.api.mockRejectedValue({ message: 'Rate limit exceeded.', code: 'RATE_LIMIT_EXCEEDED', id: 'x' });
		await def('regenToken').run!();
		expect(mocks.os.alert.mock.lastCall![0]).toEqual({ type: 'error', title: i18n.ts.cannotPerformTemporary, text: i18n.ts.cannotPerformTemporaryDescription });
	});

	test('閉鎖：確認・本人確認・送信・知らせ・ログアウトの順', async () => {
		const order: string[] = [];
		mocks.os.confirm.mockImplementation(async () => { order.push('confirm'); return { canceled: false }; });
		mocks.os.authenticateDialog.mockImplementation(async () => { order.push('auth'); return { canceled: false, result: { password: 'secret-pass', token: null } }; });
		mocks.api.mockImplementation(async endpoint => { order.push(endpoint); });
		mocks.os.alert.mockImplementation(async () => { order.push('alert'); });
		mocks.signout.mockImplementation(async () => { order.push('signout'); });
		await def('closeAccount').run!();
		expect(order).toEqual(['confirm', 'auth', 'i/delete-account', 'alert', 'signout']);
		expect(mocks.os.confirm.mock.lastCall![0]).toMatchObject({ type: 'warning', hatakyuAsset: 'bowDeep' });
		expect(mocks.os.confirm.mock.lastCall![0].text).toContain(i18n.ts.deleteAccountConfirm);
		mocks.api.mockReset();
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await def('closeAccount').run!();
		expect(mocks.api).not.toHaveBeenCalled();
	});

	test('閉鎖に失敗したら、ログアウトしない。進行中は押せない', async () => {
		mocks.api.mockRejectedValue({ message: 'Wrong', code: 'X', id: 'some-id' });
		await def('closeAccount').run!();
		expect(mocks.signout).not.toHaveBeenCalled();
		expect(def('closeAccount').enabled!()).toBe(true);
		$i.isDeleted = true;
		expect(def('closeAccount').enabled!()).toBe(false);
	});

	test.each(['password', 'regenToken', 'closeAccount', 'logout', 'logoutAll'])('%s は、続けて押しても 1 回だけ', async key => {
		typed('one', 'one', 'one', 'one');
		await Promise.all([def(key).run!(), def(key).run!(), def(key).run!()]);
		const calls = key === 'logoutAll' ? mocks.signoutAll : key === 'logout' ? mocks.signout : mocks.api;
		expect(calls).toHaveBeenCalledTimes(1);
	});

	test.each([['logout', 'signout', 'logoutConfirm'], ['logoutAll', 'signoutAll', 'logoutAllConfirm']] as const)('%s は、確認してから', async (key, call, title) => {
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await def(key).run!();
		expect(mocks.os.confirm).toHaveBeenCalledWith({ type: 'warning', title: i18n.ts[title], text: i18n.ts.logoutWillClearClientData });
		expect(mocks[call]).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		await def(key).run!();
		expect(mocks[call]).toHaveBeenCalledTimes(1);
	});

	test.each([['logout', 'signout'], ['logoutAll', 'signoutAll'], ['regenToken', 'signout']] as const)('反映していない変更は、%s の確認と本人確認のあと、実行の直前に片付ける', async (key, call) => {
		await changer.change(def('name'), '新しい名前');
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await def(key).run!();
		expect(mocks.os.actions).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		if (key === 'regenToken') {
			mocks.os.authenticateDialog.mockResolvedValueOnce({ canceled: true, result: undefined });
			await def(key).run!();
			expect(mocks.os.actions).not.toHaveBeenCalled();
		}

		mocks.os.actions.mockResolvedValue({ canceled: false, result: 'cancel' });
		await def(key).run!();
		expect(mocks.os.actions).toHaveBeenCalledTimes(1);
		expect(mocks[call]).not.toHaveBeenCalled();
		expect(mocks.api).not.toHaveBeenCalled();
		expect(staged.size.value).toBe(1);
		mocks.os.actions.mockResolvedValue({ canceled: false, result: 'apply' });
		await def(key).run!();
		expect(server.sent).toEqual([{ name: '新しい名前' }]);
		expect(mocks[call]).toHaveBeenCalledTimes(1);
	});
});

describe('移る先と、出す条件', () => {
	test('二次元コードは、渡されたルーターで開く', async () => {
		const router = { pushByPath: vi.fn() };
		await def('qr').run!({ router: router as never });
		expect(router.pushByPath).toHaveBeenCalledWith('/qr');
		expect(mocks.push).not.toHaveBeenCalled();
		await def('qr').run!();
		expect(mocks.push).toHaveBeenCalledWith('/qr');
	});

	test('ノートチャームは、ロールで許された人だけに出す', () => {
		expect(isSettingShown(def('noteCharm'))).toBe(true);
		$i.policies = { canUseNoteCharm: false };
		expect(isSettingShown(def('noteCharm'))).toBe(false);
	});

	const shown = () => isSettingShown(def('concrntSignin'));
	const opened = async () => { await pageOf('account/security')!.onShown!(); };
	const asked = () => mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/concrnt/signin/show').length;

	test('管理者の切り替えがオフで未連携なら concrntSignin は出ない。連携済みなら出る', async () => {
		mocks.api.mockResolvedValue({ linked: false });
		expect(shown()).toBe(false);
		expect(asked()).toBe(0);
		await opened();
		expect(asked()).toBe(1);
		expect(shown()).toBe(false);
		mocks.api.mockResolvedValue({ linked: true });
		const waiting = opened();
		expect(shown()).toBe(false);
		await waiting;
		expect(shown()).toBe(true);
	});

	test('管理者の切り替えがオンなら、聞かずに出す', async () => {
		instance.enableConcrntSignin = true;
		await opened();
		expect(shown()).toBe(true);
		expect(asked()).toBe(0);
	});

	test('聞けなかったら出さず、次に開いたときに聞き直す', async () => {
		mocks.api.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ linked: true });
		await opened();
		expect(shown()).toBe(false);
		await opened();
		expect(shown()).toBe(true);
	});
});

test('アカウントの値が変わると、行の値も変わる', () => {
	const links = Object.keys(KEYS).flatMap(path => pageOf(path)!.groups).flatMap(group => group.rows).flatMap(row => row.as === 'links' ? [...row.items] : []);
	const value = (key: string) => links.find(item => item.key === key)!.value?.();
	expect([value('email'), value('twoFactor'), value('passkey'), value('profileFields')]).toEqual(['未設定', '未設定', '0件', '0件']);
	Object.assign($i, { email: 'hata@example.test', twoFactorEnabled: true, securityKeysList: [{}, {}], fields: [{ name: 'a', value: 'b' }] });
	expect([value('email'), value('twoFactor'), value('passkey'), value('profileFields')]).toEqual(['未確認', '有効', '2件', '1件']);
	$i.emailVerified = true;
	// メールアドレスそのものは、一覧に出さない
	expect(value('email')).toBe('確認済み');
	staged.stage(def('profileFields'), []);
	expect(value('profileFields')).toBe('0件');
});
