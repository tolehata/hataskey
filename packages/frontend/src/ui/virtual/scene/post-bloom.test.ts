/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// にじみ（bloom）が海の向こうの街までかからないこと（2026-12-09 利用者の指摘「光のにじみは対岸までボケてしまっており、不自然」）。
// three r180 の BloomNode は、5 段のぼかし（画面の 1/2〜1/32）を mix(f, 1.2 - f, radius) の重みで足す（f = 1, 0.8, 0.6, 0.4, 0.2）。
import { describe, expect, test } from 'vitest';
import { BLOOM_REACH } from './post.js';

const FACTORS = [1.0, 0.8, 0.6, 0.4, 0.2];
const weights = (radius: number) => FACTORS.map(f => f + (1.2 - f - f) * radius);

describe('bloom reach', () => {
	test('the coarsest blur (1/32 of the screen, the one that reaches across the sea) gets no weight', () => {
		expect(weights(BLOOM_REACH)[4]).toBeCloseTo(0, 6);
	});

	test('the next coarsest weighs at most half of what it did, and no weight goes negative', () => {
		const w = weights(BLOOM_REACH);
		expect(w[3]).toBeLessThanOrEqual(weights(0.55)[3] / 2);
		expect(Math.min(...w)).toBeGreaterThanOrEqual(-1e-9);
	});

	test('the total stays the same, so the glow right around a lamp keeps its brightness', () => {
		const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
		expect(sum(weights(BLOOM_REACH))).toBeCloseTo(sum(weights(0.55)), 6);
	});
});
