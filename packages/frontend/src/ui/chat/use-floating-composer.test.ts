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
	vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 54, 390, 790));
	Object.defineProperty(dock, 'offsetHeight', { value: 172 });
	const resize = (height: number, offsetTop = 0, scale = 1) => {
		Object.assign(viewport, { height, offsetTop, scale });
		viewport.dispatchEvent(new Event('resize'));
		frame?.(0);
	};
	const read = (key: string) => host.style.getPropertyValue('--chat-' + key);
	app.mount(window.document.createElement('div'));
	cleanups.push(() => { app.unmount(); host.remove(); });
	await nextTick();
	return { host, dock, field, read, resize, pinned, end };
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
});
