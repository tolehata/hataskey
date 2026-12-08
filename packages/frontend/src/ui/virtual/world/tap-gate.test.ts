/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色の物の押しを止めるかの窓口（createTapGate）。world の pointerup が、押した瞬間に決まった値を読む
import { describe, expect, test } from 'vitest';
import { createTapGate } from './tap-gate.js';

describe('createTapGate', () => {
	test('何も渡さないうちは止めない', () => {
		expect(createTapGate().closes()).toBe(false);
	});

	test('渡した関数が true の間だけ止める。null で外す', () => {
		const gate = createTapGate();
		let on = true;
		gate.set(() => on);
		expect(gate.closes()).toBe(true);
		on = false;
		expect(gate.closes()).toBe(false);
		on = true;
		gate.set(null);
		expect(gate.closes()).toBe(false);
	});

	test('関数が投げても止めない（景色の押しを巻き込まない）', () => {
		const gate = createTapGate();
		gate.set(() => { throw new Error('x'); });
		expect(gate.closes()).toBe(false);
	});
});
