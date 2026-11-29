/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test } from 'vitest';
import { attachKeyboardPanGuard } from './keyboard-pan-guard.js';

const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 };
const ANDROID = { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', maxTouchPoints: 5 };
const PC = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', maxTouchPoints: 0 };

const cleanup: (() => void)[] = [];
afterEach(() => { cleanup.splice(0).forEach(run => run()); });

function touch(target: Element, type: string, points: { x: number; y: number }[]): Event {
	const ev = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperty(ev, 'touches', { value: points.map(p => ({ clientX: p.x, clientY: p.y })) });
	target.dispatchEvent(ev);
	return ev;
}

/** 指を (x, y0) から (x, y1) へなぞる。最後の touchmove が止められたかを返す */
function drag(target: Element, y0: number, y1: number, fingers = 1): boolean {
	const at = (y: number) => Array.from({ length: fingers }, (_, i) => ({ x: 100 + i * 40, y }));
	touch(target, 'touchstart', at(y0));
	const ev = touch(target, 'touchmove', at(y1));
	touch(target, 'touchend', []);
	return ev.defaultPrevented;
}

function scroller(opts: { scrollHeight: number; clientHeight: number; scrollTop: number }): HTMLElement {
	const el = window.document.createElement('div');
	el.style.overflowY = 'auto';
	Object.defineProperty(el, 'scrollHeight', { value: opts.scrollHeight, configurable: true });
	Object.defineProperty(el, 'clientHeight', { value: opts.clientHeight, configurable: true });
	el.scrollTop = opts.scrollTop;
	Object.defineProperty(el, 'scrollTop', { value: opts.scrollTop, configurable: true, writable: true });
	return el;
}

function setup(device = IPHONE) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const detach = attachKeyboardPanGuard(device);
	cleanup.push(() => { detach(); root.remove(); });
	return { root, detach };
}

describe('attachKeyboardPanGuard', () => {
	test('iPhone：スクロールできない所（ボタンの帯など）のなぞりは文書へ抜けないよう止める', () => {
		const { root } = setup();
		const toolbar = window.document.createElement('div');
		toolbar.append(window.document.createElement('button'));
		root.append(toolbar);
		expect(drag(toolbar.querySelector('button')!, 300, 340)).toBe(true);
		expect(drag(toolbar, 300, 260)).toBe(true);
	});

	test('スクロールできる一覧の中は止めない。ただし端でさらに引っぱる向きは止める（文書へ抜けない）', () => {
		const { root } = setup();
		const list = scroller({ scrollHeight: 400, clientHeight: 100, scrollTop: 0 });
		const chip = window.document.createElement('button');
		list.append(chip);
		root.append(list);
		// いちばん上で、指を上へ＝中身を下へ送る：スクロールできる
		expect(drag(chip, 300, 260)).toBe(false);
		// いちばん上で、指を下へ＝これ以上戻れない：文書へ抜けるので止める
		expect(drag(chip, 300, 340)).toBe(true);
		list.scrollTop = 50;
		expect(drag(chip, 300, 340)).toBe(false);
	});

	test('中身が収まっていてスクロールしない一覧（overflow: auto でも）は止める', () => {
		const { root } = setup();
		const list = scroller({ scrollHeight: 100, clientHeight: 100, scrollTop: 0 });
		root.append(list);
		expect(drag(list, 300, 260)).toBe(true);
	});

	test('内側が端でも、外側がスクロールできれば止めない', () => {
		const { root } = setup();
		const outer = scroller({ scrollHeight: 900, clientHeight: 500, scrollTop: 100 });
		const inner = scroller({ scrollHeight: 400, clientHeight: 100, scrollTop: 0 });
		outer.append(inner);
		root.append(outer);
		expect(drag(inner, 300, 340)).toBe(false);
	});

	test('入力欄の上は止めない（文字の選択やカーソル移動の指の動きを壊さない）', () => {
		const { root } = setup();
		const textarea = window.document.createElement('textarea');
		root.append(textarea);
		expect(drag(textarea, 300, 340)).toBe(false);
	});

	test('2本指（拡大）は止めない', () => {
		const { root } = setup();
		const toolbar = window.document.createElement('div');
		root.append(toolbar);
		expect(drag(toolbar, 300, 340, 2)).toBe(false);
	});

	test('外したら止めない', () => {
		const { root, detach } = setup();
		const toolbar = window.document.createElement('div');
		root.append(toolbar);
		detach();
		expect(drag(toolbar, 300, 340)).toBe(false);
	});

	test('Android でも同じく止める（2026-11-29 利用者の指示）', () => {
		const { root } = setup(ANDROID);
		const toolbar = window.document.createElement('div');
		root.append(toolbar);
		expect(drag(toolbar, 300, 340)).toBe(true);
	});

	test('PC では何もしない', () => {
		const { root } = setup(PC);
		const toolbar = window.document.createElement('div');
		root.append(toolbar);
		expect(drag(toolbar, 300, 340)).toBe(false);
	});
});
