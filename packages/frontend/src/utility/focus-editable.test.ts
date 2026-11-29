/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { editableFocusOptions, focusEditable, focusEditableOrQuiet } from './focus-editable.js';

const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 };
const IPAD_DESKTOP_MODE = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 5 };
const ANDROID = { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', maxTouchPoints: 5 };
const PC = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', maxTouchPoints: 0 };

function input() {
	const el = window.document.createElement('input');
	const spy = vi.spyOn(el, 'focus');
	return { el, spy };
}

describe('focusEditable', () => {
	test('iPhone・iPad・Android では preventScroll を付けない（入力欄をキーボードの上へ出せるように）', () => {
		for (const device of [IPHONE, IPAD_DESKTOP_MODE, ANDROID]) {
			const { el, spy } = input();
			focusEditable(el, device);
			expect(spy).toHaveBeenCalledWith({ preventScroll: false });
		}
	});

	test('PC ではこれまでどおり preventScroll を付ける', () => {
		const { el, spy } = input();
		focusEditable(el, PC);
		expect(spy).toHaveBeenCalledWith({ preventScroll: true });
	});

	test('editableFocusOptions：部品の focus(options) に渡す値も同じ決まり', () => {
		expect(editableFocusOptions(IPHONE)).toEqual({ preventScroll: false });
		expect(editableFocusOptions(ANDROID)).toEqual({ preventScroll: false });
		expect(editableFocusOptions(PC)).toEqual({ preventScroll: true });
	});

	test('focusEditableOrQuiet：入力欄は iPhone で preventScroll を外し、ボタンはどの端末でも付けたまま', () => {
		const { el: field, spy: fieldSpy } = input();
		focusEditableOrQuiet(field, IPHONE);
		expect(fieldSpy).toHaveBeenCalledWith({ preventScroll: false });
		const button = window.document.createElement('button');
		const buttonSpy = vi.spyOn(button, 'focus');
		focusEditableOrQuiet(button, IPHONE);
		expect(buttonSpy).toHaveBeenCalledWith({ preventScroll: true });
		expect(() => focusEditableOrQuiet(null, IPHONE)).not.toThrow();
	});

	test('要素が無ければ何もしない', () => {
		expect(() => focusEditable(null, IPHONE)).not.toThrow();
		expect(() => focusEditable(undefined, PC)).not.toThrow();
	});
});
