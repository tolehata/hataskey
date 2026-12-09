/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ガラスの板を置いてよい上と下の端（モック src/main.js の measurePageRoom）。値と式はモックのまま：
// 上は左上のカプセル（#v-chrome > .lc-cap）の top＋52＋12（カプセルがなければ 0）、下はページの点（#v-chrome > .page-dots）の offsetTop−8（点が出ていなければ窓の高さ）。

import { afterEach, describe, expect, test } from 'vitest';
import { CLOSE_BELOW_WIDTH, CLOSE_ROOM, measurePageRoom } from './page-room.js';

/** #v-chrome の写し。cap・dots の top と offsetTop・offsetHeight は与えた値（happy-dom は並べないので、測った値の代わりに置く） */
function chromeWith({ capTop, dotsTop, dotsHeight = 26, cap = true, dots = true }: { capTop?: string; dotsTop?: number; dotsHeight?: number; cap?: boolean; dots?: boolean }) {
	const root = window.document.createElement('div');
	root.id = 'v-chrome';
	if (cap) {
		const el = window.document.createElement('div');
		el.className = 'top-left lc-cap';
		if (capTop != null) el.style.top = capTop;
		root.append(el);
	}
	if (dots) {
		const el = window.document.createElement('nav');
		el.className = 'page-dots';
		Object.defineProperty(el, 'offsetTop', { configurable: true, get: () => dotsTop ?? 0 });
		Object.defineProperty(el, 'offsetHeight', { configurable: true, get: () => (el.hidden ? 0 : dotsHeight) });
		root.append(el);
	}
	window.document.body.append(root);
	return root;
}

/** その class の要素（なければ落ちる） */
function pick(root: ParentNode, sel: string): HTMLElement {
	const el = root.querySelector<HTMLElement>(sel);
	if (!el) throw new Error(`見つからない: ${sel}`);
	return el;
}

const win = (innerHeight: number) => ({ innerHeight, getComputedStyle: (el: Element) => window.getComputedStyle(el) });

afterEach(() => {
	window.document.body.replaceChildren();
});

describe('measurePageRoom（板を置いてよい上と下の端）', () => {
	test('上は左上のカプセルの top＋52＋12、下はページの点の offsetTop−8', () => {
		// 1440×900（カプセルの top は max(16px, 安全域)−5px）
		expect(measurePageRoom(chromeWith({ capTop: '11px', dotsTop: 864 }), win(900))).toEqual({ top: 75, bottom: 856 });
		// 縦長（390×844。安全域の上 47px・下 34px）
		expect(measurePageRoom(chromeWith({ capTop: '42px', dotsTop: 784 }), win(844))).toEqual({ top: 106, bottom: 776 });
	});

	test('ページの点が出ていない（点が 1 つ以下で hidden・点がない）なら、下は窓の高さ', () => {
		const root = chromeWith({ capTop: '11px', dotsTop: 864 });
		pick(root, '.page-dots').hidden = true;
		expect(measurePageRoom(root, win(900))).toEqual({ top: 75, bottom: 900 });
		expect(measurePageRoom(chromeWith({ capTop: '11px', dots: false }), win(900))).toEqual({ top: 75, bottom: 900 });
	});

	test('左上のカプセルがなければ上は 0。top が読めなければ 0 として＋52＋12', () => {
		expect(measurePageRoom(chromeWith({ cap: false, dotsTop: 864 }), win(900))).toEqual({ top: 0, bottom: 856 });
		expect(measurePageRoom(chromeWith({ dotsTop: 864 }), win(900))).toEqual({ top: 64, bottom: 856 });
	});

	test('まわりの層がまだない（null）なら、上は 0・下は窓の高さ', () => {
		expect(measurePageRoom(null, win(900))).toEqual({ top: 0, bottom: 900 });
	});

	test('#v-chrome の直下の部品だけを測る（板の中などにある同じ名前の要素は見ない）', () => {
		const root = chromeWith({ cap: false, dots: false });
		const inner = window.document.createElement('div');
		inner.innerHTML = '<div class="lc-cap" style="top: 30px"></div><nav class="page-dots"></nav>';
		const innerDots = pick(inner, '.page-dots');
		Object.defineProperty(innerDots, 'offsetTop', { configurable: true, get: () => 500 });
		Object.defineProperty(innerDots, 'offsetHeight', { configurable: true, get: () => 26 });
		root.append(inner);
		expect(measurePageRoom(root, win(900))).toEqual({ top: 0, bottom: 900 });
	});

	describe('臨時のページ（× を板の外に置く場所。利用者の頼み）', () => {
		const winW = (innerWidth: number, innerHeight: number) => ({ ...win(innerHeight), innerWidth });

		test('幅 768px 以上は、上を × の分だけ下げる（板の上の縁のすぐ上に × が入る）。下は変えない', () => {
			expect(measurePageRoom(chromeWith({ capTop: '11px', dotsTop: 864 }), winW(1440, 900), { temp: true })).toEqual({ top: 75 + CLOSE_ROOM, bottom: 856 });
			expect(measurePageRoom(chromeWith({ capTop: '11px', dotsTop: 864 }), winW(CLOSE_BELOW_WIDTH, 900), { temp: true })).toEqual({ top: 75 + CLOSE_ROOM, bottom: 856 });
		});

		test('幅 768px 未満（スマホ・縦長。390×844・524×1017）は、下を × の分だけ上げる（板の下の縁のすぐ下に × が入り、ページの点に重ならない）。上は変えない', () => {
			expect(measurePageRoom(chromeWith({ capTop: '42px', dotsTop: 784 }), winW(390, 844), { temp: true })).toEqual({ top: 106, bottom: 776 - CLOSE_ROOM });
			expect(measurePageRoom(chromeWith({ capTop: '11px', dotsTop: 957 }), winW(524, 1017), { temp: true })).toEqual({ top: 75, bottom: 949 - CLOSE_ROOM });
			expect(measurePageRoom(chromeWith({ capTop: '42px', dotsTop: 784 }), winW(CLOSE_BELOW_WIDTH - 1, 844), { temp: true }).top).toBe(106);
		});

		test('臨時でないページ（temp なし・false）の置き場は変えない', () => {
			expect(measurePageRoom(chromeWith({ capTop: '11px', dotsTop: 864 }), winW(390, 900))).toEqual({ top: 75, bottom: 856 });
			expect(measurePageRoom(chromeWith({ capTop: '11px', dotsTop: 864 }), winW(1440, 900), { temp: false })).toEqual({ top: 75, bottom: 856 });
		});

		test('× のカプセルを上のナビの段に置けたとき（controlsUp）は、× の場所を取らない（臨時でないページと同じ。2026-12-09 利用者の頼み）', () => {
			expect(measurePageRoom(chromeWith({ capTop: '11px', dotsTop: 864 }), winW(1440, 900), { temp: true, controlsUp: true })).toEqual({ top: 75, bottom: 856 });
			expect(measurePageRoom(chromeWith({ capTop: '42px', dotsTop: 784 }), winW(390, 844), { temp: true, controlsUp: true })).toEqual({ top: 106, bottom: 776 });
		});

		test('点がないときも、狭い窓は窓の下の端から × の分だけ上げる', () => {
			expect(measurePageRoom(chromeWith({ capTop: '11px', dots: false }), winW(390, 844), { temp: true })).toEqual({ top: 75, bottom: 844 - CLOSE_ROOM });
		});
	});
});
