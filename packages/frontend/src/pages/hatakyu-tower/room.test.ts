/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import Room from './room.vue';
import { findShape } from '@/utility/hata-tower/draw.js';
import type { HataTowerRoom } from '@/utility/hata-tower/room-session.js';

const api = vi.hoisted(() => vi.fn());
const os = vi.hoisted(() => ({ confirm: vi.fn(), toast: vi.fn(), popup: vi.fn((..._: any[]) => ({ dispose: () => {} })) }));
const router = vi.hoisted(() => ({ push: vi.fn(), navHook: null as null | ((path: string) => boolean), getCurrentFullPath: () => '/hatakyu-tower/room/123456', pushByPath: vi.fn() }));
const stream = vi.hoisted(() => ({ handlers: new Map<string, () => void>(), useChannel: vi.fn() }));
const board = vi.hoisted(() => ({ attrs: null as any }));

vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/i.js', () => ({ $i: { id: 'a' } }));
vi.mock('@/os.js', () => os);
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: router, useRouter: () => router }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false } } }));
vi.mock('@/stream.js', () => ({ useStream: () => ({ useChannel: stream.useChannel, on: (name: string, fn: () => void) => stream.handlers.set(name, fn), off: (name: string) => stream.handlers.delete(name) }) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/sound.js', () => ({ playUrl: async () => {}, loadAudio: async () => undefined, isMute: () => false }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/hata-tower/sprites.js', () => ({ getSprite: () => null, loadSprite: async () => null, preloadMaterials: async () => {} }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['disabled'], setup: (props: any, { slots }: any) => () => h('button', { disabled: props.disabled }, slots.default?.()) } }));
vi.mock('@/components/hatakyu-tower/HataTowerBoard.vue', () => ({ default: { inheritAttrs: false, setup: (_: unknown, { attrs, slots }: any) => () => { board.attrs = attrs; return h('div', { id: 'board' }, [slots.start?.(), slots.default?.()]); } } }));

const handlers = new Map<string, (body: any) => void>();
const connection = { on: (type: string, fn: (body: any) => void) => handlers.set(type, fn), send: vi.fn(), dispose: vi.fn() };
const user = (id: string) => ({ id, username: id, name: `名前${id}` }) as HataTowerRoom['players'][number]['user'];
const waiting: HataTowerRoom = {
	code: '123456', isPublic: true, mode: 'hatakyu', phase: 'waiting', hostId: 'a', turnUserId: null, poolId: null, remainingMs: null, winnerId: null, revision: 1, tower: null,
	players: [{ user: user('a'), ready: false, out: false }, { user: user('b'), ready: true, out: false }],
};
const playing: HataTowerRoom = {
	...waiting, phase: 'playing', turnUserId: 'a', remainingMs: 20000, revision: 2,
	tower: { pieces: [], queue: ['waving', 'bored', 'sleeping', 'chatting'], nextId: 1, height: 0, best: 0, placed: 0, fallen: 0 },
};
const host = window.document.createElement('div');
const shown = reactive({ value: true });
let app: ReturnType<typeof createApp>;
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); await nextTick(); };
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text) || b.getAttribute('aria-label') === text)!;
const calls = (endpoint: string) => api.mock.calls.filter(([name]) => name === endpoint);

async function mount(room: HataTowerRoom = waiting) {
	api.mockImplementation(async () => structuredClone(room));
	window.document.body.append(host);
	app = createApp({ render: () => shown.value ? h(Room, { code: '123456' }) : null });
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('main', slots.default?.()) }));
	for (const name of ['MkA', 'MkAvatar', 'MkLoading']) app.component(name, defineComponent({ render: () => null }));
	app.component('MkUserName', defineComponent({ props: ['user'], setup: (props: any) => () => props.user.name }));
	app.mount(host);
	await flush();
}

beforeEach(() => {
	shown.value = true;
	handlers.clear();
	router.navHook = null;
	stream.useChannel.mockReturnValue(connection);
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('部屋に入ってから、チャンネルにつなぐ', async () => {
	await mount();
	expect(api.mock.calls).toEqual([['hata/tower/join-room', { code: '123456' }]]);
	expect(stream.useChannel).toHaveBeenCalledExactlyOnceWith('hataTowerRoom', { code: '123456' });
	expect(api.mock.invocationCallOrder[0]).toBeLessThan(stream.useChannel.mock.invocationCallOrder[0]);
	expect(host.textContent).toContain('123456');
	expect(host.textContent).toContain('名前b');
});

test.each([
	['NO_SUCH_ROOM', '部屋が見つかりません'], ['ROOM_IS_FULL', 'この部屋は満員です'], ['ALREADY_PLAYING', 'ゲームがすでに始まっています'],
	['CANNOT_JOIN', 'この部屋には参加できません'], ['INTERNAL_ERROR', '部屋に接続できませんでした'],
])('%s で断られたら理由を出し、入口に戻れる', async (code, text) => {
	api.mockReset();
	window.document.body.append(host);
	await mount();
	app.unmount();
	stream.useChannel.mockClear();
	api.mockClear();
	app = createApp({ render: () => h(Room, { code: '123456' }) });
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('main', slots.default?.()) }));
	api.mockRejectedValue({ code });
	app.mount(host);
	await flush();
	expect(host.textContent).toContain(text);
	expect(stream.useChannel).not.toHaveBeenCalled();
	button('最初に戻る').click();
	expect(router.push).toHaveBeenCalledWith('/hatakyu-tower');
	app.unmount();
	expect(calls('hata/tower/leave-room')).toEqual([]);
	await mount();
});

test('主は、全員の準備が完了すると始められる', async () => {
	await mount({ ...waiting, players: [waiting.players[0], { ...waiting.players[1], ready: false }] });
	expect(button('ゲームを開始').disabled).toBe(true);
	expect(host.textContent).toContain('全員の準備が完了すると開始できます');
	handlers.get('room')!({ ...waiting, revision: 2 });
	await flush();
	button('ゲームを開始').click();
	expect(connection.send).toHaveBeenCalledExactlyOnceWith('start', null);
});

test('主でない人は、準備完了を切り替えられる', async () => {
	await mount({ ...waiting, hostId: 'b' });
	expect(button('ゲームを開始')).toBeUndefined();
	button('準備完了').click();
	expect(connection.send).toHaveBeenCalledExactlyOnceWith('ready', true);
});

test('自分の番に落とすと、サーバーに送って結果を待つ', async () => {
	await mount(playing);
	expect(board.attrs.canPlay).toBe(true);
	expect(host.querySelector('[role="status"]')?.textContent).toContain('あなたの番です');
	board.attrs.onDrop(10, 1);
	await flush();
	expect(connection.send).toHaveBeenCalledExactlyOnceWith('drop', { x: 10, angle: 1 });
	expect(board.attrs.canPlay).toBe(false);
});

test('決着したら結果を出し、同じ部屋でもう一度遊べる', async () => {
	await mount({ ...playing, phase: 'ended', turnUserId: null, remainingMs: null, winnerId: 'b' });
	expect(host.textContent).toContain('名前b さんの勝ち');
	button('もう一度遊ぶ').click();
	expect(connection.send).toHaveBeenCalledExactlyOnceWith('again', null);
});

test('待っている間は、離れるとそのまま部屋から抜ける', async () => {
	await mount();
	expect(router.navHook!('/notes')).toBe(false);
	shown.value = false;
	await flush();
	expect(connection.dispose).toHaveBeenCalledOnce();
	expect(calls('hata/tower/leave-room')).toEqual([['hata/tower/leave-room', { code: '123456' }]]);
});

test('ゲーム中に離れようとすると確かめ、キャンセルなら残る', async () => {
	await mount(playing);
	os.confirm.mockResolvedValue({ canceled: true });
	expect(router.navHook!('/notes')).toBe(true);
	await flush();
	expect(os.confirm).toHaveBeenCalledOnce();
	expect(router.pushByPath).not.toHaveBeenCalled();
	expect(calls('hata/tower/leave-room')).toEqual([]);
	os.confirm.mockResolvedValue({ canceled: false });
	router.navHook!('/notes');
	await flush();
	expect(router.pushByPath).toHaveBeenCalledOnce();
});

test('脱落した人は、確かめずに離れられる', async () => {
	await mount({ ...playing, turnUserId: 'b', players: [{ ...playing.players[0], out: true }, playing.players[1]] });
	expect(router.navHook!('/notes')).toBe(false);
});

test('通信がつながり直したら部屋を確かめ、無くなっていればそのことを出す', async () => {
	await mount(playing);
	api.mockRejectedValue({ code: 'NO_SUCH_ROOM' });
	stream.handlers.get('_connected_')!();
	await flush();
	expect(host.textContent).toContain('部屋が見つかりません');
});

test('つながり直したら、参加し直してからチャンネルを作り直す', async () => {
	await mount();
	stream.handlers.get('_connected_')!();
	await flush();
	expect(calls('hata/tower/join-room')).toHaveLength(2);
	expect(connection.dispose).toHaveBeenCalledOnce();
	expect(stream.useChannel).toHaveBeenCalledTimes(2);
	expect(api.mock.invocationCallOrder[1]).toBeLessThan(stream.useChannel.mock.invocationCallOrder[1]);
});

test('部屋が閉じられたら、入口に戻れる', async () => {
	await mount();
	handlers.get('closed')!(null);
	await flush();
	expect(host.textContent).toContain('部屋が閉じられました');
});

test('素材の部屋では、届いた素材を覚え、終わると使った素材を開ける', async () => {
	const shape = { name: 'm:x', w: 1, h: 1, card: false, hasDeco: false, area: 1, outlines: [], parts: [] };
	const image = { url: 'https://example.invalid/x.webp', title: '赤い丸', author: { id: 'b', username: 'b', name: null } };
	await mount({ ...waiting, mode: 'materials' });
	expect(host.textContent).toContain('みんなの素材');
	handlers.get('pool')!({ shapes: [shape], images: { 'm:x': image } });
	handlers.get('room')!({ ...playing, mode: 'materials', poolId: 'p1', tower: { ...playing.tower!, pieces: [{ id: 1, shape: 'm:x', x: 0, y: 0, angle: 0 }, { id: 2, shape: 'waving', x: 0, y: 0, angle: 0 }] } });
	await flush();
	expect(findShape('m:x')).toEqual(shape);
	expect(button('使った素材')).toBeUndefined();
	handlers.get('ended')!({ winnerId: 'a', height: 10 });
	await flush();
	button('使った素材').click();
	await flush();
	expect(os.popup.mock.calls[0][1]).toEqual({ materials: [{ id: 'x', ...image }] });
});
