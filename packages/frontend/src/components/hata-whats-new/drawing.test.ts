/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { preparePen, strokeOutline, writeWord } from './pen.js';
import { awajiKnot, cordPaths } from './knot.js';

describe('ペンの字', () => {
	test('続く小文字は1画につながり、t の横線はあとから書く', () => {
		expect(writeWord('ew', { size: 50 })).toHaveLength(1);
		// W・hat・'・s と、t の横線
		expect(writeWord('What\'s', { size: 50 })).toHaveLength(5);
	});

	test('下へ引く所は、上へ抜く所より太い', () => {
		const [{ points, widths }] = writeWord('t', { size: 100 });
		const steepest = (sign: 1 | -1) => widths.filter((_, i) => i > 20 && i < points.length - 20 && (points[i + 1][1] - points[i - 1][1]) * sign > 3);
		expect(Math.min(...steepest(1))).toBeGreaterThan(Math.max(...steepest(-1)));
	});

	test('用意のない字は黙って抜かさない', () => {
		expect(() => writeWord('x', { size: 50 })).toThrow('No pen glyph: x');
	});

	test('進み具合の分だけ書き、戻すと消える', () => {
		const svg = window.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		const draw = preparePen(svg, [{ text: 'What\'s New', style: { size: 40 }, x: 0, y: 0 }]);
		const written = () => [...svg.children].filter(path => path.getAttribute('d')).length;
		draw(0);
		expect(written()).toBe(0);
		draw(0.5);
		expect(written()).toBeGreaterThan(0);
		expect(written()).toBeLessThan(svg.children.length);
		draw(1);
		expect(written()).toBe(svg.children.length);
		expect(svg.innerHTML + svg.getAttribute('viewBox')).not.toMatch(/NaN|Infinity|undefined/);
		draw(0);
		expect(written()).toBe(0);
	});

	test('点が足りない画は描かない', () => {
		expect(strokeOutline(writeWord('e', { size: 50 })[0], 1)).toBe('');
	});
});

describe('水引', () => {
	test.each([0, 0.5, 1])('ゆるさ %s でも、10か所の交わりを上下交互に組む', loose => {
		const { line, over } = awajiKnot(32, 21, loose);
		expect(over).toHaveLength(10);
		expect(line[0][0]).toBeCloseTo(-32 * 21);
		expect(line[line.length - 1][0]).toBeCloseTo(32 * 21);
	});

	const cord = { scale: 32, gauge: 3.9, reach: 21, paper: 1040, loose: 0 };
	test('結ぶ前は何も描かず、両端から伸びて結ばれる', () => {
		expect(cordPaths({ ...cord, tied: 0 })).toEqual([]);
		const half = cordPaths({ ...cord, tied: 0.3 }), whole = cordPaths({ ...cord, tied: 1 });
		expect(half.length).toBeLessThan(whole.length);
		expect(whole.filter(path => path.kind === 'gap')).toHaveLength(10);
		expect(JSON.stringify(whole)).not.toContain('NaN');
	});

	test('紙の外では、紙の色のすき間を入れない', () => {
		expect(cordPaths({ ...cord, paper: 0, tied: 1 }).some(path => path.kind === 'gap')).toBe(false);
	});
});
