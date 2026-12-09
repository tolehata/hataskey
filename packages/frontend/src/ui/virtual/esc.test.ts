/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createTempPageEsc, escStack, listenEsc, tempPageForEsc } from './esc.js';
import { createEmitter } from './world-events.js';
import type { VEscChange } from './esc.js';
import type { VRingEntry, VWorldEvents } from './world-types.js';

let off: (() => void) | null = null;
afterEach(() => {
	off?.();
	off = null;
	escStack.close('a');
	escStack.close('b');
});

const press = (target: EventTarget, init: KeyboardEventInit = {}) => {
	const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
	target.dispatchEvent(e);
	return e;
};

describe('窓の Esc（モック ui/esc.js）', () => {
	test('いちばん新しく開いたものを閉じ、既定の動きを止める', () => {
		off = listenEsc(window);
		const a = vi.fn();
		const b = vi.fn();
		escStack.open('a', a);
		escStack.open('b', b);
		const e = press(window.document.body);
		expect(b).toHaveBeenCalledTimes(1);
		expect(a).not.toHaveBeenCalled();
		expect(e.defaultPrevented).toBe(true);
	});

	test('入力欄で打った Esc と、ほかが止めた Esc と、Esc でないキーは見ない', () => {
		off = listenEsc(window);
		const a = vi.fn();
		escStack.open('a', a);
		const input = window.document.createElement('input');
		window.document.body.append(input);
		press(input);
		input.remove();
		const stopped = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		stopped.preventDefault();
		window.document.body.dispatchEvent(stopped);
		press(window.document.body, { key: 'Enter' });
		expect(a).not.toHaveBeenCalled();
	});

	test('外したら受けない', () => {
		off = listenEsc(window);
		off();
		off = null;
		const a = vi.fn();
		escStack.open('a', a);
		press(window.document.body);
		expect(a).not.toHaveBeenCalled();
	});
});

describe('積み下ろしの知らせ（escStack.onChange。esc-stack.js は変えずに esc.ts で包む）', () => {
	test('新しく開いた・開いていたものが閉じたときだけ知らせる。開き直し（いちばん上へ移すだけ）と、ないものを閉じても知らせない', () => {
		const changes: VEscChange[] = [];
		const stop = escStack.onChange(c => changes.push(c));
		escStack.open('a', vi.fn());
		escStack.open('b', vi.fn());
		escStack.open('a', vi.fn());
		escStack.close('x');
		escStack.close('b');
		stop();
		escStack.close('a');
		expect(changes).toEqual([{ type: 'open', id: 'a' }, { type: 'open', id: 'b' }, { type: 'close', id: 'b' }]);
		expect(escStack.size).toBe(0);
	});

	test('Esc（handle）で閉じたものも、その部品が close を呼んだときに知らせる', () => {
		const changes: VEscChange[] = [];
		const stop = escStack.onChange(c => changes.push(c));
		escStack.open('a', () => escStack.close('a'));
		expect(escStack.handle()).toBe(true);
		stop();
		expect(changes).toEqual([{ type: 'open', id: 'a' }, { type: 'close', id: 'a' }]);
	});
});

describe('履歴に数えない層（B-I1：乗せて広げたカプセル）', () => {
	test('history: false で開いた層は historySize に数えない（size には数え、Esc では閉じる）。開き直しで数え方が変われば知らせる', () => {
		const changes: VEscChange[] = [];
		const stop = escStack.onChange(c => changes.push(c));
		const a = vi.fn(() => escStack.close('a'));
		escStack.open('a', a, { history: false });
		expect(escStack.size).toBe(1);
		expect(escStack.historySize).toBe(0);
		escStack.open('b', vi.fn());
		expect(escStack.historySize).toBe(1);
		// キーボードで開き直した（数える）
		escStack.open('a', a);
		expect(escStack.historySize).toBe(2);
		escStack.open('a', a, { history: false });
		expect(escStack.historySize).toBe(1);
		escStack.close('b');
		expect(escStack.handle()).toBe(true);
		expect(a).toHaveBeenCalledTimes(1);
		expect(escStack.size).toBe(0);
		expect(escStack.historySize).toBe(0);
		stop();
		expect(changes).toEqual([
			{ type: 'open', id: 'a' },
			{ type: 'open', id: 'b' },
			{ type: 'open', id: 'a' },
			{ type: 'close', id: 'a' },
			{ type: 'close', id: 'b' },
			{ type: 'close', id: 'a' },
		]);
	});

	test('handle({ history: true })（ブラウザの戻る）は、数える層のうちいちばん新しいものを閉じる。上の数えない層は残す', () => {
		const a = vi.fn(() => escStack.close('a'));
		const b = vi.fn(() => escStack.close('b'));
		escStack.open('a', a);
		escStack.open('b', b, { history: false });
		expect(escStack.handle({ history: true })).toBe(true);
		expect(a).toHaveBeenCalledTimes(1);
		expect(b).not.toHaveBeenCalled();
		expect(escStack.handle({ history: true })).toBe(false);
		expect(escStack.size).toBe(1);
	});
});

describe('Esc の次の受け手（listenEsc の next）', () => {
	test('積み重ねが何も閉じなかったときだけ呼び、閉じたと答えたら既定の動きを止める', () => {
		const next = vi.fn(() => true);
		off = listenEsc(window, next);
		const a = vi.fn(() => escStack.close('a'));
		escStack.open('a', a);
		press(window.document.body);
		expect(a).toHaveBeenCalledTimes(1);
		expect(next).not.toHaveBeenCalled();
		const pressed = press(window.document.body);
		expect(next).toHaveBeenCalledTimes(1);
		expect(pressed.defaultPrevented).toBe(true);
		next.mockReturnValueOnce(false);
		expect(press(window.document.body).defaultPrevented).toBe(false);
	});

	test('入力欄で打った Esc と、ほかが止めた Esc では呼ばない', () => {
		const next = vi.fn(() => true);
		off = listenEsc(window, next);
		const input = window.document.createElement('input');
		window.document.body.append(input);
		press(input);
		input.remove();
		const stopped = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		stopped.preventDefault();
		window.document.body.dispatchEvent(stopped);
		expect(next).not.toHaveBeenCalled();
	});
});

describe('Esc で前の臨時のページを閉じる（モック main.js 1214〜1220 行）', () => {
	const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }, { uid: 'tmp-1', kind: 'app', temp: true, app: '/@alice', from: 'fire' }];
	const base = { ring: RING, settled: 'tmp-1', layers: 0, popupOpen: false, riding: false };

	test('前に止まっている臨時のページなら、その uid', () => {
		expect(tempPageForEsc(base)).toBe('tmp-1');
	});

	test('層がある・カードや板が開いている・なぞって送っている（止まっていない）・階の移動中・輪のページでは閉じない', () => {
		expect(tempPageForEsc({ ...base, layers: 1 })).toBeNull();
		expect(tempPageForEsc({ ...base, popupOpen: true })).toBeNull();
		expect(tempPageForEsc({ ...base, settled: null })).toBeNull();
		expect(tempPageForEsc({ ...base, riding: true })).toBeNull();
		expect(tempPageForEsc({ ...base, settled: 'cal' })).toBeNull();
		expect(tempPageForEsc({ ...base, settled: 'gone' })).toBeNull();
	});

	test('createTempPageEsc：景色の知らせで輪・止まったページ・扉を覚え、閉じるときは景色の closeTemp', () => {
		const events = createEmitter<VWorldEvents>();
		const closeTemp = vi.fn();
		let popup = false;
		const esc = createTempPageEsc({ world: { events, closeTemp }, popupOpen: () => popup });
		expect(esc.onEsc()).toBe(false);
		events.emit('ringChanged', { floor: 1, ring: RING, index: 2 });
		events.emit('pageSettled', { uid: 'tmp-1' });
		popup = true;
		expect(esc.onEsc()).toBe(false);
		popup = false;
		events.emit('rideStarted', { to: 2, boot: false });
		expect(esc.onEsc()).toBe(false);
		events.emit('rideEnded', {});
		events.emit('pageLeave', { uid: 'tmp-1' });
		expect(esc.onEsc()).toBe(false);
		expect(closeTemp).not.toHaveBeenCalled();
		events.emit('pageSettled', { uid: 'tmp-1' });
		escStack.open('a', vi.fn());
		expect(esc.onEsc()).toBe(false);
		escStack.close('a');
		expect(esc.onEsc()).toBe(true);
		expect(closeTemp).toHaveBeenCalledExactlyOnceWith('tmp-1');
		esc.dispose();
		events.emit('pageSettled', { uid: 'cal' });
		expect(esc.onEsc()).toBe(true);
		expect(closeTemp).toHaveBeenCalledTimes(2);
	});
});
