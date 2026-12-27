/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, withDirectives } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { appearDirective, recheckAppear } from './appear.js';

type Observer = { options?: IntersectionObserverInit; observed: Element[]; disconnected: boolean; notify: (isIntersecting: boolean) => void };
let observers: Observer[];
const cleanups: (() => void)[] = [];

beforeEach(() => {
	vi.useFakeTimers();
	observers = [];
	vi.stubGlobal('IntersectionObserver', class {
		private readonly state: Observer;
		constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
			this.state = { options, observed: [], disconnected: false, notify: isIntersecting => callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver) };
			observers.push(this.state);
		}
		observe(target: Element) { this.state.observed.push(target); }
		unobserve(target: Element) { this.state.observed = this.state.observed.filter(item => item !== target); }
		disconnect() { this.state.disconnected = true; this.state.observed = []; }
	});
});

afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function mount(arg?: 'ahead') {
	const fn = vi.fn();
	const scroller = window.document.createElement('div');
	scroller.style.overflowY = 'auto';
	window.document.body.append(scroller);
	const app = createApp({ render: () => withDirectives(h('button'), [[appearDirective, fn, arg as string]]) });
	app.mount(scroller);
	let mounted = true;
	const unmount = () => {
		if (mounted) app.unmount();
		mounted = false;
		scroller.remove();
	};
	cleanups.push(unmount);
	return { fn, scroller, button: scroller.querySelector('button')!, unmount };
}

describe('v-appear', () => {
	test('引数が無ければ今までどおり、見えてから呼ぶ。スクロールしても見張り方は変わらない', () => {
		const { fn, scroller, button } = mount();
		scroller.dispatchEvent(new Event('scroll'));
		expect(observers).toHaveLength(1);
		expect(observers[0].options).toBeUndefined();
		observers[0].notify(false);
		expect(fn).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1001);
		observers[0].notify(true);
		expect(fn).toHaveBeenCalledTimes(1);
		const observe = observers[0].observed;
		recheckAppear(button);
		expect(observers[0].observed).toBe(observe);
	});

	test('ahead は、置いた直後にはスクロールする親を探さず、最初の知らせで 1 回だけ探す', () => {
		const style = vi.spyOn(window, 'getComputedStyle');
		mount('ahead');
		expect(style).not.toHaveBeenCalled();
		observers[0].notify(false);
		const reads = style.mock.calls.length;
		expect(reads).toBeGreaterThan(0);
		observers[0].notify(false);
		expect(style).toHaveBeenCalledTimes(reads);
		style.mockRestore();
	});

	test('ahead は、最初のスクロールのあとだけ 1 画面ぶん手前から見張る', () => {
		const { fn, scroller, button } = mount('ahead');
		observers[0].notify(false);
		expect(observers).toHaveLength(1);
		expect(observers[0].options).toBeUndefined();
		scroller.dispatchEvent(new Event('scroll'));
		scroller.dispatchEvent(new Event('scroll'));
		expect(observers).toHaveLength(2);
		expect(observers[0].disconnected).toBe(true);
		expect(observers[1].options).toEqual({ root: scroller, rootMargin: '0px 0px 100% 0px' });
		expect(observers[1].observed).toEqual([button]);
		// 最初の知らせから 1 秒は間引かれる
		vi.advanceTimersByTime(1001);
		observers[1].notify(true);
		expect(fn).toHaveBeenCalledTimes(1);
	});

	test('続きを足したあとの見直しは、手前から見張っているときだけ見張り直す', () => {
		const { scroller, button } = mount('ahead');
		observers[0].notify(false);
		const before = observers[0].observed;
		recheckAppear(button);
		expect(observers[0].observed).toBe(before);
		scroller.dispatchEvent(new Event('scroll'));
		const after = observers[1].observed;
		recheckAppear(button);
		expect(observers[1].observed).toEqual([button]);
		expect(observers[1].observed).not.toBe(after);
	});

	test('外れたあとは、スクロールしても見張り直しても何も作らない', () => {
		const { scroller, button, unmount } = mount('ahead');
		observers[0].notify(false);
		unmount();
		scroller.dispatchEvent(new Event('scroll'));
		recheckAppear(button);
		expect(observers).toHaveLength(1);
		expect(observers[0].disconnected).toBe(true);
	});
});
