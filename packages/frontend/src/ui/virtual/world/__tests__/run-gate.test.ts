/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コマを回すかの決め方：起動が済むまでは、表に戻っても回し始めない
import { describe, test, expect, vi } from 'vitest';
import { createRunGate } from '../run-gate';

describe('createRunGate', () => {
	test('起動の前に表に戻っても回さない', () => {
		const setRunning = vi.fn();
		const gate = createRunGate(setRunning);
		gate.visibilityChanged(false);
		expect(setRunning).not.toHaveBeenCalledWith(true);
	});

	test('起動の前に裏に回ったら止める', () => {
		const setRunning = vi.fn();
		const gate = createRunGate(setRunning);
		gate.visibilityChanged(true);
		expect(setRunning).toHaveBeenCalledWith(false);
	});

	test('起動の最後に表なら回す（1 度だけ）', () => {
		const setRunning = vi.fn();
		const gate = createRunGate(setRunning);
		gate.visibilityChanged(true);
		gate.visibilityChanged(false);
		setRunning.mockClear();
		gate.booted(false);
		expect(setRunning.mock.calls).toEqual([[true]]);
	});

	test('起動の最後に裏なら回さない。表に戻ったら回す', () => {
		const setRunning = vi.fn();
		const gate = createRunGate(setRunning);
		gate.booted(true);
		expect(setRunning).not.toHaveBeenCalledWith(true);
		gate.visibilityChanged(false);
		expect(setRunning).toHaveBeenLastCalledWith(true);
	});

	test('起動のあとは、表で回し・裏で止める', () => {
		const setRunning = vi.fn();
		const gate = createRunGate(setRunning);
		gate.booted(false);
		gate.visibilityChanged(true);
		expect(setRunning).toHaveBeenLastCalledWith(false);
		gate.visibilityChanged(false);
		expect(setRunning).toHaveBeenLastCalledWith(true);
	});
});
