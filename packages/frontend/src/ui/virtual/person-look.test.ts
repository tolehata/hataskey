/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 顔の絵が読めないときの、作った顔の色と形（personLook）を確かめる。
import { describe, expect, test } from 'vitest';
import { personLook } from './person-look.js';

describe('personLook', () => {
	test('is deterministic for the same id', () => {
		expect(personLook('9xyzabc')).toEqual(personLook('9xyzabc'));
		expect(personLook('')).toEqual(personLook(''));
	});

	test('stays in the ranges the mock people used (hue 0-359, motif 0-3, integers)', () => {
		for (let i = 0; i < 2000; i++) {
			const { hue, motif } = personLook(`user-${i}-${(i * 7919).toString(36)}`);
			expect(Number.isInteger(hue)).toBe(true);
			expect(hue).toBeGreaterThanOrEqual(0);
			expect(hue).toBeLessThan(360);
			expect(Number.isInteger(motif)).toBe(true);
			expect(motif).toBeGreaterThanOrEqual(0);
			expect(motif).toBeLessThan(4);
		}
	});

	test('motif follows the mock rule hue % 4', () => {
		const { hue, motif } = personLook('abc123');
		expect(motif).toBe(hue % 4);
	});

	test('different ids spread over the colours and every shape', () => {
		const looks = Array.from({ length: 400 }, (_, i) => personLook(`id${i}`));
		expect(new Set(looks.map(l => l.motif)).size).toBe(4);
		expect(new Set(looks.map(l => Math.floor(l.hue / 30))).size).toBe(12);
	});
});
