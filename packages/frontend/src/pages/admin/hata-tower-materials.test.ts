/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import Page from './hata-tower-materials.vue';

const api = vi.hoisted(() => vi.fn());
const os = vi.hoisted(() => ({ confirm: vi.fn(), alert: vi.fn(), inputText: vi.fn() }));
vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/os.js', () => os);
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/filters/user.js', () => ({ userPage: () => '/@a' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['disabled'], setup: (props: any, { slots }: any) => () => h('button', { disabled: props.disabled }, slots.default?.()) } }));

const host = window.document.createElement('div');
let app: ReturnType<typeof createApp>;
let answer: { total: number; items: unknown[] };
const user = (id: string) => ({ id, username: id, name: null });
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await nextTick(); };
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === text || b.getAttribute('aria-label') === text)!;
const calls = (endpoint: string) => api.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params);
const item = (id: string, status = 'public', reports: string[] = []) => ({
	id, status, title: `素材${id}`, createdAt: '2026-12-28T00:00:00.000Z', imageUrl: `/files/${id}`, user: user('a'),
	reportCount: reports.length, reports: reports.map(reason => ({ user: user('b'), reason, createdAt: '2026-12-28T01:00:00.000Z' })),
});

beforeEach(async () => {
	answer = { total: 4, items: [item('1', 'public', ['<i>不快</i>']), item('2', 'hidden'), { ...item('4', 'hidden'), imageUrl: null }] };
	api.mockImplementation(async (name: string) => name === 'admin/hata/tower/materials/list' ? structuredClone(answer) : null);
	os.inputText.mockResolvedValue({ canceled: false, result: '規約に反する' });
	os.confirm.mockResolvedValue({ canceled: false });
	window.document.body.append(host);
	app = createApp(Page);
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('main', slots.default?.()) }));
	for (const name of ['MkLoading', 'MkTime']) app.component(name, defineComponent({ render: () => null }));
	app.component('MkA', defineComponent({ setup: (_, { slots }) => () => h('a', slots.default?.()) }));
	app.component('MkUserName', defineComponent({ props: ['user'], setup: (props: any) => () => props.user.username }));
	app.mount(host);
	await flush();
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('通報の数と理由を、ふつうの字として出す', () => {
	expect(calls('admin/hata/tower/materials/list')[0]).toMatchObject({ filter: 'all', offset: 0 });
	expect(host.textContent).toContain('4 件');
	expect(host.textContent).toContain('通報 1 件');
	expect(host.textContent).toContain('<i>不快</i>');
});

test('非表示は理由を添えて行い、そのあと同じ範囲を読み直す', async () => {
	button('「素材1」を非表示にする').click();
	await flush();
	expect(calls('admin/hata/tower/materials/moderate')).toEqual([{ materialId: '1', action: 'hide', reason: '規約に反する' }]);
	expect(calls('admin/hata/tower/materials/list')).toHaveLength(2);
	expect(button('「素材2」を再公開')).toBeDefined();
	expect(button('「素材4」を再公開')).toBeUndefined(); // 本人が絵を削除した
	expect(button('「素材4」を削除')).toBeDefined();
});

test('削除は確かめてから行う', async () => {
	os.confirm.mockResolvedValueOnce({ canceled: true });
	button('「素材2」を削除').click();
	await flush();
	expect(calls('admin/hata/tower/materials/moderate')).toEqual([]);
	button('「素材2」を削除').click();
	await flush();
	expect(calls('admin/hata/tower/materials/moderate')).toEqual([{ materialId: '2', action: 'delete', reason: '規約に反する' }]);
});

test('絞り込むと最初から読み直し、続きは足す', async () => {
	answer = { total: 3, items: [item('3')] };
	button('もっと見る').click();
	await flush();
	expect(calls('admin/hata/tower/materials/list').at(-1)).toMatchObject({ filter: 'all', offset: 3 });
	expect(host.textContent).toContain('素材1');
	expect(host.textContent).toContain('素材3');
	expect(button('もっと見る')).toBeUndefined();
	button('通報あり').click();
	await flush();
	expect(calls('admin/hata/tower/materials/list').at(-1)).toMatchObject({ filter: 'reported', offset: 0 });
	expect(host.textContent).not.toContain('素材1');
});
