/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 掃除の前後に古い接続先の値が残っていても、つながないことを固める

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	s: { 'external.host': '', 'external.token': null, 'external.disableNotificationToast': false } as Record<string, unknown>,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: mocks.s, r: {} } }));

import { restartExternalNotificationStream, startExternalNotificationStream, stopExternalNotificationStream } from './external-notification-stream.js';

const opened: string[] = [];
class FakeWebSocket {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	readyState = 0;
	constructor(url: string) { opened.push(url); }
	addEventListener() { /* 受け取らない */ }
	send() { /* 送らない */ }
	close() { /* 閉じるだけ */ }
}

const link = (host: string, token: string) => { mocks.s['external.host'] = host; mocks.s['external.token'] = token; };

beforeEach(() => {
	opened.length = 0;
	vi.stubGlobal('WebSocket', FakeWebSocket);
});
afterEach(() => {
	stopExternalNotificationStream();
	vi.unstubAllGlobals();
});

describe('撤去した接続先の外部通知ストリーム', () => {
	test.each(['o.hata.blog', 'mk.shrimpia.network', 'xiapopisland.top', 'mk-juice.dev', 'O.HATA.BLOG'])('掃除の前に始まっても %s へつながない', host => {
		link(host, 'old-token');
		startExternalNotificationStream();
		expect(opened).toEqual([]);
	});

	test('始めたあとに、遅れて届いた同期が古い接続先を戻してもつながない', () => {
		link('', '');
		startExternalNotificationStream();
		link('o.hata.blog', 'old-token');
		window.document.dispatchEvent(new Event('visibilitychange'));
		restartExternalNotificationStream();
		expect(opened).toEqual([]);
	});

	test('今も使える接続先へは、今までどおりつなぐ', () => {
		link('mi.les-requin.net', 'allowed-token');
		startExternalNotificationStream();
		expect(opened).toEqual(['wss://mi.les-requin.net/streaming?i=allowed-token']);
	});
});
