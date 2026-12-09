/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 後ろの明るさに合わせてガラスを濃くし、文字と薄い文字を 4.5:1 以上に保つ（小さなUI 仕様 5.5）

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { relLum, contrastRatio, BASE, glassContrast, readability } from '../contrast.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('relative luminance and contrast ratio follow WCAG', () => {
	near(relLum(255, 255, 255), 1);
	assert.equal(relLum(0, 0, 0), 0);
	near(contrastRatio(1, 0), 21);
	near(contrastRatio(0, 1), 21);
});

test('a dark backdrop changes nothing', () => {
	assert.deepEqual(readability(0.01), BASE);
	assert.deepEqual(readability(0), BASE);
});

test('a white backdrop still gives 4.5:1 for text and dim text', () => {
	for (const lb of [0.3, 0.5, 0.8, 1]) {
		const c = glassContrast(lb, readability(lb));
		assert.ok(c.text >= 4.5 && c.dim >= 4.5, `lb ${lb}: text ${c.text}, dim ${c.dim}`);
	}
});

test('brighter backdrops never weaken the adjustment', () => {
	let prev = readability(0);
	for (let i = 1; i <= 100; i++) {
		const lb = i / 100;
		const r = readability(lb);
		assert.ok(r.sheen <= prev.sheen, `sheen at ${lb}`);
		assert.ok(r.dim >= prev.dim, `dim at ${lb}`);
		assert.ok(r.dark >= prev.dark, `dark at ${lb}`);
		assert.ok(r.shadow >= prev.shadow, `shadow at ${lb}`);
		prev = r;
	}
});

test('the limits hold', () => {
	for (let i = 0; i <= 100; i++) {
		const r = readability(i / 100);
		assert.ok(r.dark <= 0.88 && r.dim <= 0.85 && r.sheen >= 0 && r.shadow <= 1, JSON.stringify(r));
	}
});

// 写しのページは、ガラスの上に本物のカードの地（白の .07 が 3 枚まで重なる）が乗るので、その分も入れて測る
test('a page with light card grounds on the glass still gets 4.5:1 for text and dim text', () => {
	const ground = 0.24;
	for (const lb of [0, 0.01, 0.05, 0.2, 0.4, 0.62, 0.8, 1]) {
		const adj = readability(lb, { ground });
		const c = glassContrast(lb, adj, { ground });
		assert.ok(c.text >= 4.5, `lb ${lb} text ${c.text}`);
		assert.ok(c.dim >= 4.5, `lb ${lb} dim ${c.dim}`);
	}
});

test('card grounds lighten the backdrop, so the same adjustment gives less contrast', () => {
	const plain = glassContrast(0.3, BASE);
	const carded = glassContrast(0.3, BASE, { ground: 0.24 });
	assert.ok(carded.dim < plain.dim);
	assert.ok(carded.text < plain.text);
	// 地がなければ、今までと同じ
	assert.deepEqual(glassContrast(0.3, BASE, { ground: 0 }), plain);
	assert.deepEqual(readability(0.3, { ground: 0 }), readability(0.3));
});
