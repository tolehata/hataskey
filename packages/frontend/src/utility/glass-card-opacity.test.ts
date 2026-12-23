/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { applyGlassCardOpacity, BAMBU_CARD_OPACITY_FLOOR } from './glass-card-opacity.js';

const simple = readFileSync(resolve(process.cwd(), 'src/ui/simple.vue'), 'utf8');

describe('ガラス面の濃さ', () => {
	test.each([[0, '0%', '78%'], [55, '55%', '78%'], [78, '78%', '78%'], [90, '90%', '90%'], [140, '100%', '100%'], ['x', '55%', '78%']])('設定 %s：そのままの濃さは %s、竹林の上では %s', (value, plain, bambu) => {
		const el = window.document.createElement('div');
		applyGlassCardOpacity(value, el);
		expect(el.style.getPropertyValue('--htk-glass-card-opacity')).toBe(plain);
		expect(el.style.getPropertyValue('--htk-bambu-card-opacity')).toBe(bambu);
	});

	test('竹林を透かす画面は、下限つきの濃さでカードを塗る', () => {
		expect(simple).toContain(`--htk-glass-card-opacity: var(--htk-bambu-card-opacity, ${BAMBU_CARD_OPACITY_FLOOR}%);`);
	});

	test('配色と明るさが逆の空（明るい配色に夕暮れ・夜、暗い配色に朝）は、配色の地の色に寄せる', () => {
		expect(simple).toMatch(/html\[data-color-scheme=light\]\) \.bambuSky:is\(\[data-bambu-sky='dusk'\], \[data-bambu-sky='night'\]\),\n:global\(html\[data-color-scheme=dark\]\) \.bambuSky\[data-bambu-sky='morning'\] \{\n\topacity: \.25;/);
	});
});
