/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref, shallowRef } from 'vue';
import { useFloatingComposer } from './use-floating-composer.js';

const cleanups: (() => void)[] = [];
afterEach(() => {
	while (cleanups.length) cleanups.pop()?.();
	vi.unstubAllGlobals();
});

async function mount() {
	const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
	let frame: FrameRequestCallback | undefined;
	vi.stubGlobal('visualViewport', viewport);
	vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
		frame = run;
		return 1;
	});
	vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined; });
	vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
	const host = window.document.createElement('section');
	const dock = window.document.createElement('div');
	const field = window.document.createElement('textarea');
	dock.append(field);
	host.append(dock);
	window.document.body.append(host);
	const pinned = ref(true);
	const end = vi.fn();
	const app = createApp({
		setup() {
			useFloatingComposer(shallowRef(host), shallowRef(dock), () => pinned.value, end);
			return () => h('div');
		},
	});
	Object.defineProperty(dock, 'offsetHeight', { value: 172 });
	let bounds = new DOMRect(0, 54, 390, 790);
	vi.spyOn(host, 'getBoundingClientRect').mockImplementation(() => bounds);
	const move = (top: number) => { bounds = new DOMRect(0, top, 390, 790); };
	const tick = () => frame?.(0);
	const resize = (height: number, offsetTop = 0, scale = 1) => {
		Object.assign(viewport, { height, offsetTop, scale });
		viewport.dispatchEvent(new Event('resize'));
		frame?.(0);
	};
	const read = (key: string) => host.style.getPropertyValue('--chat-' + key);
	app.mount(window.document.createElement('div'));
	cleanups.push(() => { app.unmount(); host.remove(); });
	await nextTick();
	return { host, dock, field, read, resize, pinned, end, move, tick, viewport };
}

describe('浮かせた投稿欄とソフトウェアキーボード', () => {
	it('キーボードで隠れた分だけ持ち上げ、OSによるスクロールを二重に引かない', async () => {
		const { read, resize, end } = await mount();
		resize(412);
		expect(read('keyboard')).toBe('432px');
		expect(read('dock')).toBe('172px');
		expect(read('dock-limit')).toBe('350px');
		resize(412, 180);
		expect(read('keyboard')).toBe('252px');
		expect(read('dock-limit')).toBe('404px');
		resize(412, 0, 2);
		expect(read('keyboard')).toBe('0px');
		resize(844);
		expect(read('keyboard')).toBe('0px');
		expect(end).toHaveBeenCalledTimes(4);
	});
	it('読み返し位置を維持し、長い引用でも入力中の欄だけを表示範囲へ戻す', async () => {
		const { field, dock, pinned, resize, end } = await mount();
		pinned.value = false;
		Object.defineProperty(dock, 'scrollHeight', { value: 310 });
		vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 240, 390, 172));
		vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 390, 320, 60));
		field.focus();
		resize(412);
		expect(dock.scrollTop).toBe(38);
		expect(end).not.toHaveBeenCalled();
	});
	it('OS がページごと送っても、投稿欄を途中の高さに残さない', async () => {
		const { read, resize, move, tick } = await mount();
		resize(412);
		expect(read('keyboard')).toBe('432px');
		// visualViewport の通知はなく、window の scroll だけが届く場合。
		move(-246);
		window.dispatchEvent(new Event('scroll'));
		tick();
		expect(read('keyboard')).toBe('132px');
	});
	it('通知が来ない端末でも、入力している間は位置のずれを直し、離れたら見張りをやめる', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		try {
			const { read, resize, field, move, tick, end, viewport } = await mount();
			field.focus();
			resize(412);
			const calls = end.mock.calls.length;
			viewport.offsetTop = 100;
			vi.advanceTimersByTime(250);
			tick();
			expect(read('keyboard')).toBe('332px');
			expect(end.mock.calls.length).toBe(calls + 1);
			// 動きがなければ、読んでいる位置にも触らない。
			vi.advanceTimersByTime(250);
			tick();
			expect(end.mock.calls.length).toBe(calls + 1);
			field.blur();
			tick();
			move(20);
			vi.advanceTimersByTime(1000);
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});
	it('画面を拡大していても、キーボードの上に投稿欄を出す', async () => {
		vi.spyOn(window.document.documentElement, 'clientHeight', 'get').mockReturnValue(844);
		const { read, resize } = await mount();
		resize(412 / 1.2, 0, 1.2);
		expect(read('keyboard')).toBe('432px');
		resize(844 / 1.2, 0, 1.2);
		expect(read('keyboard')).toBe('0px');
		vi.restoreAllMocks();
	});
});
