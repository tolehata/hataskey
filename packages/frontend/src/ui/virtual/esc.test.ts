/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { escStack, listenEsc } from './esc.js';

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
