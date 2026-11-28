/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットのパワーアップ): 吹き出しの形の計算(DOM に触らない)。

import { describe, expect, test } from 'vitest';
import { MASCOT_BUBBLE_SHAPES, bubbleShapePaths, bubbleTailTip } from './mascot-bubble.js';
import type { MascotBubbleTail } from './mascot-bubble.js';

const TAILS: MascotBubbleTail[] = ['left', 'right', 'top', 'bottom'];
const SIZES = [[0, 0], [12, 8], [40, 20], [80, 29], [200, 80]] as const;

describe('bubble shape paths', () => {
	test.each(MASCOT_BUBBLE_SHAPES)('%s draws a closed body and tail for every size and tail', shape => {
		for (const [w, h] of SIZES) {
			for (const tail of TAILS) {
				const { body, tail: tailPath } = bubbleShapePaths(shape, w, h, tail);
				expect(body, `${shape} ${w}x${h} ${tail}`).toMatch(/^M/);
				expect(body.trimEnd()).toMatch(/Z$/);
				expect(tailPath).toMatch(/^M/);
				expect(`${body}${tailPath}`).not.toMatch(/NaN|Infinity/);
			}
		}
	});

	test('different shapes draw different outlines', () => {
		const bodies = new Set(MASCOT_BUBBLE_SHAPES.map(shape => bubbleShapePaths(shape, 80, 29, 'left').body));
		expect(bodies.size).toBe(MASCOT_BUBBLE_SHAPES.length);
	});
});

describe('bubble tail tip', () => {
	test.each(MASCOT_BUBBLE_SHAPES)('%s points the tail outside the text box', shape => {
		const w = 80, h = 29;
		expect(bubbleTailTip(shape, w, h, 'left').x).toBeLessThan(0);
		expect(bubbleTailTip(shape, w, h, 'right').x).toBeGreaterThan(w);
		expect(bubbleTailTip(shape, w, h, 'top').y).toBeLessThan(0);
		expect(bubbleTailTip(shape, w, h, 'bottom').y).toBeGreaterThan(h);
	});
});
