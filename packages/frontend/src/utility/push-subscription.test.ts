/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	api: vi.fn(),
	accounts: vi.fn(),
}));

vi.mock('@/i.js', () => ({ $i: { id: 'me', token: 'my-token' } }));
vi.mock('@/instance.js', () => ({ instance: { swPublickey: 'AAAA' } }));
vi.mock('@/accounts.js', () => ({ getAccounts: mocks.accounts }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));

const { PushSubscribeError, usePushSubscription } = await import('./push-subscription.js');

const subscription = {
	endpoint: 'https://push.example.test/e1',
	getKey: () => new ArrayBuffer(4),
	unsubscribe: vi.fn(async () => true),
};
const registration = { userId: 'me', endpoint: subscription.endpoint, sendReadMessage: false };
const params = { endpoint: subscription.endpoint, auth: 'AAAAAA==', publickey: 'AAAAAA==' };

/** ブラウザの代役。subscribed なら、すでに購読している */
function browser({ subscribed = false, subscribe }: { subscribed?: boolean; subscribe?: () => Promise<unknown> } = {}) {
	const pushManager = {
		getSubscription: vi.fn(async () => subscribed ? subscription : null),
		subscribe: vi.fn(subscribe ?? (async () => subscription)),
	};
	Object.defineProperty(window.navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager }) }, configurable: true });
	return pushManager;
}

beforeEach(() => {
	mocks.api.mockReset();
	mocks.accounts.mockReset();
	subscription.unsubscribe.mockClear();
	mocks.accounts.mockResolvedValue([{ id: 'me' }]);
	mocks.api.mockImplementation(async (endpoint: string) => {
		if (endpoint === 'sw/show-registration' || endpoint === 'sw/register') return { ...registration };
		if (endpoint === 'sw/update-registration') return { ...registration, sendReadMessage: true };
		return undefined;
	});
	(window as unknown as { PushManager: unknown }).PushManager = class {};
});
afterEach(() => {
	Reflect.deleteProperty(window.navigator, 'serviceWorker');
});

describe('今の状態', () => {
	test('購読していて、サーバーにも登録があれば、registered に入る', async () => {
		browser({ subscribed: true });
		const push = usePushSubscription();
		await push.ready;
		expect(push.supported.value).toBe(true);
		expect(push.registered.value).toEqual(registration);
		expect(mocks.api).toHaveBeenCalledWith('sw/show-registration', { endpoint: subscription.endpoint });
	});

	test('購読していなければ、対応していても registered は空', async () => {
		browser();
		const push = usePushSubscription();
		await push.ready;
		expect(push.supported.value).toBe(true);
		expect(push.registered.value).toBeNull();
	});

	test('ブラウザが Service Worker を持たなければ、すぐ終わり、対応していない', async () => {
		Object.defineProperty(window.navigator, 'serviceWorker', { value: undefined, configurable: true });
		const push = usePushSubscription();
		await push.ready;
		expect(push.supported.value).toBe(false);
	});

	test('サーバーに聞けなかったら ready は reject する', async () => {
		browser({ subscribed: true });
		mocks.api.mockRejectedValue(new Error('offline'));
		await expect(usePushSubscription().ready).rejects.toThrow('offline');
	});
});

describe('購読', () => {
	test('許可を断られたら reject し、サーバーには登録しない', async () => {
		browser({ subscribe: async () => { throw Object.assign(new Error('denied'), { name: 'NotAllowedError' }); } });
		const push = usePushSubscription();
		await push.ready;
		const err = await push.subscribe().catch((e: unknown) => e);
		expect(err).toBeInstanceOf(PushSubscribeError);
		expect((err as InstanceType<typeof PushSubscribeError>).denied).toBe(true);
		expect(mocks.api).not.toHaveBeenCalledWith('sw/register', expect.anything());
		expect(push.registered.value).toBeNull();
	});

	test('許可されたら登録し、registered に入る', async () => {
		browser();
		const push = usePushSubscription();
		await push.ready;
		await push.subscribe();
		expect(mocks.api).toHaveBeenCalledWith('sw/register', params);
		expect(push.registered.value).toEqual(registration);
	});

	test('許可以外の失敗は購読を解除して reject する（登録の失敗は、そのまま）', async () => {
		browser({ subscribe: async () => { throw new Error('boom'); } });
		const push = usePushSubscription();
		await push.ready;
		await expect(push.subscribe()).rejects.toBeInstanceOf(PushSubscribeError);
		browser();
		const next = usePushSubscription();
		await next.ready;
		mocks.api.mockRejectedValueOnce(new Error('register failed'));
		await expect(next.subscribe()).rejects.toThrow('register failed');
	});
});

describe('解除', () => {
	test('アカウントが 2 つなら、このアカウントの登録だけを外し、ブラウザの購読は残す', async () => {
		browser({ subscribed: true });
		mocks.accounts.mockResolvedValue([{ id: 'me' }, { id: 'other' }]);
		const push = usePushSubscription();
		await push.ready;
		await push.unsubscribe();
		expect(mocks.api).toHaveBeenCalledWith('sw/unregister', params, 'my-token');
		expect(subscription.unsubscribe).not.toHaveBeenCalled();
		expect(push.registered.value).toBeNull();
	});

	test('アカウントが 1 つなら、ブラウザの購読ごと外し、全アカウントの登録を外す', async () => {
		browser({ subscribed: true });
		const push = usePushSubscription();
		await push.ready;
		await push.unsubscribe();
		expect(mocks.api).toHaveBeenCalledWith('sw/unregister', params, null);
		expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
		expect(push.pushSubscription.value).toBeNull();
	});

	test('サーバーが外せなかったら reject する', async () => {
		browser({ subscribed: true });
		const push = usePushSubscription();
		await push.ready;
		mocks.api.mockRejectedValueOnce(new Error('offline'));
		await expect(push.unsubscribe()).rejects.toThrow('offline');
	});
});

describe('既読の通知を消す', () => {
	test('登録があれば sw/update-registration で送り、返った登録を見せる', async () => {
		browser({ subscribed: true });
		const push = usePushSubscription();
		await push.ready;
		await push.setSendReadMessage(true);
		expect(mocks.api).toHaveBeenCalledWith('sw/update-registration', { endpoint: subscription.endpoint, sendReadMessage: true });
		expect(push.registered.value?.sendReadMessage).toBe(true);
	});

	test('登録が無ければ何も送らない', async () => {
		browser();
		const push = usePushSubscription();
		await push.ready;
		await push.setSendReadMessage(true);
		expect(mocks.api).not.toHaveBeenCalledWith('sw/update-registration', expect.anything());
	});
});
