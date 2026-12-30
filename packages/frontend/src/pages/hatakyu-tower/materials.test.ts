/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import Materials from './materials.vue';

const api = vi.hoisted(() => vi.fn());
const os = vi.hoisted(() => ({ confirm: vi.fn(), alert: vi.fn(), toast: vi.fn(), popup: vi.fn((..._: any[]) => ({ dispose: () => {} })) }));
vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/os.js', () => os);
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/components/hatakyu-tower/HataTowerMaterialDialog.vue', () => ({ default: {} }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['disabled'], setup: (props: any, { slots }: any) => () => h('button', { disabled: props.disabled }, slots.default?.()) } }));

const host = window.document.createElement('div');
let app: ReturnType<typeof createApp>;
let mine: { limit: number; used: number; items: unknown[] };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await nextTick(); };
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === text || b.getAttribute('aria-label') === text)!;
const item = (id: string, status = 'public') => ({ id, status, title: `素材${id}`, createdAt: '2026-12-28T00:00:00.000Z', imageUrl: status === 'removed' ? null : `/files/${id}` });

async function mount() {
	window.document.body.append(host);
	app = createApp(Materials);
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('main', slots.default?.()) }));
	app.component('MkLoading', defineComponent({ render: () => null }));
	app.mount(host);
	await flush();
}

beforeEach(() => {
	mine = { limit: 5, used: 2, items: [item('1'), item('2', 'hidden'), item('3', 'removed')] };
	api.mockImplementation(async (name: string) => name === 'hata/tower/materials/list-mine' ? structuredClone(mine) : null);
	os.confirm.mockResolvedValue({ canceled: false });
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('数と状態を出し、追加すると一覧を読み直す', async () => {
	await mount();
	expect(host.textContent).toContain('5 個中 2 個を追加済み');
	for (const text of ['公開中', '非表示', '運営により削除']) expect(host.textContent).toContain(text);
	expect(host.querySelectorAll('img')).toHaveLength(2);
	button('素材を追加').click();
	await flush();
	mine = { limit: 5, used: 3, items: [item('4'), ...mine.items] };
	os.popup.mock.calls[0][2].done();
	await flush();
	expect(host.textContent).toContain('5 個中 3 個を追加済み');
	expect(host.textContent).toContain('素材4');
});

test('上限に達したら追加できず、理由を出す', async () => {
	mine.used = 5;
	await mount();
	expect(button('素材を追加').disabled).toBe(true);
	expect(host.textContent).toContain('追加できる上限に達しました');
});

test('上限が 0 のロールには、追加のボタンを出さない', async () => {
	mine = { limit: 0, used: 0, items: [] };
	await mount();
	expect(button('素材を追加')).toBeUndefined();
	expect(host.textContent).toContain('現在のロールでは素材を追加できません');
});

test('確かめてから削除し、やめたら削除しない', async () => {
	os.confirm.mockResolvedValueOnce({ canceled: true });
	await mount();
	button('「素材1」を削除').click();
	await flush();
	expect(api).toHaveBeenCalledTimes(1);
	mine = { limit: 5, used: 1, items: mine.items.slice(1) };
	button('「素材1」を削除').click();
	await flush();
	expect(api).toHaveBeenCalledWith('hata/tower/materials/delete', { materialId: '1' });
	expect(host.textContent).not.toContain('素材1');
});

test('削除したあとも運営の確認を待つ素材には、その理由を出し、削除のボタンを出さない', async () => {
	mine = { limit: 5, used: 1, items: [{ ...item('1', 'hidden'), imageUrl: null }] };
	await mount();
	expect(host.textContent).toContain('運営の確認が終わるまで、素材の数に含まれます');
	expect(button('「素材1」を削除')).toBeUndefined();
});

test('読み込めなければ、読み込み直せる', async () => {
	api.mockRejectedValueOnce(new Error('offline'));
	await mount();
	expect(host.querySelector('[role="alert"]')?.textContent).toContain('素材を読み込めませんでした');
	button('再試行').click();
	await flush();
	expect(host.textContent).toContain('素材1');
});
