/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { runWhenIdle } from './run-when-idle.js';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test('手が空いたら 1 度だけ動かし、取り消したら動かさない', () => {
	const callbacks = new Map<number, () => void>();
	const request = vi.fn((callback: () => void) => { callbacks.set(callbacks.size + 1, callback); return callbacks.size; });
	const cancel = vi.fn((handle: number) => callbacks.delete(handle));
	vi.stubGlobal('requestIdleCallback', request);
	vi.stubGlobal('cancelIdleCallback', cancel);
	const first = vi.fn();
	const second = vi.fn();
	runWhenIdle(first);
	const cancelSecond = runWhenIdle(second, 100);
	expect(request.mock.calls.map(call => (call as unknown[])[1])).toEqual([{ timeout: 5000 }, { timeout: 100 }]);
	cancelSecond();
	for (const callback of callbacks.values()) callback();
	expect(first).toHaveBeenCalledOnce();
	expect(second).not.toHaveBeenCalled();
});

test('requestIdleCallback が無いブラウザー（Safari）では、少し待ってから動かす', () => {
	vi.stubGlobal('requestIdleCallback', undefined);
	vi.useFakeTimers();
	const task = vi.fn();
	const cancelled = vi.fn();
	runWhenIdle(task);
	runWhenIdle(cancelled)();
	expect(task).not.toHaveBeenCalled();
	vi.advanceTimersByTime(1500);
	expect(task).toHaveBeenCalledOnce();
	expect(cancelled).not.toHaveBeenCalled();
});
