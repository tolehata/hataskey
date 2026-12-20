/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { describe, expect, test } from 'vitest';
import { collapsedDescriptionHeight, isDescriptionCollapsible, readDescriptionMetrics } from './welcome-server-description.js';

describe('server description folding', () => {
	test('folds only past the allowed extra lines', () => {
		// 6 行に縮め、8 行までは全文のまま出す（1、2 行のためにボタンを出さない）
		expect(isDescriptionCollapsible({ fullHeight: 24 * 8, lineHeight: 24 }, 6, 2)).toBe(false);
		expect(isDescriptionCollapsible({ fullHeight: 24 * 9, lineHeight: 24 }, 6, 2)).toBe(true);
		// スマホは 2 行を超えたら縮める
		expect(isDescriptionCollapsible({ fullHeight: 24 * 2, lineHeight: 24 }, 2, 0)).toBe(false);
		expect(isDescriptionCollapsible({ fullHeight: 24 * 3, lineHeight: 24 }, 2, 0)).toBe(true);
	});

	test('ignores the rounding of a line box', () => {
		expect(isDescriptionCollapsible({ fullHeight: 48.6, lineHeight: 24.3 }, 2, 0)).toBe(false);
		expect(isDescriptionCollapsible({ fullHeight: 49, lineHeight: 24.3 }, 2, 0)).toBe(false);
	});

	test('never folds before the description is laid out', () => {
		expect(isDescriptionCollapsible({ fullHeight: 0, lineHeight: 0 }, 2, 0)).toBe(false);
		expect(isDescriptionCollapsible({ fullHeight: 480, lineHeight: Number.NaN }, 2, 0)).toBe(false);
	});

	test('folds to whole lines', () => {
		expect(collapsedDescriptionHeight(25.76, 6)).toBeCloseTo(154.56);
	});

	test('reads the line height in pixels from either a length or a number', () => {
		const element = window.document.createElement('span');
		window.document.body.append(element);
		element.style.fontSize = '16px';
		element.style.lineHeight = '24px';
		expect(readDescriptionMetrics(element).lineHeight).toBe(24);
		element.style.lineHeight = '1.5';
		expect(readDescriptionMetrics(element).lineHeight).toBe(24);
		element.remove();
	});
});
