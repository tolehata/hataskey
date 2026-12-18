/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { copy, createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { SettingRow } from '../catalog.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目と保存先は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(() => () => {}), alert: vi.fn(), select: vi.fn(), confirm: vi.fn(), apiWithDialog: vi.fn(async () => undefined) },
	suggestReload: vi.fn(),
	refresh: vi.fn(async () => undefined),
	claim: vi.fn(),
	emit: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: {} } as Record<string, any>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: vi.fn((data: object) => { Object.assign($i!, data); }) };
});
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params),
}));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/utility/notification-unread-sync.js', () => ({ refreshNotificationUnreadState: mocks.refresh }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: mocks.claim }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: mocks.emit } }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: vi.fn() } }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { excludedPrefKeys, pendingPrefKeys } = await import('../coverage.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, unknown>;

// 付表の受け取る通知（18）と通知の表示（8）の鍵
const KEYS: Record<string, string[]> = {
	'notify/receive': [
		'rcv_mention', 'rcv_reply', 'rcv_renote', 'rcv_quote', 'rcv_reaction', 'rcv_follow', 'rcv_followReq', 'rcv_chatInvite', 'rcv_group',
		'rcv_poll', 'rcv_scheduled', 'rcv_schedFail', 'rcv_achievement', 'rcv_app', 'rcv_login', 'rcv_token',
		'readAll', 'resetNotif',
	],
	'notify/display': ['grouped', 'unreadCount', 'replyParent', 'followBtn', 'toastPos', 'toastAxis', 'toastTest', 'welcomeBack', 'emojiAdd', 'hourly', 'loginBonus'],
	'notify/push': ['push', 'pushClear', 'pushTest', 'mailMention', 'mailReply', 'mailQuote', 'mailFollow', 'mailFollowReq', 'mailGroup', 'mailNews'],
	'notify/sound': [
		'soundOn', 'soundVol', 'soundActive',
		'snd_notification', 'snd_reaction', 'snd_chat', 'snd_note', 'snd_noteMy', 'snd_scheduled', 'snd_edited',
		'svol_notification', 'svol_reaction', 'svol_chat', 'svol_note', 'svol_noteMy', 'svol_scheduled', 'svol_edited',
		'soundReset',
	],
	'notify/hata': [
		'rcv_hatady', 'rcv_chAdd', 'rcv_chDel', 'rcv_autoRenote', 'rcv_flower', 'rcv_bloom', 'rcv_zukan', 'rcv_fest', 'rcv_hatafeed', 'rcv_quake',
		'htAppOff', 'htTodo', 'htShared', 'htMood', 'htMoodTime', 'htUtage', 'htTest',
		'eqNotify', 'eqMode', 'eqMin', 'eqPrivacy', 'msNotify', 'msReplaceToast', 'extToast', 'ccNotify', 'ccToast',
	],
};
const HATA_KEYS = KEYS['notify/hata'];

const fixture = createPreferFixture();
const server = createAccountServer();
holder.server = server;
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

const initial = { notificationRecieveConfig: { renote: { type: 'following' } } };

beforeEach(async () => {
	vi.useFakeTimers();
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, copy({ id: 'me', username: 'hata', policies: {}, ...initial }));
	server.reset({ id: 'me', ...initial });
	prefer = await fixture.boot();
	holder.prefer = prefer;
	changer = createSettingChanger();
	for (const mock of [...Object.values(mocks.os), mocks.suggestReload, mocks.refresh, mocks.claim, mocks.emit]) mock.mockClear();
	mocks.os.apiWithDialog.mockResolvedValue(undefined);
	window.localStorage.setItem('ui', 'simple');
});
afterEach(async () => {
	await vi.advanceTimersByTimeAsync(5000);
	vi.useRealTimers();
	setActiveUi(undefined);
	window.localStorage.clear();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

/** 変えて、まとめ送りの 800ms を待つ */
async function change(key: string, value: unknown): Promise<void> {
	const saving = changer.change(def(key), value);
	await vi.advanceTimersByTimeAsync(900);
	await saving;
}

const valueOf = (key: string) => changer.valueOf(def(key));

function keysInRows(rows: readonly SettingRow[]): string[] {
	return rows.flatMap(row => row.as === 'note' ? [] : 'rows' in row ? keysInRows(row.rows) : 'items' in row && Array.isArray(row.items) ? row.items.map(item => item.key) : 'key' in row ? [row.key, ...'volume' in row && row.volume != null ? [row.volume] : []] : []);
}

describe('項目の並び', () => {
	const category = settingCategories.find(c => c.id === 'notify')!;

	test('通知のカテゴリーは hue 48・絵は ti-bell で、付表の鍵が、定義とページの両方にある', () => {
		expect(category).toMatchObject({ hue: 48, icon: 'ti ti-bell' });
		expect(category.pages.map(page => page.path)).toEqual(Object.keys(KEYS));
		expect(Object.values(KEYS).flat()).toHaveLength(83);
		for (const [path, keys] of Object.entries(KEYS)) {
			// vFloat・vSound・vVol は UI V の組に添え、email は案内のために添える。持ち主は別のページ
			const placed = pageOf(path)!.groups.flatMap(group => keysInRows(group.rows)).filter(key => !['vFloat', 'vSound', 'vVol', 'email'].includes(key));
			expect([...settingDefs.values()].filter(d => d.page === path).map(d => d.key).sort(), path).toEqual([...keys].sort());
			expect(placed.sort(), path).toEqual([...keys].sort());
			for (const key of keys) expect(hasRowOf(category, pageOf(path)!, key), key).toBe(true);
		}
		expect(hasRowOf(category, pageOf('notify/display')!, 'vFloat')).toBe(true);
		for (const key of ['vSound', 'vVol']) expect(hasRowOf(category, pageOf('notify/sound')!, key), key).toBe(true);
		expect(hasRowOf(category, pageOf('notify/push')!, 'email')).toBe(true);
	});

	test('Hataskey の通知は notify/hata に置く。rcv_ は 10 種類', () => {
		for (const key of HATA_KEYS) expect(def(key).page, key).toBe('notify/hata');
		expect(HATA_KEYS.filter(key => key.startsWith('rcv_'))).toHaveLength(10);
	});

	test('相手を選べる 12 種類は whom の行、それ以外の rcv_ はスイッチ（アンケート・地震・HataFeed を含む）', () => {
		const whom = ['rcv_mention', 'rcv_reply', 'rcv_renote', 'rcv_quote', 'rcv_reaction', 'rcv_follow', 'rcv_followReq', 'rcv_chatInvite', 'rcv_group', 'rcv_hatady', 'rcv_chAdd', 'rcv_chDel'];
		const all = [...settingDefs.keys()].filter(key => key.startsWith('rcv_'));
		expect(all).toHaveLength(26);
		for (const key of all) expect(def(key).kind, key).toBe(whom.includes(key) ? 'select' : 'switch');
		for (const key of ['rcv_poll', 'rcv_quake', 'rcv_hatafeed']) expect(def(key).kind, key).toBe('switch');
	});

	test('行の種類と項目の種類が合い、開く先か、すること、保存先のどれかがある', () => {
		const kinds: Partial<Record<SettingRow['as'], string[]>> = { tiles: ['switch'], links: ['action', 'nav'], pictures: ['segment'], whom: ['select'], select: ['select'], chips: ['chips'], range: ['range'], sound: ['custom', 'range'] };
		const check = (rows: readonly SettingRow[]) => {
			for (const row of rows) {
				if ('rows' in row) check(row.rows);
				else for (const key of keysInRows([row])) expect(kinds[row.as], key).toContain(def(key).kind);
			}
		};
		for (const page of category.pages) check(page.groups.flatMap(group => group.rows));
		for (const key of Object.values(KEYS).flat()) {
			const d = def(key);
			expect(d.kind === 'action' ? d.run : d.store, key).toBeTruthy();
		}
	});

	test('移した鍵は、移す予定と除外から外れ、保存先の鍵は定義が持つ', () => {
		const keys = [...settingDefs.values()].filter(d => d.page.startsWith('notify/')).flatMap(d => d.store?.prefKeys ?? []);
		expect(keys.sort()).toEqual([
			'emojiAdditionNotice', 'external.disableNotificationToast', 'hourlyTimeNotice', 'notificationPosition', 'notificationStackAxis', 'showFollowingMessageInsteadOfButtonEnabled',
			'showLoginBonusPopup', 'showReplyInNotification', 'showUnreadNotificationsCount', 'sound.masterVolume', 'sound.notUseSound',
			'sound.on.chatMessage', 'sound.on.note', 'sound.on.noteEdited', 'sound.on.noteMy', 'sound.on.noteSchedulePost', 'sound.on.notification', 'sound.on.reaction',
			'sound.useSoundOnlyWhenActive', 'useGroupedNotifications', 'welcomeBackToast',
		]);
		for (const key of keys) {
			expect(pendingPrefKeys, key).not.toHaveProperty([key]);
			expect(excludedPrefKeys, key).not.toHaveProperty([key]);
		}
	});

	test('効く UI：位置と並びは UI S と Misskey UI、ログイン日数は Hataskey UI と Misskey UI、絵文字の追加と時報は UI S と UI C にも出る', () => {
		const shown = (key: string) => (['simple', 'hataskey3', 'code', 'virtual', 'default'] as const).filter(ui => {
			setActiveUi(ui);
			return isSettingShown(def(key));
		});
		expect(shown('toastPos')).toEqual(['hataskey3', 'default']);
		expect(shown('toastAxis')).toEqual(['hataskey3', 'default']);
		expect(shown('loginBonus')).toEqual(['simple', 'default']);
		expect(shown('emojiAdd')).toEqual(['simple', 'hataskey3', 'code']);
		expect(shown('hourly')).toEqual(['simple', 'hataskey3', 'code']);
		expect(shown('unreadCount')).toEqual(['simple', 'default']);
		expect(shown('rcv_mention')).toHaveLength(5);
	});

	test('反映の案内：まとめる・未読の件数は再読み込み、返信先はタイムラインと通知', () => {
		expect(def('grouped').after).toEqual(['reload']);
		expect(def('unreadCount').after).toEqual(['reload']);
		expect(def('replyParent').after).toEqual(['timeline', 'notification']);
	});
});

describe('受け取る相手', () => {
	test('rcv_mention をリストにすると、値は { type: "list", userListId } で、ほかの種類の値は残る', async () => {
		await change('rcv_mention', { type: 'list', userListId: 'list1' });
		expect(server.sent).toEqual([{ notificationRecieveConfig: { renote: { type: 'following' }, mention: { type: 'list', userListId: 'list1' } } }]);
		expect(valueOf('rcv_mention')).toEqual({ type: 'list', userListId: 'list1' });
	});

	test('無い鍵は「すべて」', () => {
		expect(valueOf('rcv_reply')).toEqual({ type: 'all' });
		expect(valueOf('rcv_renote')).toEqual({ type: 'following' });
	});

	test('800ms の間に 2 つの種類を続けて変えると、送るのは 1 回で、両方が残る', async () => {
		const saving = [changer.change(def('rcv_mention'), { type: 'following' })];
		await vi.advanceTimersByTimeAsync(300);
		saving.push(changer.change(def('rcv_reply'), { type: 'never' }));
		await vi.advanceTimersByTimeAsync(900);
		await Promise.all(saving);
		expect(server.sent).toEqual([{ notificationRecieveConfig: { renote: { type: 'following' }, mention: { type: 'following' }, reply: { type: 'never' } } }]);
	});

	test('autoRenoteStopped など、型に無い鍵も保存される', async () => {
		await change('rcv_autoRenote', false);
		expect(server.sent).toEqual([{ notificationRecieveConfig: { renote: { type: 'following' }, autoRenoteStopped: { type: 'never' } } }]);
	});
});

describe('スイッチの通知', () => {
	test('pollEnded・earthquake・hataFeed は、オフにすると { type: "never" }、オンにすると { type: "all" }', async () => {
		for (const [key, type] of [['rcv_poll', 'pollEnded'], ['rcv_quake', 'earthquake'], ['rcv_hatafeed', 'hataFeed']] as const) {
			expect(valueOf(key), key).toBe(true);
			await change(key, false);
			expect(($i.notificationRecieveConfig as Record<string, unknown>)[type], key).toEqual({ type: 'never' });
			expect(valueOf(key), key).toBe(false);
			await change(key, true);
			expect(($i.notificationRecieveConfig as Record<string, unknown>)[type], key).toEqual({ type: 'all' });
		}
	});

	test('rcv_app を受け取らないにするときは確認が出て、キャンセルすれば変わらない。受け取るに戻すときは出ない', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await change('rcv_app', false);
		expect(mocks.os.confirm).toHaveBeenCalledOnce();
		expect(mocks.os.confirm.mock.calls[0][0]).toMatchObject({ type: 'warning', text: expect.stringContaining('Hatask') });
		expect(valueOf('rcv_app')).toBe(true);
		expect(server.sent).toEqual([]);
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		await change('rcv_app', false);
		expect(valueOf('rcv_app')).toBe(false);
		mocks.os.confirm.mockClear();
		await change('rcv_app', true);
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		expect(valueOf('rcv_app')).toBe(true);
	});
});

describe('通知の表示', () => {
	test('followBtn をオンにすると、保存先の showFollowingMessageInsteadOfButtonEnabled は false', async () => {
		expect(valueOf('followBtn')).toBe(false);
		await change('followBtn', true);
		expect(prefer.s.showFollowingMessageInsteadOfButtonEnabled).toBe(false);
		expect(valueOf('followBtn')).toBe(true);
	});

	test('位置・並び・まとめる・未読の件数・返信先・再接続のメッセージは、それぞれの鍵に書く', async () => {
		await change('toastPos', 'leftTop');
		await change('toastAxis', 'horizontal');
		await change('grouped', false);
		await change('unreadCount', false);
		await change('replyParent', true);
		await change('welcomeBack', false);
		expect([
			prefer.s.notificationPosition, prefer.s.notificationStackAxis, prefer.s.useGroupedNotifications,
			prefer.s.showUnreadNotificationsCount, prefer.s.showReplyInNotification, prefer.s.welcomeBackToast,
		]).toEqual(['leftTop', 'horizontal', false, false, true, false]);
		expect(def('toastPos').options!.map(o => o.value)).toEqual(['leftTop', 'rightTop', 'leftBottom', 'rightBottom']);
	});

	test('絵文字の追加・時報・ログイン日数は、それぞれの鍵に書く', async () => {
		await change('emojiAdd', false);
		await change('hourly', false);
		await change('loginBonus', false);
		expect([prefer.s.emojiAdditionNotice, prefer.s.hourlyTimeNotice, prefer.s.showLoginBonusPopup]).toEqual([false, false, false]);
	});
});

describe('操作', () => {
	test('resetNotif をキャンセルすると、notifications/flush は呼ばれない。進めれば 1 回呼ぶ', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await def('resetNotif').run!();
		expect(mocks.os.apiWithDialog).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		await def('resetNotif').run!();
		expect(mocks.os.apiWithDialog).toHaveBeenCalledExactlyOnceWith('notifications/flush', {});
	});

	test('readAll は、既読にして、未読の件数を取り直す', async () => {
		await def('readAll').run!();
		expect(mocks.os.apiWithDialog).toHaveBeenCalledExactlyOnceWith('notifications/mark-all-as-read', {});
		expect(mocks.refresh).toHaveBeenCalledWith('me');
	});

	test('readAll が失敗しても、例外にならず、件数は取り直さない', async () => {
		mocks.os.apiWithDialog.mockRejectedValue(new Error('offline'));
		await expect(def('readAll').run!()).resolves.toBeUndefined();
		expect(mocks.refresh).not.toHaveBeenCalled();
	});

	test('toastTest は、サーバーを呼ばず、画面の通知を出す。300ms 以内に 10 回押すと実績', async () => {
		for (let n = 0; n < 9; n++) await def('toastTest').run!();
		expect(mocks.claim).not.toHaveBeenCalled();
		await def('toastTest').run!();
		expect(mocks.emit).toHaveBeenCalledTimes(10);
		expect(mocks.emit).toHaveBeenCalledWith('clientNotification', expect.objectContaining({ type: 'test' }));
		expect(mocks.claim).toHaveBeenCalledExactlyOnceWith('smashTestNotificationButton');
		expect(mocks.os.apiWithDialog).not.toHaveBeenCalled();
	});

	test('toastTest は、間があくと数え直す', async () => {
		for (let n = 0; n < 9; n++) await def('toastTest').run!();
		await vi.advanceTimersByTimeAsync(400);
		await def('toastTest').run!();
		expect(mocks.claim).not.toHaveBeenCalled();
	});
});
