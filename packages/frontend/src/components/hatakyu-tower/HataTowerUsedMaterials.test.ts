/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import Used from './HataTowerUsedMaterials.vue';

const api = vi.hoisted(() => vi.fn());
const me = vi.hoisted(() => ({ $i: { id: 'me' } as { id: string } | null }));
const os = vi.hoisted(() => ({ inputText: vi.fn(), alert: vi.fn() }));
vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/i.js', () => ({ get $i() { return me.$i; } }));
vi.mock('@/os.js', () => os);
vi.mock('@/filters/user.js', () => ({ userPage: () => '/@a' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/components/MkModalWindow.vue', () => ({ default: { setup: (_: unknown, { slots }: any) => () => h('div', slots.default?.()) } }));

const host = window.document.createElement('div');
let app: ReturnType<typeof createApp>;
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await nextTick(); };
const material = (id: string, author: string, title: string) => ({ id, url: `/files/${id}`, title, author: { id: author, username: author, name: null } });
const reportButtons = () => [...host.querySelectorAll('button')].filter(b => b.getAttribute('aria-label')?.endsWith('を通報'));

async function mount() {
	window.document.body.append(host);
	app = createApp({ render: () => h(Used, { materials: [material('1', 'a', '<b>丸</b>'), material('2', 'me', '自分の丸')] }) });
	app.component('MkA', defineComponent({ setup: (_, { slots }) => () => h('a', slots.default?.()) }));
	app.component('MkUserName', defineComponent({ props: ['user'], setup: (props: any) => () => props.user.username }));
	app.mount(host);
	await flush();
}

beforeEach(() => {
	me.$i = { id: 'me' };
	api.mockResolvedValue(null);
	os.inputText.mockResolvedValue({ canceled: false, result: '不快な絵' });
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('名前はふつうの字として出し、自分の素材と未ログインには通報を出さない', async () => {
	await mount();
	expect(host.textContent).toContain('<b>丸</b>');
	expect(host.querySelector('b')).toBeNull();
	expect(reportButtons()).toHaveLength(1);
	app.unmount();
	me.$i = null;
	await mount();
	expect(reportButtons()).toHaveLength(0);
});

test('理由を書いて通報でき、済むと「通報済み」になる', async () => {
	await mount();
	reportButtons()[0].click();
	await flush();
	expect(api).toHaveBeenCalledExactlyOnceWith('hata/tower/materials/report', { materialId: '1', reason: '不快な絵' });
	expect(host.textContent).toContain('通報済み');
	expect(reportButtons()).toHaveLength(0);
});

test('理由の入力をやめたら送らず、通報済みと断られたら「通報済み」にする', async () => {
	os.inputText.mockResolvedValueOnce({ canceled: true });
	await mount();
	reportButtons()[0].click();
	await flush();
	expect(api).not.toHaveBeenCalled();
	api.mockRejectedValue({ code: 'ALREADY_REPORTED' });
	reportButtons()[0].click();
	await flush();
	expect(host.textContent).toContain('通報済み');
	expect(os.alert).not.toHaveBeenCalled();
});

test('通報に失敗したら知らせ、もう一度押せる', async () => {
	api.mockRejectedValue(new Error('offline'));
	await mount();
	reportButtons()[0].click();
	await flush();
	expect(os.alert).toHaveBeenCalledOnce();
	expect(reportButtons()).toHaveLength(1);
});
