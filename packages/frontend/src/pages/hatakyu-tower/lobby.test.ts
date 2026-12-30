/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import Lobby from './lobby.vue';

const api = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['disabled'], setup: (props: any, { slots }: any) => () => h('button', { disabled: props.disabled }, slots.default?.()) } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { props: ['modelValue'], emits: ['update:modelValue'], setup: (props: any, { emit }: any) => () => h('input', { value: props.modelValue, onInput: (ev: any) => emit('update:modelValue', ev.target.value) }) } }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: { props: ['modelValue'], emits: ['update:modelValue'], setup: (props: any, { emit }: any) => () => h('button', { id: 'listed', onClick: () => emit('update:modelValue', !props.modelValue) }) } }));

const host = window.document.createElement('div');
let app: ReturnType<typeof createApp>;
let rooms: unknown[] = [];
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await nextTick(); };
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === text)!;

async function type(text: string) {
	const input = host.querySelector<HTMLInputElement>('input:not([type="radio"])')!;
	input.value = text;
	input.dispatchEvent(new Event('input'));
	await flush();
}

beforeEach(async () => {
	rooms = [{ code: '111111', mode: 'materials', phase: 'waiting', hostId: 'b', players: [{ user: { id: 'b', username: 'b', name: '名前b' } }] }];
	api.mockImplementation(async (name: string) => name === 'hata/tower/rooms' ? rooms : { code: '222222' });
	window.document.body.append(host);
	app = createApp(Lobby, { mode: 'materials' });
	for (const name of ['MkAvatar', 'MkLoading']) app.component(name, defineComponent({ render: () => null }));
	app.mount(host);
	await flush();
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('一覧に出すかどうかを選んで、部屋を作れる', async () => {
	host.querySelector<HTMLElement>('#listed')!.click();
	await flush();
	button('部屋を作成').click();
	await flush();
	expect(api).toHaveBeenCalledWith('hata/tower/create-room', { isPublic: false, mode: 'materials' });
	expect(push).toHaveBeenCalledWith('/hatakyu-tower/room/222222');
});

test('6 桁の番号がそろうと参加でき、空白と全角の数字は直す', async () => {
	await type('12345');
	expect(button('参加').disabled).toBe(true);
	await type(' １２３ 456 ');
	button('参加').click();
	expect(push).toHaveBeenCalledWith('/hatakyu-tower/room/123456');
});

test('公開中の部屋を選ぶと参加する', () => {
	expect(host.textContent).toContain('名前b さんの部屋');
	expect(host.textContent).toContain('1/4 人');
	expect([...host.querySelectorAll('li')][0].textContent).toContain('みんなの素材');
	[...host.querySelectorAll('button')].find(b => b.textContent?.includes('名前b'))!.click();
	expect(push).toHaveBeenCalledWith('/hatakyu-tower/room/111111');
});

test('作れなければ理由を出し、もう一度押せる', async () => {
	api.mockRejectedValueOnce({ code: 'TOO_MANY_ROOMS' });
	button('部屋を作成').click();
	await flush();
	expect(host.querySelector('[role="alert"]')?.textContent).toContain('これ以上部屋を作成できません');
	expect(button('部屋を作成').disabled).toBe(false);
	expect(push).not.toHaveBeenCalled();
});

test('ゲーム中の部屋と満員の部屋は、そのことを出して選べなくする', async () => {
	const player = (id: string) => ({ user: { id, username: id, name: `名前${id}` } });
	rooms = [
		{ code: '333333', phase: 'playing', hostId: 'c', players: [player('c'), player('d')] },
		{ code: '444444', phase: 'waiting', hostId: 'e', players: ['e', 'f', 'g', 'h'].map(player) },
	];
	host.querySelector<HTMLElement>('[title="部屋の一覧を更新"]')!.click();
	await flush();
	const row = (name: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.includes(name))!;
	expect(row('名前c').textContent).toContain('ゲーム中');
	expect([row('名前c').disabled, row('名前e').disabled]).toEqual([true, true]);
});
