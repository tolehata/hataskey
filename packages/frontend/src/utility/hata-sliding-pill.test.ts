/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createHataSlidingPill, HATA_SLIDING_PILL_EASING, HATA_SLIDING_PILL_MS, hataSlidingPillEase } from './hata-sliding-pill.js';

type Box = { x: number; y: number; w: number; h: number };

// happy-dom は配置を計算しないので、offset* をここで決めた箱から返す
const boxes = new WeakMap<Element, Box>();
const offsetKeys = { offsetLeft: 'x', offsetTop: 'y', offsetWidth: 'w', offsetHeight: 'h' } as const;
const originals = new Map<string, PropertyDescriptor | undefined>();
const cleanups: Array<() => void> = [];

beforeEach(() => {
	for (const [prop, key] of Object.entries(offsetKeys)) {
		originals.set(prop, Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop));
		Object.defineProperty(HTMLElement.prototype, prop, {
			configurable: true,
			get(this: HTMLElement) { return boxes.get(this)?.[key] ?? 0; },
		});
	}
	vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	for (const [prop, descriptor] of originals) {
		if (descriptor) Object.defineProperty(HTMLElement.prototype, prop, descriptor);
		else Reflect.deleteProperty(HTMLElement.prototype, prop);
	}
	originals.clear();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

/** 4px の余白と 4px の間を空けて、左から並べる（選んだタブは字の分だけ広い） */
function setup(count: number, options: { motion?: boolean } = {}) {
	const nav = window.document.createElement('nav');
	const indicator = window.document.createElement('span');
	nav.append(indicator);
	const items = Array.from({ length: count }, () => {
		const button = window.document.createElement('button');
		nav.append(button);
		return button;
	});
	window.document.body.append(nav);
	const state = { motion: options.motion ?? true };
	const pill = createHataSlidingPill({ container: () => nav, indicator: () => indicator, motion: () => state.motion });
	cleanups.push(() => { pill.dispose(); nav.remove(); });

	function layout(widths: number[]) {
		let x = 4;
		items.forEach((item, index) => {
			boxes.set(item, { x, y: 4, w: widths[index], h: 30 });
			x += widths[index] + 4;
		});
	}

	function select(index: number, widths: number[] = items.map((_, i) => i === index ? 100 : 38)) {
		items.forEach((item, i) => {
			if (i === index) item.setAttribute('aria-current', 'page');
			else item.removeAttribute('aria-current');
		});
		layout(widths);
	}

	function box() {
		const match = /^translate\((-?[\d.]+)px, (-?[\d.]+)px\)$/.exec(indicator.style.transform);
		if (!match) return null;
		return { x: Number(match[1]), y: Number(match[2]), w: parseFloat(indicator.style.width), h: parseFloat(indicator.style.height) };
	}

	const cover = () => items.map(item => Number(item.style.getPropertyValue('--hata-pill-cover') || 'NaN'));
	return { nav, indicator, items, pill, state, layout, select, box, cover };
}

test('the first placement puts the pill on the selected tab without sliding', () => {
	const tabs = setup(3);
	tabs.select(0);
	tabs.pill.sync(true);
	expect(tabs.box()).toEqual({ x: 4, y: 4, w: 100, h: 30 });
	expect(tabs.cover()).toEqual([1, 0, 0]);
	expect(tabs.pill.ready.value).toBe(true);
	expect(vi.getTimerCount()).toBe(0);
});

test('choosing another tab slides the pill from the old tab to the new one and lands on it exactly', () => {
	const tabs = setup(3);
	tabs.select(0);
	tabs.pill.sync(false);
	// 新しいタブの字はまだ開ききっていない（幅が開く途中）
	tabs.select(2, [38, 38, 60]);
	tabs.pill.sync(true);
	expect(tabs.box()).toEqual({ x: 4, y: 4, w: 100, h: 30 });

	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS / 2);
	const middle = tabs.box()!;
	expect(middle.x).toBeGreaterThan(4);
	expect(middle.x).toBeLessThan(88);
	expect(middle.w).toBeLessThan(100);
	expect(middle.w).toBeGreaterThan(38);
	const [oldCover, , newCover] = tabs.cover();
	expect(oldCover).toBeLessThan(1);
	expect(newCover).toBeGreaterThan(0);

	// 字が開ききった幅に、終わりの時点でぴったり合う
	tabs.select(2);
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS);
	expect(tabs.box()).toEqual({ x: 88, y: 4, w: 100, h: 30 });
	expect(tabs.cover()).toEqual([0, 0, 1]);
	expect(vi.getTimerCount()).toBe(0);
});

test('switching again mid-slide continues from where the pill is now', () => {
	const tabs = setup(3);
	tabs.select(0);
	tabs.pill.sync(false);
	tabs.select(2);
	tabs.pill.sync(true);
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS / 2);
	const middle = tabs.box();

	tabs.select(1);
	tabs.pill.sync(true);
	expect(tabs.box()).toEqual(middle);
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS + 50);
	expect(tabs.box()).toEqual({ x: 46, y: 4, w: 100, h: 30 });
});

test('with reduced motion the pill jumps to the new tab at once', () => {
	const tabs = setup(3, { motion: false });
	tabs.select(0);
	tabs.pill.sync(false);
	tabs.select(2);
	tabs.pill.sync(true);
	expect(tabs.box()).toEqual({ x: 88, y: 4, w: 100, h: 30 });
	expect(tabs.cover()).toEqual([0, 0, 1]);
	expect(vi.getTimerCount()).toBe(0);
});

test('while the tabs are hidden (no size) the pill is not drawn and not marked ready', () => {
	const tabs = setup(3);
	tabs.select(0, [0, 0, 0]);
	tabs.pill.sync(true);
	expect(tabs.box()).toBeNull();
	expect(tabs.pill.ready.value).toBe(false);
});

test('a resize while resting moves the pill with the tab, but does not cut a slide short', () => {
	const observers: Array<{ callback: () => void; targets: Element[] }> = [];
	vi.stubGlobal('ResizeObserver', class {
		targets: Element[] = [];
		constructor(public callback: () => void) { observers.push(this); }
		observe(target: Element) { if (!this.targets.includes(target)) this.targets.push(target); }
		disconnect() { this.targets = []; }
	});
	const tabs = setup(3);
	tabs.select(0);
	tabs.pill.start();
	expect(tabs.box()).toEqual({ x: 4, y: 4, w: 100, h: 30 });
	expect(observers[0].targets).toEqual(expect.arrayContaining([tabs.nav, ...tabs.items]));

	// 字の幅が変わった（文字の読み込み・画面の幅の変化）
	tabs.select(0, [120, 38, 38]);
	observers[0].callback();
	expect(tabs.box()).toEqual({ x: 4, y: 4, w: 120, h: 30 });

	tabs.select(2);
	tabs.pill.sync(true);
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS / 4);
	const sliding = tabs.box();
	observers[0].callback();
	expect(tabs.box()).toEqual(sliding);

	tabs.pill.dispose();
	expect(observers[0].targets).toEqual([]);
});

test('the slide uses one calm ease-out that starts at 0 and ends at 1', () => {
	expect(HATA_SLIDING_PILL_EASING).toBe('cubic-bezier(0.2, 0, 0, 1)');
	expect(HATA_SLIDING_PILL_MS).toBeGreaterThanOrEqual(200);
	expect(HATA_SLIDING_PILL_MS).toBeLessThanOrEqual(400);
	expect(hataSlidingPillEase(0)).toBe(0);
	expect(hataSlidingPillEase(1)).toBe(1);
	const samples = Array.from({ length: 21 }, (_, i) => hataSlidingPillEase(i / 20));
	for (let i = 1; i < samples.length; i++) expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1]);
	// 跳ねない（1 を越えない）、終わりはゆっくり
	expect(Math.max(...samples)).toBeLessThanOrEqual(1);
	expect(hataSlidingPillEase(0.75)).toBeGreaterThan(0.9);
	expect(hataSlidingPillEase(0.1)).toBeLessThan(0.2);
});

/** getBoundingClientRect を決めた値にする（happy-dom は全部 0 を返す） */
function stubRect(el: Element, rect: { left: number; top: number; width: number; height: number }) {
	el.getBoundingClientRect = () => ({ ...rect, x: rect.left, y: rect.top, right: rect.left + rect.width, bottom: rect.top + rect.height, toJSON: () => rect }) as DOMRect;
}

test('when the tabs are not transformed, the pill lines up to the fraction of a pixel', () => {
	const tabs = setup(3);
	tabs.select(2, [38, 38, 116]);
	boxes.set(tabs.nav, { x: 0, y: 0, w: 210, h: 37 });
	stubRect(tabs.nav, { left: 20, top: 10, width: 209.6, height: 36.5 });
	stubRect(tabs.items[0], { left: 24, top: 14, width: 38, height: 29.5 });
	stubRect(tabs.items[1], { left: 66.2, top: 14, width: 37.9, height: 29.5 });
	stubRect(tabs.items[2], { left: 108.3, top: 14, width: 115.8, height: 29.5 });
	tabs.nav.scrollLeft = 0;
	tabs.pill.sync(false);
	expect(tabs.box()).toEqual({ x: 88.3, y: 4, w: 115.8, h: 29.5 });
	// 重なりも同じ小数の位置で測るので、止まったとき選んだタブはちょうど 1（字の色が塗りの上の色になりきる）
	expect(tabs.cover()).toEqual([0, 0, 1]);
});

test('inside a transformed panel (Hataskey UI V), the pill uses the untransformed layout instead', () => {
	const tabs = setup(3);
	tabs.select(2, [38, 38, 100]);
	boxes.set(tabs.nav, { x: 0, y: 0, w: 194, h: 38 });
	// 板が半分の大きさに見えている
	stubRect(tabs.nav, { left: 20, top: 10, width: 97, height: 19 });
	stubRect(tabs.items[2], { left: 64, top: 12, width: 50, height: 15 });
	tabs.pill.sync(false);
	expect(tabs.box()).toEqual({ x: 88, y: 4, w: 100, h: 30 });
});

test('the selected tab can be told by a class instead of aria-current', () => {
	const nav = window.document.createElement('nav');
	const indicator = window.document.createElement('span');
	nav.append(indicator);
	const items = [0, 1, 2].map(i => {
		const button = window.document.createElement('button');
		boxes.set(button, { x: 4 + i * 64, y: 4, w: 60, h: 30 });
		nav.append(button);
		return button;
	});
	window.document.body.append(nav);
	items[1].classList.add('on');
	const pill = createHataSlidingPill({ container: () => nav, indicator: () => indicator, motion: () => false, isActive: el => el.classList.contains('on') });
	cleanups.push(() => { pill.dispose(); nav.remove(); });
	pill.sync(false);
	expect(indicator.style.transform).toBe('translate(68px, 4px)');
	expect(indicator.style.width).toBe('60px');
});

test('狭いピルケースでは、展開したラベルが収まる分だけ横に移動する', () => {
	const { nav, pill, select } = setup(5, { motion: false });
	Object.defineProperties(nav, { clientWidth: { value: 170 }, scrollWidth: { value: 276 } });
	select(0);
	pill.start();
	expect(nav.scrollLeft).toBe(0);
	select(4);
	pill.sync(true);
	expect(nav.scrollLeft).toBe(106);
	select(3);
	pill.sync(true);
	expect(nav.scrollLeft).toBe(106);
	select(0);
	pill.sync(true);
	expect(nav.scrollLeft).toBe(0);
});
