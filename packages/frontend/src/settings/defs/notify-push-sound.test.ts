/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { copy, createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目と保存先は本物を使い、外に出る物（ブラウザの購読・サーバー）だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(() => () => {}), alert: vi.fn(), select: vi.fn(), confirm: vi.fn(), apiWithDialog: vi.fn(async () => undefined), toast: vi.fn() },
	sw: vi.fn(),
	accounts: vi.fn(),
	instance: { swPublickey: 'AAAA', enableEmail: true } as Record<string, unknown>,
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: mocks.instance }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', token: 'tok', policies: {} } as Record<string, any>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: vi.fn((data: object) => { Object.assign($i!, data); }), getAccounts: mocks.accounts };
});
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>, token?: string | null) => endpoint.startsWith('sw/')
		? mocks.sw(endpoint, params, token)
		: (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params),
}));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/notification-unread-sync.js', () => ({ refreshNotificationUnreadState: vi.fn() }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: vi.fn() } }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: vi.fn() } }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { pageOf, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { forgetPushSubscription, pushSubscription } = await import('../notify-stores.js');
const { PushSubscribeError } = await import('@/utility/push-subscription.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, unknown>;

const fixture = createPreferFixture();
const server = createAccountServer();
holder.server = server;
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

const subscription = {
	endpoint: 'https://push.example.test/e1',
	getKey: () => new ArrayBuffer(4),
	unsubscribe: vi.fn(async () => true),
};
const registration = { userId: 'me', endpoint: subscription.endpoint, sendReadMessage: false };

/** ブラウザの代役 */
function browser({ subscribed = false, subscribe }: { subscribed?: boolean; subscribe?: () => Promise<unknown> } = {}): void {
	const pushManager = {
		getSubscription: async () => subscribed ? subscription : null,
		subscribe: vi.fn(subscribe ?? (async () => subscription)),
	};
	Object.defineProperty(window.navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager }) }, configurable: true });
}

beforeEach(async () => {
	vi.useFakeTimers();
	for (const key of Object.keys($i)) delete $i[key];
	// サーバーの既定のとおりの値を持つアカウント
	const me = { id: 'me', username: 'hata', token: 'tok', policies: {}, emailNotificationTypes: ['follow', 'receiveFollowRequest', 'groupInvited'], receiveAnnouncementEmail: true };
	Object.assign($i, copy(me));
	server.reset(me);
	prefer = await fixture.boot();
	holder.prefer = prefer;
	changer = createSettingChanger();
	mocks.instance.enableEmail = true;
	mocks.accounts.mockReset();
	mocks.accounts.mockResolvedValue([{ id: 'me' }]);
	mocks.sw.mockReset();
	mocks.sw.mockImplementation(async (endpoint: string) => {
		if (endpoint === 'sw/show-registration' || endpoint === 'sw/register') return { ...registration };
		if (endpoint === 'sw/update-registration') return { ...registration, sendReadMessage: true };
		return undefined;
	});
	subscription.unsubscribe.mockClear();
	(window as unknown as { PushManager: unknown }).PushManager = class {};
	forgetPushSubscription();
});
afterEach(async () => {
	await vi.advanceTimersByTimeAsync(5000);
	vi.useRealTimers();
	Reflect.deleteProperty(window.navigator, 'serviceWorker');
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
const loadPush = () => Promise.all([(def('push').store as any).load(), (def('pushClear').store as any).load()]);

describe('プッシュ通知', () => {
	test('読み込むまでは押せず、読み込んだあとは購読の状態を見せる', async () => {
		browser({ subscribed: true });
		expect((def('push').store as any).loaded.value).toBe(false);
		expect(valueOf('push')).toBe(false);
		await loadPush();
		expect(valueOf('push')).toBe(true);
		expect(def('push').enabled!()).toBe(true);
	});

	test('オンにすると購読して登録し、オフにすると外す', async () => {
		browser();
		await loadPush();
		await change('push', true);
		expect(mocks.sw).toHaveBeenCalledWith('sw/register', expect.anything(), undefined);
		expect(valueOf('push')).toBe(true);
		await change('push', false);
		expect(mocks.sw).toHaveBeenCalledWith('sw/unregister', expect.anything(), null);
		expect(valueOf('push')).toBe(false);
	});

	test('ブラウザの許可を断られたら、スイッチはオフに戻り、保存できなかった知らせが出る', async () => {
		browser({ subscribe: async () => { throw Object.assign(new Error('denied'), { name: 'NotAllowedError' }); } });
		await loadPush();
		await change('push', true);
		expect(valueOf('push')).toBe(false);
		expect(changer.notice.value?.kind).toBe('failed');
		expect(mocks.sw).not.toHaveBeenCalledWith('sw/register', expect.anything(), expect.anything());
		await expect(def('push').store!.set(true)).rejects.toBeInstanceOf(PushSubscribeError);
	});

	test('アカウントが 2 つなら、オフにしても sw/unregister だけで、ブラウザの購読は残る', async () => {
		browser({ subscribed: true });
		mocks.accounts.mockResolvedValue([{ id: 'me' }, { id: 'other' }]);
		await loadPush();
		await change('push', false);
		expect(mocks.sw).toHaveBeenCalledWith('sw/unregister', expect.anything(), 'tok');
		expect(subscription.unsubscribe).not.toHaveBeenCalled();
		expect(valueOf('push')).toBe(false);
	});

	test('対応していないブラウザでは押せず、理由を出す', async () => {
		Object.defineProperty(window.navigator, 'serviceWorker', { value: undefined, configurable: true });
		await loadPush();
		expect(def('push').enabled!()).toBe(false);
		expect(def('push').reason!()).toBe('ブラウザかサーバーがプッシュ通知に非対応');
	});

	test('ページを開いたときに読み、読めなかったら知らせる。次に開いたときは、もう一度読む', async () => {
		browser({ subscribed: true });
		mocks.sw.mockRejectedValueOnce(new Error('offline'));
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		await pageOf('notify/push')!.onShown!();
		expect(mocks.os.toast).toHaveBeenCalledWith('プッシュ通知の状態を読み込めませんでした');
		expect(errors).toHaveBeenCalled();
		mocks.os.toast.mockClear();
		await pageOf('notify/push')!.onShown!();
		expect(mocks.os.toast).not.toHaveBeenCalled();
		expect(valueOf('push')).toBe(true);
		errors.mockRestore();
	});

	test('初期値に戻す意味はない。通知を消す設定は、購読しているときだけ変えられ、既定はオフ', async () => {
		browser({ subscribed: true });
		expect(def('push').resettable).toBe(false);
		expect(def('pushClear').enabled!()).toBe(false);
		await loadPush();
		expect(def('pushClear').enabled!()).toBe(true);
		expect(def('pushClear').store!.initial()).toBe(false);
		await change('pushClear', true);
		expect(mocks.sw).toHaveBeenCalledWith('sw/update-registration', { endpoint: subscription.endpoint, sendReadMessage: true }, undefined);
		expect(valueOf('pushClear')).toBe(true);
		await def('pushClear').store!.reset();
		expect(mocks.sw).toHaveBeenLastCalledWith('sw/update-registration', { endpoint: subscription.endpoint, sendReadMessage: false }, undefined);
	});

	test('購読を外すと、通知を消す設定は押せなくなる', async () => {
		browser({ subscribed: true });
		await loadPush();
		expect(def('pushClear').enabled!()).toBe(true);
		await change('push', false);
		expect(def('pushClear').enabled!()).toBe(false);
		expect(pushSubscription().registered.value).toBeNull();
	});

	test('テスト通知は、続けて押しても 1 回だけ送る', async () => {
		let release!: () => void;
		mocks.os.apiWithDialog.mockImplementationOnce(() => new Promise<undefined>(resolve => { release = () => resolve(undefined); }));
		const first = def('pushTest').run!();
		void def('pushTest').run!();
		expect(mocks.os.apiWithDialog).toHaveBeenCalledTimes(1);
		expect(mocks.os.apiWithDialog).toHaveBeenCalledWith('notifications/test-notification', {});
		release();
		await first;
	});
});

describe('メール通知', () => {
	const MAILS = ['mailMention', 'mailReply', 'mailQuote', 'mailFollow', 'mailFollowReq', 'mailGroup'];

	/** 保存の値を入れ替えたアカウントに替える */
	function become(me: Record<string, unknown>): void {
		for (const key of Object.keys($i)) delete $i[key];
		Object.assign($i, copy(me));
		server.reset(me);
	}

	test('サーバーの既定はすべて受け取らない。お知らせの札は無い', () => {
		expect(MAILS.map(valueOf)).toEqual([false, false, false, false, false, false]);
		expect(settingDefs.get('mailNews')).toBeUndefined();
		expect(def('mailMention').store!.initial()).toBe(false);
	});

	test('続けて 2 つ変えても、1 回で送り、両方が入る。送る配列には、ほかの種類が残る', async () => {
		become({ id: 'me', username: 'hata', token: 'tok', policies: { emailNotifyMention: true, emailNotifyFollow: true }, emailNotificationTypes: ['follow', 'receiveFollowRequest', 'groupInvited'] });
		const a = changer.change(def('mailMention'), true);
		const b = changer.change(def('mailFollow'), false);
		await vi.advanceTimersByTimeAsync(900);
		await Promise.all([a, b]);
		expect(server.sent).toHaveLength(1);
		expect(server.sent[0]).toEqual({ emailNotificationTypes: ['receiveFollowRequest', 'groupInvited', 'mention'] });
		expect(valueOf('mailMention')).toBe(true);
		expect(valueOf('mailFollow')).toBe(false);
	});

	test('初期値に戻すと、空の配列を送る', async () => {
		become({ id: 'me', username: 'hata', token: 'tok', policies: { emailNotifyFollow: true }, emailNotificationTypes: ['follow'] });
		const resetting = changer.reset(def('mailFollow'));
		await vi.advanceTimersByTimeAsync(900);
		await resetting;
		expect(server.sent.at(-1)).toEqual({ emailNotificationTypes: [] });
	});

	test('ロールで使える種類は押せて、使えない種類は押せず、理由は lockedByRole', () => {
		become({ id: 'me', username: 'hata', token: 'tok', policies: { emailNotifyMention: true }, emailNotificationTypes: [] });
		expect(def('mailMention').enabled!()).toBe(true);
		expect(def('mailMention').reason!()).toBeNull();
		for (const key of MAILS.filter(k => k !== 'mailMention')) {
			expect(def(key).enabled!(), key).toBe(false);
			expect(def(key).reason!(), key).toBe('この種類のメールは、ロールで使えません');
		}
	});

	test('押せない札の見える値はオフで、保存の値は変えない', async () => {
		become({ id: 'me', username: 'hata', token: 'tok', policies: { emailNotifyMention: true }, emailNotificationTypes: ['mention', 'reply'] });
		expect(valueOf('mailMention')).toBe(true);
		expect(valueOf('mailReply')).toBe(false);
		// 別の種類を変えて送っても、使えない種類の保存の値は残る
		await change('mailMention', false);
		expect(server.sent.at(-1)).toEqual({ emailNotificationTypes: ['reply'] });
	});

	test('メールアドレスの案内は、未登録と未確認で分かれ、確認済みと、メールが使えないサーバーでは出さない', () => {
		const hint = (): string => {
			for (const group of pageOf('notify/push')!.groups) {
				for (const row of group.rows) {
					for (const item of (row as { items?: { key: string; value?: unknown }[] }).items ?? []) {
						if (item.key === 'email') return typeof item.value === 'function' ? item.value() as string : '';
					}
				}
			}
			throw new Error('no email row');
		};
		const base = { id: 'me', username: 'hata', token: 'tok', policies: {}, emailNotificationTypes: [] };
		become({ ...base, email: null, emailVerified: false });
		expect(hint()).toBe('メールアドレスを登録すると届きます');
		become({ ...base, email: 'hata@example.test', emailVerified: false });
		expect(hint()).toBe('メールアドレスを確認すると届きます');
		become({ ...base, email: 'hata@example.test', emailVerified: true });
		expect(hint()).toBe('');
		mocks.instance.enableEmail = false;
		become({ ...base, email: null, emailVerified: false });
		expect(hint()).toBe('');
		become({ ...base, email: 'hata@example.test', emailVerified: false });
		expect(hint()).toBe('');
	});

	test('メールが使えないサーバーでは、6 つとも押せず、サーバーの理由を出す', () => {
		become({ id: 'me', username: 'hata', token: 'tok', policies: { emailNotifyMention: true, emailNotifyReply: true, emailNotifyQuote: true, emailNotifyFollow: true, emailNotifyFollowRequest: true, emailNotifyGroupInvited: true }, emailNotificationTypes: [] });
		for (const key of MAILS) {
			expect(def(key).enabled!(), key).toBe(true);
			expect(def(key).reason!(), key).toBeNull();
		}
		mocks.instance.enableEmail = false;
		for (const key of MAILS) {
			expect(def(key).enabled!(), key).toBe(false);
			expect(def(key).reason!(), key).toBe('このサーバーではメール配信はサポートされていません');
		}
	});
});

describe('サウンド', () => {
	const initial = { type: 'hataskey-sound/note', volume: 1 };

	test('サウンドを再生は「出力しない」の反対で、音量と表示中だけの設定は、サウンドがオフの間は押せない', async () => {
		expect(valueOf('soundOn')).toBe(true);
		expect(def('soundVol').enabled!()).toBe(true);
		await change('soundOn', false);
		expect(prefer.s['sound.notUseSound']).toBe(true);
		expect(def('soundVol').enabled!()).toBe(false);
		expect(def('soundActive').enabled!()).toBe(false);
		expect(def('soundActive').reason!()).toBe('サウンドがオフです');
	});

	test('音の種類を変えても音量は変わらず、音量を変えても種類は変わらない', async () => {
		await change('svol_note', 0.4);
		expect(prefer.s['sound.on.note']).toEqual({ type: 'hataskey-sound/note', volume: 0.4 });
		await change('snd_note', { type: 'syuilo/pope1', volume: 1 });
		expect(prefer.s['sound.on.note']).toEqual({ type: 'syuilo/pope1', volume: 0.4 });
		await change('svol_note', 0.8);
		expect(prefer.s['sound.on.note']).toEqual({ type: 'syuilo/pope1', volume: 0.8 });
		expect(valueOf('svol_note')).toBe(0.8);
		expect(valueOf('snd_note')).toEqual({ type: 'syuilo/pope1', volume: 0.8 });
	});

	test('ドライブの音声に替えても、音量は残る。ほかの音には触らない', async () => {
		await change('svol_noteMy', 0.3);
		await change('snd_noteMy', { type: '_driveFile_', fileId: 'f1', fileUrl: 'https://example.test/a.mp3', volume: 1 });
		expect(prefer.s['sound.on.noteMy']).toEqual({ type: '_driveFile_', fileId: 'f1', fileUrl: 'https://example.test/a.mp3', volume: 0.3 });
		expect(prefer.s['sound.on.note']).toEqual(initial);
	});

	test('7 組の鍵は、種類の項目だけが保存の鍵を持つ', () => {
		const owners = ['notification', 'reaction', 'chat', 'note', 'noteMy', 'scheduled', 'edited'];
		for (const name of owners) {
			expect(def(`snd_${name}`).store!.prefKeys).toHaveLength(1);
			expect(def(`svol_${name}`).store!.prefKeys).toEqual([]);
		}
		expect(owners.map(name => def(`snd_${name}`).store!.prefKeys[0]).sort()).toEqual([
			'sound.on.chatMessage', 'sound.on.note', 'sound.on.noteEdited', 'sound.on.noteMy', 'sound.on.noteSchedulePost', 'sound.on.notification', 'sound.on.reaction',
		]);
	});

	test('既定値に戻すと 7 つの種類と音量が戻り、知らせは 1 つで、「元に戻す」で前の値に戻る', async () => {
		await change('snd_note', { type: 'syuilo/pope1', volume: 1 });
		await change('svol_note', 0.4);
		await change('svol_reaction', 0.2);
		await change('snd_edited', { type: null, volume: 1 });
		const before = ['note', 'noteMy', 'noteSchedulePost', 'noteEdited', 'notification', 'reaction', 'chatMessage'].map(name => copy(prefer.s[`sound.on.${name}` as 'sound.on.note']));
		await def('soundReset').run!({ changer });
		await vi.advanceTimersByTimeAsync(900);
		for (const name of ['note', 'noteMy', 'noteSchedulePost', 'noteEdited', 'notification', 'reaction', 'chatMessage']) {
			expect(prefer.s[`sound.on.${name}` as 'sound.on.note'], name).toEqual({ type: `hataskey-sound/${name}`, volume: 1 });
		}
		expect(changer.notice.value).toMatchObject({ kind: 'saved', message: '音の種類と音量を既定値に戻しました' });
		await changer.notice.value!.undo!();
		await vi.advanceTimersByTimeAsync(900);
		expect(['note', 'noteMy', 'noteSchedulePost', 'noteEdited', 'notification', 'reaction', 'chatMessage'].map(name => prefer.s[`sound.on.${name}` as 'sound.on.note'])).toEqual(before);
		// 音量は戻るが、マスター音量とミュートには触らない
		expect(prefer.s['sound.masterVolume']).toBe(0.5);
	});

	test('すでに既定なら、何も変えず知らせも出さない', async () => {
		await def('soundReset').run!({ changer });
		expect(changer.notice.value).toBeNull();
	});
});
