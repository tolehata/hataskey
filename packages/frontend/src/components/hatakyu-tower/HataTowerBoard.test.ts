/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import HataTowerBoard from './HataTowerBoard.vue';

vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@/utility/hata-tower/sprites.js', () => ({ getSprite: () => null }));

const aim = vi.fn();
const drop = vi.fn();
const host = window.document.createElement('div');
let app: ReturnType<typeof createApp>;
const state = reactive({ canPlay: true, falling: false });
const button = (name: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
const board = () => host.querySelector<HTMLElement>('[role="group"]')!;

function press(key: string, target: Element = board(), init: KeyboardEventInit = {}) {
	const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
	target.dispatchEvent(event);
	return event;
}

beforeEach(() => {
	Object.assign(state, { canPlay: true, falling: false });
	window.document.body.append(host);
	app = createApp({
		render: () => h(HataTowerBoard, {
			frame: () => ({ pieces: [], fallingId: null }), queue: ['waving', 'bored', 'sleeping', 'chatting'],
			height: 12.4, best: 80.6, bestLine: null, canPlay: state.canPlay, falling: state.falling, remoteAim: null, reduceMotion: true,
			onAim: aim, onDrop: drop,
		}),
	});
	app.mount(host);
});
afterEach(() => {
	app.unmount();
	host.remove();
	vi.clearAllMocks();
});

test('矢印と回転のキーで狙い、Space で落とす', () => {
	press('ArrowRight');
	press('ArrowRight');
	press('ArrowLeft');
	press('ArrowUp');
	expect(aim).toHaveBeenLastCalledWith(8, Math.PI / 4);
	expect(press(' ').defaultPrevented).toBe(true);
	expect(drop).toHaveBeenCalledExactlyOnceWith(8, Math.PI / 4);
});

test('押し続けた Space では落とさず、ボタンの上の Space はボタンに任せる', () => {
	press(' ', board(), { repeat: true });
	expect(press(' ', button('右に回転')).defaultPrevented).toBe(false);
	expect(drop).not.toHaveBeenCalled();
});

test('修飾キーとの組み合わせと、関係のないキーは受け取らない', () => {
	expect(press('z', board(), { ctrlKey: true }).defaultPrevented).toBe(false);
	expect(press('a').defaultPrevented).toBe(false);
	expect(aim).not.toHaveBeenCalled();
});

test('ボタンで回転して落とせる', () => {
	button('左に回転').click();
	expect(aim).toHaveBeenLastCalledWith(0, -Math.PI / 4);
	button('落とす').click();
	expect(drop).toHaveBeenCalledExactlyOnceWith(0, -Math.PI / 4);
});

test('操作できない間は何も送らず、次の番では向きだけを元に戻す', async () => {
	press('ArrowRight');
	press('x');
	state.canPlay = false;
	await nextTick();
	aim.mockClear();
	press(' ');
	press('ArrowRight');
	button('落とす').click();
	expect(button('落とす').getAttribute('aria-disabled')).toBe('true');
	expect(button('落とす').disabled).toBe(false); // disabled にすると focus が外れ、キーで続けられない
	expect([aim.mock.calls, drop.mock.calls]).toEqual([[], []]);
	state.canPlay = true;
	await nextTick();
	expect(aim).toHaveBeenCalledExactlyOnceWith(8, 0);
});

test('指を離した所に落とし、途中で取り消されたら落とさない', () => {
	const canvas = host.querySelector('canvas')!;
	canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 620 }) as DOMRect;
	canvas.setPointerCapture = () => {};
	const point = (type: string, clientX: number) => canvas.dispatchEvent(new PointerEvent(type, { clientX, pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true }));
	point('pointermove', 300);
	expect(aim).not.toHaveBeenCalled();
	point('pointerdown', 250);
	point('pointercancel', 250);
	point('pointerup', 250);
	expect(drop).not.toHaveBeenCalled();
	point('pointerdown', 250);
	point('pointermove', 260);
	point('pointerup', 260);
	expect(drop).toHaveBeenCalledExactlyOnceWith(60, 0);
});

test('高さと最高記録を、四捨五入した cm で出す', () => {
	expect(host.textContent).toContain('12 cm');
	expect(host.textContent).toContain('最高 81 cm');
});
