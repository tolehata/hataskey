/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import VPageDots from './VPageDots.vue';
import type { App } from 'vue';

const state = reactive<{ names: string[]; icons: Record<number, string>; current: number }>({ names: ['書斎', '焚き火', 'ホーム'], icons: { 1: 'campfire' }, current: 1 });
const events: string[] = [];
/** 長押しで渡された点 */
const pressed: HTMLElement[] = [];
let app: App | undefined;
let host: HTMLElement;

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(VPageDots, { names: state.names, icons: state.icons, current: state.current, onPick: (i: number) => events.push(`pick:${i}`), onRingEdit: (dot: HTMLElement) => { events.push('ringEdit'); pressed.push(dot); } }) });
	app.mount(host);
	// Vue は取り付ける前に作られたイベントを捨てる。偽の時計が止まっていると click の時刻が追いつかないので、進めておく
	vi.advanceTimersByTime(50);
}

const nav = () => host.querySelector('nav')!;
const dots = () => [...nav().querySelectorAll<HTMLButtonElement>('button')];
/** PointerEvent は jsdom にないので、同じ名前の MouseEvent で代える */
const fire = (el: Element, type: string, init: MouseEventInit = {}) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));

beforeEach(() => {
	vi.useFakeTimers();
	events.length = 0;
	pressed.length = 0;
	state.names = ['書斎', '焚き火', 'ホーム'];
	state.icons = { 1: 'campfire' };
	state.current = 1;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.useRealTimers();
});

describe('VPageDots', () => {
	test('名前の数だけ点が並び、nav の aria-label は「ページ」', () => {
		mount();
		expect(nav().className).toContain('page-dots');
		expect(nav().getAttribute('aria-label')).toBe('ページ');
		expect(dots().map(b => b.getAttribute('aria-label'))).toEqual(['書斎', '焚き火', 'ホーム']);
		expect(dots().map(b => b.title)).toEqual(['書斎', '焚き火', 'ホーム']);
		expect(dots().every(b => b.type === 'button' && b.className.includes('page-dot'))).toBe(true);
	});

	test('絵の点は page-dot icon と ti ti-<名前>（aria-hidden）、丸の点には絵がない', () => {
		mount();
		expect(dots()[1].classList.contains('icon')).toBe(true);
		expect(dots()[1].classList.contains('page-dot')).toBe(true);
		const i = dots()[1].querySelector('i')!;
		expect(i.className).toBe('ti ti-campfire');
		expect(i.getAttribute('aria-hidden')).toBe('true');
		expect(dots()[0].classList.contains('icon')).toBe(false);
		expect(dots()[0].querySelector('i')).toBeNull();
	});

	test('今の点は on と aria-current="page"、ほかは aria-current="false"', async () => {
		mount();
		expect(dots().map(b => b.getAttribute('aria-current'))).toEqual(['false', 'page', 'false']);
		expect(dots().map(b => b.classList.contains('on'))).toEqual([false, true, false]);
		state.current = 2;
		await nextTick();
		expect(dots().map(b => b.getAttribute('aria-current'))).toEqual(['false', 'false', 'page']);
		expect(dots().map(b => b.classList.contains('on'))).toEqual([false, false, true]);
	});

	test('押すと pick(番号)', () => {
		mount();
		dots()[2].click();
		expect(events).toEqual(['pick:2']);
	});

	test('点が 1 つ以下なら隠す', async () => {
		mount();
		expect(nav().hidden).toBe(false);
		state.names = ['焚き火'];
		await nextTick();
		expect(nav().hidden).toBe(true);
		state.names = [];
		await nextTick();
		expect(nav().hidden).toBe(true);
		state.names = ['a', 'b'];
		await nextTick();
		expect(nav().hidden).toBe(false);
	});

	test('500ms 押し続けると ringEdit（押した点を渡す。閉じたらそこへフォーカスを返す）。そのあとの click は 1 回だけ捨てる', () => {
		mount();
		// 絵の点（焚き火）の絵の上を押しても、渡すのは点のボタン
		fire(dots()[1].querySelector('i')!, 'pointerdown', { clientX: 10, clientY: 10 });
		vi.advanceTimersByTime(499);
		expect(events).toEqual([]);
		vi.advanceTimersByTime(1);
		expect(events).toEqual(['ringEdit']);
		expect(pressed).toEqual([dots()[1]]);
		events.length = 0;
		fire(dots()[1], 'pointerup');
		dots()[1].click();
		fire(dots()[0], 'pointerdown', { clientX: 10, clientY: 10 });
		vi.advanceTimersByTime(500);
		expect(events).toEqual(['ringEdit']);
		fire(dots()[0], 'pointerup');
		dots()[0].click();
		expect(events).toEqual(['ringEdit']);
		dots()[0].click();
		expect(events).toEqual(['ringEdit', 'pick:0']);
	});

	test('8px 以上動くと長押しをやめる（7px なら続く）', () => {
		mount();
		fire(dots()[0], 'pointerdown', { clientX: 10, clientY: 10 });
		fire(dots()[0], 'pointermove', { clientX: 17, clientY: 10 });
		vi.advanceTimersByTime(500);
		expect(events).toEqual(['ringEdit']);
		events.length = 0;
		fire(dots()[0], 'pointerdown', { clientX: 10, clientY: 10 });
		fire(dots()[0], 'pointermove', { clientX: 18, clientY: 10 });
		vi.advanceTimersByTime(500);
		expect(events).toEqual([]);
	});

	test('離したら長押しにならない。右の押し（button≠0）も見ない', () => {
		mount();
		fire(dots()[0], 'pointerdown', { clientX: 1, clientY: 1 });
		fire(dots()[0], 'pointerup');
		vi.advanceTimersByTime(600);
		fire(dots()[0], 'pointerdown', { button: 2 });
		vi.advanceTimersByTime(600);
		expect(events).toEqual([]);
	});

	test('点の上の右クリックのメニューは出さない', () => {
		mount();
		const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
		dots()[0].dispatchEvent(ev);
		expect(ev.defaultPrevented).toBe(true);
	});

	test('組み直してもフォーカスは同じ番号の点に残る（減ったら最後の点）', async () => {
		mount();
		dots()[1].focus();
		state.names = ['書斎', '焚き火！', 'ホーム'];
		await nextTick();
		expect(window.document.activeElement).toBe(dots()[1]);
		state.names = ['書斎', 'x'];
		state.icons = {};
		await nextTick();
		expect(window.document.activeElement).toBe(dots()[1]);
		dots()[1].focus();
		state.names = ['y', 'z', 'w', 'v'];
		await nextTick();
		expect(window.document.activeElement).toBe(dots()[1]);
	});
});
