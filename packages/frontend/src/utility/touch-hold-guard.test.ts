/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { holdTouchSelection } from './touch-hold-guard.js';

const select = () => window.document.body.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true }));
const held = () => 'touchHold' in window.document.documentElement.dataset;

test('押している間だけ選択を止め、離せば元に戻す', () => {
	expect(select()).toBe(true);
	const stop = holdTouchSelection();
	expect(held()).toBe(true);
	expect(select()).toBe(false);
	stop();
	expect(held()).toBe(false);
	expect(select()).toBe(true);
});

test('次の長押しが始まったあとに、前の後始末で解除しない', () => {
	const first = holdTouchSelection();
	const second = holdTouchSelection();
	first();
	expect(held()).toBe(true);
	second();
	second();
	expect(held()).toBe(false);
	expect(select()).toBe(true);
});
