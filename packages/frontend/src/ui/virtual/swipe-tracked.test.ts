/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// なぞりの受け手を、片付けのときに外せるように付ける（attachSwipeTracked）を確かめる。
// 外したあとはキーもなぞりもページ送りに届かず、window に addEventListener の持ち物を残さない。
import { afterEach, describe, expect, test, vi } from 'vitest';
import { attachSwipeTracked } from './swipe-tracked.js';

const makePager = () => ({ targetPage: 0, dragStart: vi.fn(), dragMove: vi.fn(), dragEnd: vi.fn(), step: vi.fn() });
const pressRight = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
/** 横になぞる（押して 30px 右へ動かす） */
const dragRight = (id: number) => {
	window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100, pointerId: id }));
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 130, clientY: 100, pointerId: id }));
	window.dispatchEvent(new PointerEvent('pointerup', { clientX: 130, clientY: 100, pointerId: id }));
};

let detachLater: (() => void) | null = null;
afterEach(() => {
	detachLater?.();
	detachLater = null;
});

describe('attachSwipeTracked', () => {
	test('after detach, keys and swipes on window no longer reach the pager', () => {
		const pager = makePager();
		const onPage = vi.fn();
		const { detach } = attachSwipeTracked({ pager, onPage });
		detachLater = detach;
		pressRight();
		expect(pager.step).toHaveBeenCalledWith(1);
		dragRight(1);
		expect(pager.dragStart).toHaveBeenCalledWith(100);
		expect(pager.dragMove).toHaveBeenCalledWith(130);
		expect(pager.dragEnd).toHaveBeenCalledTimes(1);
		expect(onPage).toHaveBeenCalledTimes(2);

		detach();
		pager.step.mockClear();
		pager.dragStart.mockClear();
		onPage.mockClear();
		pressRight();
		dragRight(2);
		expect(pager.step).not.toHaveBeenCalled();
		expect(pager.dragStart).not.toHaveBeenCalled();
		expect(onPage).not.toHaveBeenCalled();
		expect(() => detach()).not.toThrow();
	});

	test('puts back an own addEventListener exactly as it was (the test environment has one)', () => {
		const g = globalThis as unknown as Record<string, unknown>;
		const before = Object.getOwnPropertyDescriptor(g, 'addEventListener');
		const { detach } = attachSwipeTracked({ pager: makePager() });
		detachLater = detach;
		expect(Object.getOwnPropertyDescriptor(g, 'addEventListener')).toEqual(before);
	});

	test('like a browser (addEventListener only on the prototype), leaves no own addEventListener on window', () => {
		const g = globalThis as unknown as Record<string, unknown>;
		const ownBefore = Object.getOwnPropertyDescriptor(g, 'addEventListener');
		const realAdd = g.addEventListener;
		const proto = Object.getPrototypeOf(g);
		// ブラウザと同じ形にする：持ち物を外し、prototype の側に置く
		const layer = Object.create(proto, { addEventListener: { configurable: true, writable: true, value: realAdd } });
		delete g.addEventListener;
		Object.setPrototypeOf(g, layer);
		try {
			expect(Object.hasOwn(g, 'addEventListener')).toBe(false);
			const pager = makePager();
			const { detach } = attachSwipeTracked({ pager });
			expect(Object.hasOwn(window, 'addEventListener')).toBe(false);
			pressRight();
			expect(pager.step).toHaveBeenCalledTimes(1);
			detach();
			pressRight();
			expect(pager.step).toHaveBeenCalledTimes(1);
			expect(Object.hasOwn(window, 'addEventListener')).toBe(false);
		} finally {
			Object.setPrototypeOf(g, proto);
			if (ownBefore) Object.defineProperty(g, 'addEventListener', ownBefore);
		}
	});
});
