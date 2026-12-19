/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { contrast, fromHsl, mix, over, parseColor, readable, toCss, toHex, toHsl } from './hata-color.js';
import type { Rgba } from './hata-color.js';

describe('hata-color', () => {
	test('contrast of black on white is 21', () => expect(contrast(parseColor('#000')!, parseColor('#fff')!)).toBeCloseTo(21, 5));
	test('parses 8-digit hex alpha', () => expect(parseColor('#ff000080')).toEqual([255, 0, 0, 128 / 255]));
	test('parses rgb, rgba, hsl and words', () => {
		expect(parseColor('rgb(1, 2, 3)')).toEqual([1, 2, 3, 1]);
		expect(parseColor('rgba(1, 2, 3, 0.5)')).toEqual([1, 2, 3, 0.5]);
		expect(toHex(parseColor('hsl(0, 100%, 50%)')!)).toBe('#ff0000');
		expect(parseColor('White')).toEqual([255, 255, 255, 1]);
		expect(parseColor('transparent')).toEqual([0, 0, 0, 0]);
	});
	test('rejects 5-digit hex and words', () => {
		expect(parseColor('#12345')).toBeNull();
		expect(parseColor('red-ish')).toBeNull();
		expect(parseColor('rgb(1, x, 3)')).toBeNull();
	});
	test('readable keeps hue and reaches 4.5 on every ground', () => {
		const grounds = [parseColor('#ffffff')!, parseColor('#f4f1eb')!];
		const r = readable(parseColor('#f28c9e')!, grounds);
		for (const g of grounds) expect(contrast(r.map(Math.round) as unknown as Rgba, g)).toBeGreaterThanOrEqual(4.5);
		const h0 = toHsl(parseColor('#f28c9e')!)[0];
		expect(Math.abs(toHsl(r)[0] - h0)).toBeLessThan(20);
	});
	test('readable returns the same color when it already reads', () => {
		const c = parseColor('#000000')!;
		expect(readable(c, [parseColor('#ffffff')!])).toBe(c);
	});
	test('mix endpoints', () => {
		expect(toHex(mix(parseColor('#336699')!, parseColor('#000')!, 0))).toBe('#336699');
		expect(toHex(mix(parseColor('#336699')!, parseColor('#000')!, 1))).toBe('#000000');
	});
	test('over blends alpha onto the ground', () => expect(toHex(over([255, 255, 255, 0.5], [0, 0, 0, 1]))).toBe('#808080'));
	test('hsl round trip', () => expect(toHex(fromHsl(toHsl(parseColor('#3a86ff')!)))).toBe('#3a86ff'));
	test('toCss rounds alpha to 3 digits', () => expect(toCss([1, 2, 3, 0.12345])).toBe('rgba(1,2,3,0.123)'));
	test('toCss gives hex when opaque', () => expect(toCss([1, 2, 3, 1])).toBe('#010203'));
});
