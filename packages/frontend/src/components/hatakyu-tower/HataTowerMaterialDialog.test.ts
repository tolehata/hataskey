/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import Dialog from './HataTowerMaterialDialog.vue';

const api = vi.hoisted(() => vi.fn());
const chooseDriveFile = vi.hoisted(() => vi.fn());
vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile }));
vi.mock('@/components/MkModalWindow.vue', () => ({ default: { emits: ['close', 'closed'], setup: (_: unknown, { slots, expose, emit }: any) => { expose({ close: () => emit('closed') }); return () => h('div', slots.default?.()); } } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['disabled', 'wait'], setup: (props: any, { slots }: any) => () => h('button', { disabled: props.disabled || props.wait }, slots.default?.()) } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { props: ['modelValue'], emits: ['update:modelValue'], setup: (props: any, { emit }: any) => () => h('input', { value: props.modelValue, onInput: (ev: any) => emit('update:modelValue', ev.target.value) }) } }));

const host = window.document.createElement('div');
let app: ReturnType<typeof createApp>;
let agreed = true;
let answers: Record<string, () => unknown> = {};
const done = vi.fn();
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); await nextTick(); };
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === text)!;
const calls = (endpoint: string) => api.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params);
const press = async (text: string) => { button(text).click(); await flush(); };

async function mount() {
	window.document.body.append(host);
	app = createApp({ render: () => h(Dialog, { onDone: done }) });
	app.component('MkLoading', defineComponent({ render: () => null }));
	app.mount(host);
	await flush();
}

async function type(text: string) {
	const input = host.querySelector('input')!;
	input.value = text;
	input.dispatchEvent(new Event('input'));
	await flush();
}

beforeEach(() => {
	agreed = true;
	answers = {
		'hata/consent/get': () => ({ agreed }),
		'hata/terms/show': () => ({ revision: 3, body: '素材の規約' }),
		'hata/consent/update': () => null,
		'hata/tower/materials/preview': () => ({ kind: 'cutout', dataUrl: 'data:image/webp;base64,AAAA' }),
		'hata/tower/materials/create': () => ({ id: 'm1', title: '丸' }),
	};
	api.mockImplementation(async (name: string) => answers[name]());
	chooseDriveFile.mockResolvedValue([{ id: 'f1', name: 'maru.png' }]);
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('未同意なら規約から始まり、見ている版に同意すると画像の選択に進む', async () => {
	agreed = false;
	await mount();
	expect(host.textContent).toContain('素材の規約');
	expect(button('画像を選択')).toBeUndefined();
	await press('同意して続ける');
	expect(calls('hata/consent/update')).toEqual([{ type: 'towerMaterial', agree: true, version: '3' }]);
	expect(button('画像を選択')).toBeDefined();
});

test('同意の途中で規約が変わっていたら、新しい文章に差し替えて、もう一度同意を求める', async () => {
	agreed = false;
	await mount();
	answers['hata/terms/show'] = () => ({ revision: 4, body: '新しい素材の規約' });
	answers['hata/consent/update'] = () => Promise.reject({ code: 'TERMS_CHANGED' });
	await press('同意して続ける');
	expect(host.textContent).toContain('新しい素材の規約');
	expect(host.querySelector('[role="alert"]')?.textContent).toContain('規約が更新されました');
	answers['hata/consent/update'] = () => null;
	await press('同意して続ける');
	expect(calls('hata/consent/update').at(-1)).toMatchObject({ version: '4' });
});

test('同意済みなら画像の選択から始まり、仕上がりを見て名前を付けて追加する', async () => {
	await mount();
	await press('画像を選択');
	expect(calls('hata/tower/materials/preview')).toEqual([{ fileId: 'f1' }]);
	expect(host.querySelector('img')?.getAttribute('src')).toBe('data:image/webp;base64,AAAA');
	expect(host.textContent).toContain('絵の形に合わせて縁取りしました');
	expect(host.querySelector('input')!.value).toBe('maru');
	await type('   ');
	expect(button('追加').disabled).toBe(true);
	await type(' 赤い丸 ');
	await press('追加');
	expect(calls('hata/tower/materials/create')).toEqual([{ fileId: 'f1', title: '赤い丸' }]);
	expect(done).toHaveBeenCalledOnce();
});

test('追加している間は、もう一度押せない', async () => {
	let finish = (_: unknown) => {};
	await mount();
	await press('画像を選択');
	answers['hata/tower/materials/create'] = () => new Promise(resolve => { finish = resolve; });
	await press('追加');
	expect(button('追加').disabled).toBe(true);
	button('追加').click();
	finish({ id: 'm1' });
	await flush();
	expect(calls('hata/tower/materials/create')).toHaveLength(1);
});

test.each([
	['INVALID_FILE', 'この画像は使用できません'], ['TOO_SMALL', '絵が小さすぎるか、細すぎます'],
	['LIMIT_EXCEEDED', '追加できる上限に達しました'], ['RATE_LIMIT_EXCEEDED', '短時間に多くの画像を処理しました'], ['INTERNAL_ERROR', '処理できませんでした'],
])('%s なら理由を出し、別の画像を選べる', async (code, text) => {
	answers['hata/tower/materials/preview'] = () => Promise.reject({ code });
	await mount();
	await press('画像を選択');
	expect(host.querySelector('[role="alert"]')?.textContent).toContain(text);
	expect(button('画像を選択').disabled).toBe(false);
	expect(host.querySelector('img')).toBeNull();
});

test('画像を選び直したら、遅れて届いた前の仕上がりは使わない', async () => {
	let first = (_: unknown) => {};
	await mount();
	answers['hata/tower/materials/preview'] = () => new Promise(resolve => { first = resolve; });
	await press('画像を選択');
	chooseDriveFile.mockResolvedValue([{ id: 'f2', name: 'two.png' }]);
	answers['hata/tower/materials/preview'] = () => ({ kind: 'card', dataUrl: 'data:image/webp;base64,BBBB' });
	await press('画像を変更');
	first({ kind: 'cutout', dataUrl: 'data:image/webp;base64,AAAA' });
	await flush();
	expect(host.querySelector('img')?.getAttribute('src')).toContain('BBBB');
});

test('追加の前に同意が取り消されていたら、規約に戻す', async () => {
	await mount();
	await press('画像を選択');
	agreed = false;
	answers['hata/tower/materials/create'] = () => Promise.reject({ code: 'CONSENT_REQUIRED' });
	await press('追加');
	expect(button('同意して続ける')).toBeDefined();
});
