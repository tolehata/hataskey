/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import Solo from './solo.vue';

type Settled = { lost: number; height: number };
const game = vi.hoisted(() => ({ results: [] as { lost: number; height: number }[], shapes: [] as unknown[], board: null as null | { frame: (now: number) => unknown; canPlay: boolean; onDrop: (x: number, angle: number) => void } }));
const api = vi.hoisted(() => vi.fn());
const me = vi.hoisted(() => ({ $i: { id: 'me' } as { id: string } | null }));
const os = vi.hoisted(() => ({ post: vi.fn(), confirm: vi.fn(), promiseDialog: vi.fn() }));
const upload = vi.hoisted(() => vi.fn());

vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/i.js', () => ({ get $i() { return me.$i; } }));
vi.mock('@/os.js', () => os);
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false, uploadFolder: null } } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/sound.js', () => ({ playUrl: async () => {}, loadAudio: async () => undefined, isMute: () => false }));
vi.mock('@/utility/drive.js', () => ({ uploadFile: upload }));
vi.mock('@/utility/hata-tower/sprites.js', () => ({ getSprite: () => null, preloadMaterials: async () => {} }));
vi.mock('@/utility/hata-tower/share-image.js', () => ({ createShareImage: async () => new Blob(['x']) }));
vi.mock('@/components/hatakyu-tower/HataTowerBoard.vue', () => ({ default: { inheritAttrs: false, setup: (_: unknown, { attrs, slots }: any) => () => { game.board = attrs; return h('div', [slots.start?.(), slots.meter?.(), slots.default?.()]); } } }));
vi.mock('misskey-bubble-game', async original => ({
	...await original<object>(),
	HataTower: class {
		constructor(opts?: { shapes?: unknown }) { game.shapes.push(opts?.shapes); }
		queue = ['waving', 'bored', 'sleeping', 'chatting'];
		pieces = [];
		height = 0;
		best = 0;
		placed = 0;
		fallen = 0;
		busy = false;
		drop() { this.busy = true; return { id: 1 }; }
		step(): Settled | null {
			const result = this.busy ? game.results.shift() ?? null : null;
			if (result == null) return null;
			this.busy = false;
			this.placed++;
			this.fallen += result.lost;
			this.height = result.height;
			this.best = Math.max(this.best, result.height);
			return result;
		}
	},
}));

const host = window.document.createElement('div');
let app: ReturnType<typeof createApp>;
let now = 0;
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await nextTick(); };
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text) || b.getAttribute('aria-label') === text)!;
const calls = (endpoint: string) => api.mock.calls.filter(([name]) => name === endpoint);
const bestKey = () => `hataTowerBest:hatakyu:${me.$i?.id ?? 'guest'}`;

async function play(...results: Settled[]) {
	for (const result of results) {
		game.results.push(result);
		game.board!.onDrop(0, 0);
		game.board!.frame(now += 20);
		await flush();
	}
}

async function mount(best = 0, mode: 'hatakyu' | 'materials' = 'hatakyu') {
	window.document.body.append(host);
	app = createApp({ render: () => h(Solo, { best, mode }) });
	app.component('MkA', {});
	app.mount(host);
	await flush();
	game.board?.frame(now += 20);
	await flush();
}

beforeEach(() => {
	me.$i = { id: 'me' };
	game.results = [];
	game.shapes = [];
	game.board = null;
	window.localStorage.clear();
	api.mockImplementation(async (name: string) => name === 'hata/tower/start' ? { ticket: 't1' } : { best: 100, isNewBest: true, rank: 3 });
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('始めに札を 1 回だけもらい、3 匹落ちたら四捨五入した最高の高さを 1 回だけ送る', async () => {
	await mount();
	await play({ lost: 0, height: 40.2 }, { lost: 1, height: 99.6 }, { lost: 1, height: 20 });
	expect(calls('hata/tower/register')).toEqual([]);
	await play({ lost: 1, height: 10 });
	expect(calls('hata/tower/start')).toEqual([['hata/tower/start', { mode: 'hatakyu' }]]);
	expect(calls('hata/tower/register')).toEqual([['hata/tower/register', { ticket: 't1', height: 100, placed: 4, fallen: 3 }]]);
	expect(host.textContent).toContain('最高記録を更新');
	expect(host.textContent).toContain('ランキング 3 位');
	expect(window.localStorage.getItem(bestKey())).toBe('100');
});

test('1 手で 2 匹落ちたら、残りが 2 減る', async () => {
	await mount();
	expect(host.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('あと 3 匹落とすと終了');
	await play({ lost: 2, height: 10 });
	expect(host.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('あと 1 匹落とすと終了');
	expect(host.textContent).toContain('2 匹落ちました');
});

test('落ちている間は操作できない', async () => {
	await mount();
	expect(game.board!.canPlay).toBe(true);
	game.board!.onDrop(0, 0);
	await flush();
	expect(game.board!.canPlay).toBe(false);
	await play();
});

test('未ログインでも遊べ、サーバーには何も送らず、記録は端末に残る', async () => {
	me.$i = null;
	await mount();
	await play({ lost: 3, height: 55 });
	expect(api).not.toHaveBeenCalled();
	expect(window.localStorage.getItem(bestKey())).toBe('55');
	expect(button('ノートに投稿')).toBeUndefined();
});

test('自己最高に届かなければ、更新とは出さない', async () => {
	api.mockImplementation(async (name: string) => name === 'hata/tower/start' ? { ticket: 't1' } : { best: 120, isNewBest: false, rank: 2 });
	await mount(120);
	await play({ lost: 3, height: 55 });
	expect(host.textContent).toContain('今回の記録');
	expect(host.textContent).toContain('最高記録は 120 cm');
	expect(window.localStorage.getItem(bestKey())).toBeNull();
});

test('札をもらえなくても遊べ、送れなかったことを出すが、再送信は出さない', async () => {
	api.mockRejectedValue(new Error('offline'));
	await mount();
	await play({ lost: 3, height: 55 });
	expect(calls('hata/tower/register')).toEqual([]);
	expect(host.textContent).toContain('記録を送信できませんでした');
	expect(button('再送信')).toBeUndefined();
	expect(window.localStorage.getItem(bestKey())).toBe('55');
});

test('記録を送れなければ再送信でき、断られた記録には出さない', async () => {
	let failure: unknown = new Error('offline');
	api.mockImplementation(async (name: string) => {
		if (name === 'hata/tower/start') return { ticket: 't1' };
		throw failure;
	});
	await mount();
	await play({ lost: 3, height: 55 });
	expect(host.textContent).toContain('記録を送信できませんでした');
	failure = { code: 'INVALID_TICKET' };
	button('再送信').click();
	await flush();
	expect(calls('hata/tower/register')).toHaveLength(2);
	expect(button('再送信')).toBeUndefined();
});

test('もう一度遊ぶと、札をもらい直して最初から始まる', async () => {
	await mount();
	await play({ lost: 3, height: 55 });
	button('もう一度遊ぶ').click();
	await flush();
	expect(calls('hata/tower/start')).toHaveLength(2);
	expect(host.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('あと 3 匹落とすと終了');
});

test.each([true, false])('ノートに投稿は、投稿画面を開くだけ（画像の用意: %s）', async ok => {
	upload.mockImplementation(() => ({ filePromise: ok ? Promise.resolve({ id: 'file' }) : Promise.reject(new Error('failed')) }));
	await mount();
	await play({ lost: 3, height: 55 });
	button('ノートに投稿').click();
	await vi.waitFor(() => expect(os.post).toHaveBeenCalledOnce());
	const { initialText, initialFiles, instant } = os.post.mock.calls[0][0];
	expect(instant).toBe(true); // 付けないと、書きかけの下書きが文と画像を上書きする
	expect(initialText).toBe('つみつみハタキュで 55 cm まで積み上げました\nhttps://example.invalid/hatakyu-tower');
	expect(initialFiles).toEqual(ok ? [{ id: 'file' }] : undefined);
	expect(calls('notes/create')).toEqual([]);
});

test('途中でやめるときだけ、記録が残らないことを確かめる', async () => {
	const quit = vi.fn();
	window.document.body.append(host);
	app = createApp({ render: () => h(Solo, { best: 0, mode: 'hatakyu', onQuit: quit }) });
	app.component('MkA', {});
	app.mount(host);
	await flush();
	button('ゲームをやめる').click();
	await flush();
	expect(quit).toHaveBeenCalledOnce();
	await play({ lost: 0, height: 20 });
	os.confirm.mockResolvedValue({ canceled: true });
	button('ゲームをやめる').click();
	await flush();
	expect(os.confirm).toHaveBeenCalledOnce();
	expect(quit).toHaveBeenCalledOnce();
});

describe('みんなの素材', () => {
	const pool = { shapes: [{ name: 'm:x' }], images: {} };
	const serve = () => api.mockImplementation(async (name: string) => {
		if (name === 'hata/tower/materials/pool') return pool;
		return name === 'hata/tower/start' ? { ticket: 't1' } : { best: 100, isNewBest: true, rank: 3 };
	});

	test('素材を受け取ってから始め、もう一度遊ぶと選び直す。記録は素材の方に残る', async () => {
		serve();
		await mount(0, 'materials');
		expect(game.shapes).toEqual([pool.shapes]);
		expect(calls('hata/tower/start')).toEqual([['hata/tower/start', { mode: 'materials' }]]);
		await play({ lost: 3, height: 55 });
		expect(window.localStorage.getItem('hataTowerBest:materials:me')).toBe('55');
		expect(window.localStorage.getItem(bestKey())).toBeNull();
		button('もう一度遊ぶ').click();
		await flush();
		expect(calls('hata/tower/materials/pool')).toHaveLength(2);
		expect(game.shapes).toHaveLength(2);
	});

	test('素材を読み込めなければ始めず、読み込み直せる', async () => {
		api.mockRejectedValue(new Error('offline'));
		await mount(0, 'materials');
		expect(host.querySelector('[role="alert"]')?.textContent).toContain('素材を読み込めませんでした');
		expect(game.shapes).toEqual([]);
		expect(calls('hata/tower/start')).toEqual([]);
		serve();
		button('再試行').click();
		await flush();
		expect(game.shapes).toEqual([pool.shapes]);
	});

	test('ハタキュで遊ぶときは、素材を読み込まない', async () => {
		await mount();
		expect(calls('hata/tower/materials/pool')).toEqual([]);
		expect(game.shapes).toEqual([undefined]);
	});
});
