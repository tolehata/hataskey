/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import Index from './index.vue';
import { i18n } from '@/i18n.js';
import { playTowerSound, towerSound } from '@/utility/hata-tower/sound.js';

const api = vi.hoisted(() => vi.fn());
const me = vi.hoisted(() => ({ $i: null as { id: string } | null }));
const pleaseLogin = vi.hoisted(() => vi.fn());
vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/i.js', () => ({ get $i() { return me.$i; } }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/components/MkButton.vue', () => ({ default: { setup: (_: unknown, { slots }: any) => () => h('button', slots.default?.()) } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: { push: vi.fn() } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api, misskeyApiGet: api }));
vi.mock('@/utility/please-login.js', () => ({ pleaseLogin }));
vi.mock('@/utility/hata-tower/sprites.js', () => ({ getSprite: () => null, loadSprite: async () => null }));
const playUrl = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/utility/sound.js', () => ({ playUrl, isMute: () => false }));
vi.mock('@/filters/user.js', () => ({ userPage: () => '/@a' }));
vi.mock('./solo.vue', () => ({ default: { props: ['best'], setup: (props: { best: number }) => () => h('p', { id: 'solo' }, String(props.best)) } }));
vi.mock('./lobby.vue', () => ({ default: { render: () => h('p', { id: 'lobby' }) } }));

const host = window.document.createElement('div');
let app: ReturnType<typeof createApp>;
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await nextTick(); };
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;

async function mount() {
	window.document.body.append(host);
	app = createApp(Index);
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('main', slots.default?.()) }));
	for (const name of ['MkA', 'MkAvatar', 'MkUserName']) app.component(name, defineComponent({ setup: (_, { slots }) => () => h('span', slots.default?.()) }));
	app.mount(host);
	await flush();
}

beforeEach(() => {
	me.$i = null;
	window.localStorage.clear();
	towerSound.value = true;
	api.mockResolvedValue({ entries: [], mine: null });
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('説明は「ハタキュを、」の直後で改行する', async () => {
	expect(i18n.ts._hata._games._tower.lead).toBe('上から落ちてくるハタキュを、\n倒れないように高く積み上げましょう。');
	await mount();
	const lead = [...host.querySelectorAll('p')].find(p => p.textContent === i18n.ts._hata._games._tower.lead)!;
	expect(lead.style.whiteSpace).toBe('pre-line');
});

test('サウンドはボタンでオンとオフを切り替え、端末に残す', async () => {
	await mount();
	const toggle = host.querySelector<HTMLElement>('[role="switch"]')!;
	expect(toggle.getAttribute('aria-checked')).toBe('true');
	expect(toggle.textContent).toContain('サウンド オン');
	playTowerSound('drop');
	expect(playUrl).toHaveBeenCalledTimes(1);
	toggle.click();
	await flush();
	expect(toggle.getAttribute('aria-checked')).toBe('false');
	expect(toggle.textContent).toContain('サウンド オフ');
	expect(window.localStorage.getItem('hataTowerSound')).toBe('false');
	playTowerSound('drop');
	expect(playUrl).toHaveBeenCalledTimes(1);
	expect(host.querySelector('input[type="range"]')).toBeNull();
});

test('未ログインでも一人で遊べ、みんなで遊ぶにはログインを求める', async () => {
	await mount();
	button('みんなで遊ぶ').click();
	await flush();
	expect(pleaseLogin).toHaveBeenCalledOnce();
	expect(host.querySelector('#lobby')).toBeNull();
	button('一人で遊ぶ').click();
	await flush();
	expect(host.querySelector('#solo')).not.toBeNull();
});

test('ログイン中は、みんなで遊ぶで部屋の画面に進む', async () => {
	me.$i = { id: 'me' };
	await mount();
	button('みんなで遊ぶ').click();
	await flush();
	expect(host.querySelector('#lobby')).not.toBeNull();
});

test('自己最高は、端末とサーバーの高い方を使う', async () => {
	me.$i = { id: 'me' };
	window.localStorage.setItem('hataTowerBest:hatakyu:me', '80');
	api.mockResolvedValue({ entries: [{ rank: 1, user: { id: 'a' }, height: 150, placed: 9 }], mine: { rank: 4, height: 120, placed: 8 } });
	await mount();
	expect(host.textContent).toContain('最高記録120 cm');
	expect(host.textContent).toContain('4 位');
	button('一人で遊ぶ').click();
	await flush();
	expect(host.querySelector('#solo')?.textContent).toBe('120');
});

test('順位を読み込めなければ、そのことを出して読み込み直せる', async () => {
	api.mockRejectedValueOnce(new Error('offline'));
	await mount();
	expect(host.textContent).toContain('ランキングを読み込めませんでした');
	button(i18n.ts.retry).click();
	await flush();
	expect(api).toHaveBeenCalledTimes(2);
	expect(host.textContent).toContain('まだ記録がありません');
});
