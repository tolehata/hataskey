/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import MkExternalTimeline from './MkExternalTimeline.vue';

const { preload, notifications } = vi.hoisted(() => ({ preload: vi.fn(), notifications: vi.fn() }));
vi.mock('@/components/MkPullToRefresh.vue', () => ({ default: {} }));
vi.mock('@/components/MkExternalNote.vue', () => ({ default: {} }));
vi.mock('@/preferences.js', () => ({ prefer: { r: {}, s: { 'hataConsent.externalTl': true } } }));
vi.mock('@/i18n.js', () => {
	const strings = { _hata: { _externalTimeline: { _timeline: {} } } };
	return { i18n: { ts: strings, tsx: strings } };
});
vi.mock('@/utility/external-api.js', () => ({ preloadExternalEmojiMap: preload, callExternalApi: notifications }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/utility/misskey-api.js', () => ({}));
vi.mock('@/utility/sound.js', () => ({}));
vi.mock('@/os.js', () => ({}));

const sockets: Socket[] = [];
class Socket {
	static OPEN = 1;
	readyState = Socket.OPEN;
	send = vi.fn();
	onopen: (() => void) | null = null;
	onclose: (() => void) | null = null;
	close = vi.fn(() => this.onclose?.());

	constructor(readonly url: string) {
		sockets.push(this);
	}
}

const request = vi.fn();
let app: ReturnType<typeof createApp> | undefined;

function mount(src: 'ohtl' | 'oltl') {
	app = createApp(MkExternalTimeline, { src, host: 'linked.example.test', token: 'fixture', simpleUi: true, hataskeyUi: true });
	for (const name of ['MkLoading', 'MkError', 'MkResult']) app.component(name, () => null);
	app.directive('appear', {});
	app.mount(window.document.createElement('div'));
}

function leave() {
	app?.unmount();
	app = undefined;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('WebSocket', Socket);
	vi.stubGlobal('fetch', request);
	request.mockResolvedValue({ ok: true, json: async () => [] });
	notifications.mockResolvedValue([]);
});
afterEach(() => {
	leave();
	sockets.length = 0;
	vi.resetAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('外部タイムラインの接続と切り替え', () => {
	it.each([
		['ohtl', 'notes/timeline', 'homeTimeline'],
		['oltl', 'notes/local-timeline', 'localTimeline'],
	] as const)('%s の取得先と購読先が一致し、離れた後に通信が再開しない', async (src, endpoint, channel) => {
		mount(src);
		await vi.advanceTimersByTimeAsync(0);
		expect(request).toHaveBeenCalledExactlyOnceWith('https://linked.example.test/api/' + endpoint, expect.objectContaining({ method: 'POST' }));
		const options = request.mock.calls[0][1];
		expect(JSON.parse(options.body).i).toBe('fixture');
		expect(sockets[0].url).toBe('wss://linked.example.test/streaming?i=fixture');
		sockets[0].onopen!();
		expect(JSON.parse(sockets[0].send.mock.calls[0][0]).body.channel).toBe(channel);
		const count = notifications.mock.calls.length;
		leave();
		expect(options.signal.aborted).toBe(true);
		expect(sockets[0].close).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(125000);
		expect(sockets).toHaveLength(1);
		expect(request).toHaveBeenCalledOnce();
		expect(notifications).toHaveBeenCalledTimes(count);
	});

	it('絵文字の準備中に離れたら、その後に取得も購読も開始しない', async () => {
		const pending = Promise.withResolvers<void>();
		preload.mockReturnValueOnce(pending.promise);
		mount('ohtl');
		leave();
		pending.resolve();
		await vi.advanceTimersByTimeAsync(125000);
		expect(sockets).toHaveLength(0);
		expect(request).not.toHaveBeenCalled();
		expect(notifications).not.toHaveBeenCalled();
	});
});
