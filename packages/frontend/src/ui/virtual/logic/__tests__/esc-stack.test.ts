/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Esc で閉じる順（最後の読み手の I4）：板の中にフォーカスがなくても、いちばん新しく開いたものから閉じる

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createEscStack } from '../esc-stack.js';

test('Esc closes the most recently opened panel, then the one under it', () => {
	const s = createEscStack();
	const closed = [];
	s.open('roster', () => { closed.push('roster'); s.close('roster'); });
	s.open('sheet', () => { closed.push('sheet'); s.close('sheet'); });
	assert.equal(s.handle(), true);
	assert.equal(s.handle(), true);
	assert.equal(s.handle(), false, 'nothing left to close');
	assert.deepEqual(closed, ['sheet', 'roster']);
});

test('a panel closed some other way leaves the stack, and opening again moves it to the top', () => {
	const s = createEscStack();
	const closed = [];
	s.open('add', () => closed.push('add'));
	s.open('sheet', () => closed.push('sheet'));
	s.close('sheet'); // × や外を押して閉じた
	s.open('roster', () => closed.push('roster'));
	s.open('add', () => closed.push('add again'));
	s.handle();
	assert.deepEqual(closed, ['add again']);
	assert.equal(s.size, 2);
});

test('Esc typed in a text field outside the panels is left to the field', () => {
	const s = createEscStack();
	let n = 0;
	s.open('sheet', () => { n++; });
	assert.equal(s.handle({ editable: true }), false);
	assert.equal(n, 0);
	assert.equal(s.handle(), true);
	assert.equal(n, 1);
});

test('a handler that keeps its panel open (stepping back inside it) does not drop it from the stack', () => {
	const s = createEscStack();
	let filterOpen = true;
	s.open('sheet', () => { if (filterOpen) { filterOpen = false; return; } s.close('sheet'); });
	s.handle();
	assert.equal(s.size, 1, 'the first Esc only leaves the filter');
	s.handle();
	assert.equal(s.size, 0);
});
