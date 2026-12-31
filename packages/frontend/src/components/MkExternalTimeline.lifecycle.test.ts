/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, ref } from 'vue';
import MkExternalTimeline from './MkExternalTimeline.vue';
import { clearExternalAccountSuspension, checkExternalAccount } from '@/utility/external-account-suspension.js';

const { preload, notifications } = vi.hoisted(() => ({ preload: vi.fn(), notifications: vi.fn() }));
vi.mock('@/components/MkPullToRefresh.vue', () => ({ default: {} }));
vi.mock('@/components/MkExternalNote.vue', async () => {
	const { h: create } = await import('vue');
	return { default: { props: ['note'], render: () => create('article') } };
});
vi.mock('@/preferences.js', () => ({ prefer: { r: {}, s: { 'hataConsent.externalTl': true } } }));
vi.mock('@/i18n.js', () => {
	const strings = { _hata: { _externalTimeline: { _timeline: {} }, _externalAccount: { suspendedTitle: 'SUSPENDED' } } };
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
	onmessage: ((event: { data: string }) => void) | null = null;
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
	clearExternalAccountSuspension();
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

type Note = { id: string; createdAt: string; renote?: Note; [key: string]: unknown };
const note = (index: number, extra: Partial<Note> = {}): Note => ({ id: `n${index}`, createdAt: new Date(Date.UTC(2026, 0, 1) + index * 1000).toISOString(), ...extra });
const notes = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => note(to - index));
const reads = () => request.mock.calls.filter(([url]) => url.endsWith('/notes/timeline')).map(([, options]) => JSON.parse(options.body));
const push = (item: Note) => sockets.at(-1)!.onmessage!({ data: JSON.stringify({ type: 'channel', body: { id: 'external-tl', type: 'note', body: item } }) });

let visibility = 'visible';

async function setVisibility(value: 'visible' | 'hidden') {
	visibility = value;
	window.document.dispatchEvent(new Event('visibilitychange'));
	await vi.advanceTimersByTimeAsync(0);
}

/** 本物と同じ KeepAlive の中に置く。head で、一覧の頭が画面の上端からどこにあるかを決める */
async function mountKept(props: Record<string, unknown> = {}) {
	const shown = ref(true);
	const head = { top: 0 };
	const host = window.document.createElement('div');
	window.document.body.append(host);
	vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top: head.top, bottom: 0, left: 0, right: 0, width: 0, height: 0 }) as DOMRect);
	const Other = { render: () => 'other' };
	app = createApp({ render: () => h(KeepAlive, null, { default: () => shown.value ? h(MkExternalTimeline, { src: 'ohtl', host: 'linked.example.test', token: 'fixture', hataskeyUi: true, ...props }) : h(Other) }) });
	for (const name of ['MkLoading', 'MkError', 'MkResult']) app.component(name, () => null);
	app.directive('appear', {});
	app.mount(host);
	await vi.advanceTimersByTimeAsync(0);
	await nextTick();
	return { shown, head, host, ids: () => [...host.querySelectorAll('[data-scroll-anchor]')].map(el => el.getAttribute('data-scroll-anchor')) };
}

describe('外部タイムラインの取りに行く回数', () => {
	beforeEach(() => {
		visibility = 'visible';
		Object.defineProperty(window.document, 'visibilityState', { configurable: true, get: () => visibility });
		request.mockImplementation(async (_url: string, options: { body: string }) => ({ ok: true, json: async () => 'sinceId' in JSON.parse(options.body) ? [] : notes(1, 20) }));
	});
	afterEach(() => { Reflect.deleteProperty(window.document, 'visibilityState'); vi.restoreAllMocks(); });

	it('つながっている間は、つながった 1 分後に抜けを補い、そのあとは 5 分ごと', async () => {
		await mountKept();
		sockets[0].onopen!();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(reads()).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(60 * 60_000);
		expect(reads()).toHaveLength(14);
	});

	it('切れている間は、今までどおり 15 秒ごとに取りに行く', async () => {
		await mountKept();
		sockets[0].onopen!();
		sockets[0].onclose!();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(reads()).toHaveLength(5);
	});

	it('画面が隠れている間は取りに行かず、戻ったらすぐ 1 回だけ取る。受信は切らない', async () => {
		await mountKept({ simpleUi: true });
		sockets[0].onopen!();
		await setVisibility('hidden');
		notifications.mockClear();
		await vi.advanceTimersByTimeAsync(60 * 60_000);
		expect(reads()).toHaveLength(1);
		expect(notifications).not.toHaveBeenCalled();
		expect(sockets[0].close).not.toHaveBeenCalled();
		await setVisibility('visible');
		await vi.advanceTimersByTimeAsync(1000);
		expect(reads()).toHaveLength(2);
		expect(notifications).toHaveBeenCalledOnce();
	});

	it('短い切り替えを繰り返しても、取る回数は増えない', async () => {
		await mountKept();
		sockets[0].onopen!();
		await vi.advanceTimersByTimeAsync(60_000);
		for (let count = 0; count < 10; count++) {
			await setVisibility('hidden');
			await vi.advanceTimersByTimeAsync(1000);
			await setVisibility('visible');
			await vi.advanceTimersByTimeAsync(1000);
		}
		expect(reads()).toHaveLength(2);
	});

	it('ほかのタブにいる間は TL を取りに行かないが、Simple UI の印のための件数は続ける', async () => {
		const { shown } = await mountKept({ simpleUi: true });
		sockets[0].onopen!();
		shown.value = false;
		await nextTick();
		notifications.mockClear();
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(reads()).toHaveLength(1);
		expect(notifications).toHaveBeenCalledTimes(10);
		shown.value = true;
		await vi.advanceTimersByTimeAsync(1000);
		expect(reads()).toHaveLength(2);
	});

	it('件数を使わない UI では、通知を取りに行かない', async () => {
		const { shown } = await mountKept();
		await vi.advanceTimersByTimeAsync(5 * 60_000);
		shown.value = false;
		await nextTick();
		shown.value = true;
		await vi.advanceTimersByTimeAsync(1000);
		expect(notifications).not.toHaveBeenCalled();
	});
});

describe('外部タイムラインの一覧の長さ', () => {
	beforeEach(() => {
		request.mockImplementation(async (_url: string, options: { body: string }) => {
			const { untilId, sinceId } = JSON.parse(options.body);
			if (sinceId) return { ok: true, json: async () => [] };
			const until = untilId ? Number(untilId.slice(1)) - 1 : 100;
			return { ok: true, json: async () => notes(Math.max(1, until - 19), until) };
		});
	});
	afterEach(() => { vi.restoreAllMocks(); });
	const sent = (type: string) => sockets[0].send.mock.calls.map(([data]) => JSON.parse(data)).filter(data => data.type === type).map(data => data.body.id);

	it('先頭を見ている間は 50 件までにし、切ったノートの購読を外し、続きから読み直せる', async () => {
		const { host, ids } = await mountKept();
		sockets[0].onopen!();
		for (let index = 101; index <= 200; index++) push(note(index));
		await nextTick();
		expect(ids()).toEqual(notes(151, 200).map(item => item.id));
		expect(new Set(sent('unsubNote')).size).toBe(70);
		const more = [...host.querySelectorAll('button')].at(-1)!;
		more.click();
		await vi.advanceTimersByTimeAsync(0);
		expect(reads().at(-1)).toMatchObject({ untilId: 'n151' });
		expect(ids()).toEqual(notes(131, 200).map(item => item.id));
	});

	it('下へ読み進めている間は切らない', async () => {
		const { head, ids } = await mountKept();
		sockets[0].onopen!();
		head.top = -500;
		for (let index = 101; index <= 150; index++) push(note(index));
		await nextTick();
		expect(ids()).toHaveLength(70);
		expect(ids().at(-1)).toBe('n81');
	});

	it('残っているリノートの元になっているノートの購読は外さない', async () => {
		await mountKept();
		sockets[0].onopen!();
		push(note(101, { text: null, cw: null, replyId: null, renoteId: 'n81', fileIds: [], renote: note(81) }));
		for (let index = 102; index <= 140; index++) push(note(index));
		await nextTick();
		const removed = sent('unsubNote');
		expect(removed).toContain('n82');
		expect(removed).not.toContain('n81');
	});
});

describe('連携先のアカウントが凍結されているとき', () => {
	const account = { host: 'linked.example.test', token: 'fixture' };
	const refused = () => new Response(JSON.stringify({ error: { code: 'YOUR_ACCOUNT_SUSPENDED' } }), { status: 403 });
	const isPublic = (url: string) => url.endsWith('/notes/local-timeline');
	let isAccountSuspended = true;
	beforeEach(() => {
		isAccountSuspended = true;
		request.mockImplementation(async (url: string, options: { body: string }) => {
			if (isAccountSuspended && !isPublic(url)) return refused();
			return { ok: true, json: async () => 'sinceId' in JSON.parse(options.body) ? [] : notes(1, 20), text: async () => '[]' };
		});
	});
	afterEach(() => { vi.restoreAllMocks(); });

	it('ホームは案内を出し、再接続と定期の取得をやめる', async () => {
		const { host } = await mountKept({ simpleUi: true });
		expect(host.textContent).toContain('SUSPENDED');
		notifications.mockClear();
		request.mockClear();
		await vi.advanceTimersByTimeAsync(60 * 60_000);
		expect(sockets).toHaveLength(1);
		expect(sockets[0].close).toHaveBeenCalledOnce();
		expect(request).not.toHaveBeenCalled();
		expect(notifications).not.toHaveBeenCalled();
	});

	it('解除が分かったら、ホームを取り直してつなぎ直す', async () => {
		const { host, ids } = await mountKept();
		isAccountSuspended = false;
		await checkExternalAccount(account);
		await vi.advanceTimersByTimeAsync(0);
		expect(host.textContent).not.toContain('SUSPENDED');
		expect(ids()).toHaveLength(20);
		expect(sockets).toHaveLength(2);
	});

	it('見ている間に凍結されても、読めているノートは残す', async () => {
		isAccountSuspended = false;
		const { host, ids } = await mountKept();
		sockets[0].onopen!();
		isAccountSuspended = true;
		sockets[0].onclose!();
		await vi.advanceTimersByTimeAsync(0);
		expect(host.textContent).toContain('SUSPENDED');
		expect(ids()).toHaveLength(20);
		await vi.advanceTimersByTimeAsync(60 * 60_000);
		expect(sockets).toHaveLength(1);
	});

	it('ローカルは読めるまま、つなぎ直さずに 1 分ごとに取りに行く', async () => {
		const { host, ids } = await mountKept({ src: 'oltl' });
		sockets[0].onclose!();
		await vi.advanceTimersByTimeAsync(0);
		expect(host.textContent).toContain('SUSPENDED');
		expect(ids()).toHaveLength(20);
		request.mockClear();
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(request).toHaveBeenCalledTimes(10);
		expect(sockets).toHaveLength(1);
	});
});
