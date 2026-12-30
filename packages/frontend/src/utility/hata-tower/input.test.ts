/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { AIM_MAX, clampAim, keyToAction, pointerToAim, viewZoom } from './input.js';

test.each([
	['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'rotateRight'], ['x', 'rotateRight'], ['X', 'rotateRight'],
	['z', 'rotateLeft'], ['Z', 'rotateLeft'], [' ', 'drop'], ['ArrowDown', 'drop'], ['a', null], ['Enter', null],
] as const)('キー %j は %s', (key, action) => {
	expect(keyToAction(key)).toBe(action);
});

test('指の位置を、塔の真ん中からの位置に直し、端で止める', () => {
	const rect = { left: 100, width: 800, height: 1240 } as DOMRect; // 2 倍に拡大した画面
	expect(viewZoom(800, 1240)).toBe(2);
	expect(pointerToAim(500, rect)).toBe(0);
	expect(pointerToAim(600, rect)).toBe(50);
	expect(pointerToAim(100, rect)).toBe(-AIM_MAX);
	expect(pointerToAim(5000, rect)).toBe(AIM_MAX);
	expect([AIM_MAX, clampAim(-161), clampAim(3)]).toEqual([160, -160, 3]);
});
