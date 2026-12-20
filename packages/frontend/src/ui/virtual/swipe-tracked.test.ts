/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// なぞりの受け手を、片付けのときに外せるように付ける（attachSwipeTracked）を確かめる。
// 外したあとはキーもなぞりもページ送りに届かず、window に addEventListener の持ち物を残さない。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Pager } from './logic/pager.js';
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
	describe('トラックパッドのページ送り', () => {
		function wheel(deltaX: number, init: WheelEventInit = {}, target: EventTarget = window) {
			const event = new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, deltaX, ...init });
			// happy-dom の WheelEvent は修飾キーとボタンの初期値を反映しない。
			for (const key of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'buttons'] as const) {
				if (init[key] != null) Object.defineProperty(event, key, { value: init[key] });
			}
			target.dispatchEvent(event);
			return event;
		}

		beforeEach(() => vi.useFakeTimers());
		afterEach(() => vi.useRealTimers());

		test('細かな横移動をまとめ、慣性が続いても一度だけ隣へ送る。逆向きで輪の先頭に戻る', () => {
			const pager = new Pager({ pageCount: 3, pageYaw: [], initialPage: 0, wrap: true, instant: true });
			const onPage = vi.fn();
			detachLater = attachSwipeTracked({ pager, onPage }).detach;
			wheel(-40, { deltaY: 5 });
			expect(pager.contentPage).toBe(0);
			expect(wheel(-55).defaultPrevented).toBe(true);
			expect(pager.contentPage).toBe(2);
			for (let i = 0; i < 8; i++) {
				vi.advanceTimersByTime(80);
				expect(wheel(-100).defaultPrevented).toBe(true);
			}
			expect(onPage.mock.calls).toEqual([[2]]);
			vi.advanceTimersByTime(200);
			wheel(110);
			expect(pager.contentPage).toBe(0);
			expect(onPage.mock.calls).toEqual([[2], [0]]);
		});

		test('縦スクロール・斜め移動・ピンチ・修飾キー・処理済みの入力を奪わない', () => {
			const pager = makePager();
			detachLater = attachSwipeTracked({ pager }).detach;
			for (const init of [{ deltaY: 260 }, { deltaY: 100 }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { buttons: 1 }]) {
				expect(wheel(110, init).defaultPrevented).toBe(false);
			}
			const child = window.document.createElement('div');
			child.addEventListener('wheel', event => event.preventDefault());
			window.document.body.append(child);
			try {
				wheel(100, {}, child);
				expect(pager.step).not.toHaveBeenCalled();
			} finally {
				child.remove();
			}
		});

		test('入力欄やパネル、横にスクロールする帯の上ではページを送らない', () => {
			const pager = makePager();
			detachLater = attachSwipeTracked({ pager }).detach;
			const host = window.document.createElement('div');
			window.document.body.append(host);
			try {
				const shadow = host.attachShadow({ mode: 'open' });
				shadow.innerHTML = '<textarea></textarea><div contenteditable="true"><b></b></div><div data-swipe-ignore><span></span></div><section role="dialog"></section><div class="cap open"></div><pre></pre>';
				const bar = shadow.querySelector('pre')!;
				bar.style.overflowX = 'auto';
				Object.defineProperties(bar, { clientWidth: { value: 100 }, scrollWidth: { value: 200 } });
				for (const child of shadow.querySelectorAll('textarea, b, span, section, .cap, pre')) {
					expect(wheel(100, {}, child).defaultPrevented).toBe(false);
				}
				expect(pager.step).not.toHaveBeenCalled();
				// 初回に出るスワイプ案内の上からでも、説明どおりに動かせる。
				const tip = shadow.querySelector('section')!;
				tip.classList.add('swipe-tip');
				expect(wheel(100, {}, tip).defaultPrevented).toBe(true);
				expect(pager.step).toHaveBeenCalledExactlyOnceWith(1);
			} finally {
				host.remove();
			}
		});

		test('扉やモーダルが開く間、ドラッグ中、ページが1枚だけのときは動かさない', () => {
			const pager = { ...makePager(), pageCount: 1 };
			let blocked = false;
			detachLater = attachSwipeTracked({ pager, blocked: () => blocked }).detach;
			expect(wheel(120).defaultPrevented).toBe(false);
			pager.pageCount = 3;
			blocked = true;
			expect(wheel(120).defaultPrevented).toBe(false);
			blocked = false;
			const modal = window.document.createElement('div');
			modal.setAttribute('aria-modal', 'true');
			Object.defineProperty(modal, 'getClientRects', { value: () => [{}] });
			window.document.body.append(modal);
			try {
				expect(wheel(120).defaultPrevented).toBe(false);
			} finally {
				modal.remove();
			}
			window.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, button: 0, clientX: 10 }));
			window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 60 }));
			expect(wheel(120).defaultPrevented).toBe(false);
			window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 60 }));
			expect(pager.step).not.toHaveBeenCalled();
			wheel(120);
			expect(pager.step).toHaveBeenCalledExactlyOnceWith(1);
		});

		test('画面を閉じたら受け手と慣性のタイマーを残さない', () => {
			const pager = makePager();
			const before = vi.getTimerCount();
			const { detach } = attachSwipeTracked({ pager });
			detachLater = detach;
			wheel(120);
			expect(pager.step).toHaveBeenCalledOnce();
			detach();
			expect(vi.getTimerCount()).toBe(before);
			expect(wheel(-120).defaultPrevented).toBe(false);
			expect(pager.step).toHaveBeenCalledOnce();
		});
	});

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
