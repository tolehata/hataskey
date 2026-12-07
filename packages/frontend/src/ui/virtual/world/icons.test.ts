/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 開いたボタンそのものを × に変える（移したモック ui/icons.js の morphToClose・setExpanded）。右上の島の板（VChrome）が使う
import { describe, expect, test } from 'vitest';
import { morphToClose, setExpanded } from './icons.js';

function button(label: string) {
	const b = window.document.createElement('button');
	b.innerHTML = '<i class="ti ti-dots" aria-hidden="true"></i>';
	b.setAttribute('aria-label', label);
	b.title = label;
	return b;
}

describe('開いたボタンそのものが × になる（モック ui/icons.js）', () => {
	test('morphToClose は × の絵を 1 つだけ足し、閉じるときの名前を覚える', () => {
		const b = button('メニュー');
		morphToClose(b, 'メニューを閉じる');
		morphToClose(b, 'メニューを閉じる');
		const xs = b.querySelectorAll(':scope > .morph-x');
		expect(xs).toHaveLength(1);
		expect(xs[0].className).toBe('ti ti-x morph-x');
		expect(xs[0].getAttribute('aria-hidden')).toBe('true');
		expect(b.classList.contains('morph')).toBe(true);
		expect(b.dataset.closeLabel).toBe('メニューを閉じる');
	});

	test('setExpanded は aria-expanded と名前を一緒に切り替え、閉じたら元の名前に戻す', () => {
		const b = button('メニュー');
		morphToClose(b, 'メニューを閉じる');
		setExpanded(b, true);
		expect(b.getAttribute('aria-expanded')).toBe('true');
		expect(b.getAttribute('aria-label')).toBe('メニューを閉じる');
		expect(b.title).toBe('メニューを閉じる');
		setExpanded(b, false);
		expect(b.getAttribute('aria-expanded')).toBe('false');
		expect(b.getAttribute('aria-label')).toBe('メニュー');
		expect(b.title).toBe('メニュー');
		expect(b.dataset.openLabel).toBeUndefined();
	});
});
