/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { whenNearViewport } from './near-viewport.js';

type Observer = { options?: IntersectionObserverInit; observed: Set<Element>; observeCalls: number; disconnected: boolean; notify: (target: Element, isIntersecting: boolean) => void };
let observers: Observer[];
const live = () => observers.filter(observer => !observer.disconnected);

beforeEach(() => {
	observers = [];
	vi.stubGlobal('IntersectionObserver', class {
		private readonly state: Observer;
		constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
			this.state = {
				options, observed: new Set(), observeCalls: 0, disconnected: false,
				notify: (target, isIntersecting) => callback([{ target, isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver),
			};
			observers.push(this.state);
		}
		observe(target: Element) { this.state.observed.add(target); this.state.observeCalls++; }
		unobserve(target: Element) { this.state.observed.delete(target); }
		disconnect() { this.state.disconnected = true; this.state.observed.clear(); }
	});
});

const cleanups: (() => void)[] = [];
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	window.document.body.replaceChildren();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function build(html: string) {
	const scroller = window.document.createElement('div');
	scroller.style.overflowY = 'auto';
	scroller.innerHTML = html;
	window.document.body.append(scroller);
	return { scroller, get: (selector: string) => scroller.querySelector(selector)! };
}

function watch(el: Element) {
	const fn = vi.fn();
	const stop = whenNearViewport(el, fn);
	cleanups.push(stop);
	return { fn, stop };
}

describe('画面に近づくのを待つ', () => {
	test('見えている物は最初の知らせで呼び、置いた直後には style を読まない', () => {
		const style = vi.spyOn(window, 'getComputedStyle');
		const { get } = build('<i></i>');
		const { fn } = watch(get('i'));
		expect(style).not.toHaveBeenCalled();
		expect(fn).not.toHaveBeenCalled();
		observers[0].notify(get('i'), true);
		expect(fn).toHaveBeenCalledTimes(1);
		expect(live()).toHaveLength(0);
	});

	test('見えていない物は、スクロールする要素を root にして手前から見張り、1 回だけ呼ぶ', () => {
		const { scroller, get } = build('<i></i>');
		const { fn } = watch(get('i'));
		observers[0].notify(get('i'), false);
		expect(observers[1].options).toEqual({ root: scroller, rootMargin: '200% 100%' });
		observers[1].notify(get('i'), false);
		expect(fn).not.toHaveBeenCalled();
		observers[1].notify(get('i'), true);
		expect(fn).toHaveBeenCalledTimes(1);
		expect(live()).toHaveLength(0);
	});

	test('別の入れ物へ移されて手前の知らせが来なくても、見えれば呼ぶ', () => {
		const { get } = build('<i></i>');
		const { fn } = watch(get('i'));
		observers[0].notify(get('i'), false);
		observers[0].notify(get('i'), true);
		expect(fn).toHaveBeenCalledTimes(1);
		expect(live()).toHaveLength(0);
	});

	test('見張りは画像の数によらず 2 つで、最後の 1 つが外れたら片付ける', () => {
		const { get, scroller } = build(Array.from({ length: 20 }, (_, i) => `<i id="n${i}"></i>`).join(''));
		const items = [...scroller.querySelectorAll('i')].map(el => ({ el, ...watch(el) }));
		for (const { el } of items) observers[0].notify(el, false);
		expect(observers).toHaveLength(2);
		items.slice(1).forEach(item => item.stop());
		expect(live()).toHaveLength(2);
		items[0].stop();
		expect(live()).toHaveLength(0);
		expect(items.some(item => item.fn.mock.calls.length > 0)).toBe(false);
		expect(get('i')).toBeTruthy();
	});

	test('描画を省く入れ物の中では、いちばん外の入れ物を見張る。あとから加わった画像にも知らせが来る', () => {
		const { get } = build('<article data-image-host><div data-image-host><i></i><b></b></div></article>');
		const first = watch(get('i'));
		expect([...observers[0].observed]).toEqual([get('article')]);
		observers[0].notify(get('article'), false);
		const calls = observers[0].observeCalls;
		const second = watch(get('b'));
		expect(observers[0].observeCalls).toBe(calls + 1);
		observers[0].notify(get('article'), false);
		observers[1].notify(get('article'), true);
		expect(first.fn).toHaveBeenCalledTimes(1);
		expect(second.fn).toHaveBeenCalledTimes(1);
	});

	test('IntersectionObserver が無ければ、待たずに呼ぶ', () => {
		vi.stubGlobal('IntersectionObserver', undefined);
		const { get } = build('<i></i>');
		expect(watch(get('i')).fn).toHaveBeenCalledTimes(1);
	});
});
