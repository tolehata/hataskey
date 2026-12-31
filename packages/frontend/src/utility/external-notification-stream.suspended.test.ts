/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 連携先のアカウントが凍結されている間は、外部通知の再接続を続けないことを固める

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	s: { 'external.host': 'mi.les-requin.net', 'external.token': '', 'external.disableNotificationToast': false } as Record<string, unknown>,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: mocks.s, r: {} } }));

import { checkExternalAccount, clearExternalAccountSuspension } from './external-account-suspension.js';
import { restartExternalNotificationStream, startExternalNotificationStream, stopExternalNotificationStream } from './external-notification-stream.js';

const sockets: FakeWebSocket[] = [];
class FakeWebSocket extends EventTarget {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	readyState = 0;
	constructor(readonly url: string) { super(); sockets.push(this); }
	send() { /* 送らない */ }
	close() { this.refuse(); }
	refuse() { this.readyState = 3; this.dispatchEvent(new Event('close')); }
}

const request = vi.fn();
let run = 0;

beforeEach(() => {
	vi.useFakeTimers();
	sockets.length = 0;
	request.mockReset();
	vi.stubGlobal('WebSocket', FakeWebSocket);
	vi.stubGlobal('fetch', request);
	clearExternalAccountSuspension();
	mocks.s['external.token'] = `token-${++run}`;
});
afterEach(() => {
	stopExternalNotificationStream();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

/** つながらない相手として、開いた接続をすべて断る */
async function refuseFor(ms: number) {
	for (let passed = 0; passed < ms; passed += 1000) {
		for (const socket of sockets) if (socket.readyState === 0) socket.refuse();
		await vi.advanceTimersByTimeAsync(1000);
	}
}

const suspended = () => new Response(JSON.stringify({ error: { code: 'YOUR_ACCOUNT_SUSPENDED' } }), { status: 403 });

describe('凍結された連携先の外部通知ストリーム', () => {
	test('凍結と分かったら再接続をやめ、画面へ戻ってもつながない', async () => {
		request.mockImplementation(async () => suspended());
		startExternalNotificationStream();
		await refuseFor(10 * 60_000);
		expect(sockets).toHaveLength(1);
		expect(request).toHaveBeenCalledOnce();
		window.document.dispatchEvent(new Event('visibilitychange'));
		expect(sockets).toHaveLength(1);
	});

	test('凍結が解除されたと分かったら、つなぎ直す', async () => {
		request.mockImplementation(async () => suspended());
		startExternalNotificationStream();
		await refuseFor(10_000);
		request.mockImplementation(async () => new Response('[]', { status: 200 }));
		await checkExternalAccount({ host: 'mi.les-requin.net', token: mocks.s['external.token'] as string });
		await vi.advanceTimersByTimeAsync(0);
		expect(sockets).toHaveLength(2);
	});

	test('連携する前に始まっていても、あとから分かった凍結で切る', async () => {
		const token = mocks.s['external.token'] as string;
		mocks.s['external.token'] = null;
		startExternalNotificationStream();
		mocks.s['external.token'] = token;
		restartExternalNotificationStream();
		expect(sockets).toHaveLength(1);
		request.mockImplementation(async () => suspended());
		await checkExternalAccount({ host: 'mi.les-requin.net', token });
		expect(sockets[0].readyState).toBe(3);
	});

	test('凍結でない切断では、今までどおり 5 秒ごとにつなぎ直す', async () => {
		request.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
		startExternalNotificationStream();
		await refuseFor(30_000);
		expect(sockets.length).toBeGreaterThanOrEqual(5);
	});
});
