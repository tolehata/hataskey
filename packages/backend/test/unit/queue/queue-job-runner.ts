/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { DelayedError } from 'bullmq';
import { describe, expect, test, vi } from 'vitest';
import { runQueueJob } from '@/queue/queue-job-runner.js';
import { TelemetryService } from '@/core/telemetry/TelemetryService.js';

describe('runQueueJob', () => {
	test('returns the processor result without invoking the error handler', async () => {
		let spanActive = false;
		const startSpan = vi.fn(<T>(_name: string, fn: () => T): T => {
			spanActive = true;
			const result = fn();
			if (result instanceof Promise) return result.finally(() => { spanActive = false; }) as T;
			spanActive = false;
			return result;
		});
		const telemetryService = {
			startSpan,
		} as unknown as TelemetryService;
		const onError = vi.fn();

		await expect(runQueueJob(telemetryService, 'Queue: test', () => 'ok', onError)).resolves.toBe('ok');

		expect(onError).not.toHaveBeenCalled();
		expect(spanActive).toBe(false);
	});

	test('handles failures while the processor span is active and rethrows the original error', async () => {
		let spanActive = false;
		const startSpan = vi.fn(<T>(_name: string, fn: () => T): T => {
			spanActive = true;
			const result = fn();
			if (result instanceof Promise) return result.finally(() => { spanActive = false; }) as T;
			spanActive = false;
			return result;
		});
		const telemetryService = {
			startSpan,
		} as unknown as TelemetryService;
		const onError = vi.fn((error: Error) => {
			expect(spanActive).toBe(true);
			expect(error).toBeInstanceOf(Error);
		});
		const originalError = new Error('failed');

		await expect(runQueueJob(telemetryService, 'Queue: test', async () => {
			throw originalError;
		}, onError)).rejects.toBe(originalError);

		expect(onError).toHaveBeenCalledOnce();
		expect(spanActive).toBe(false);
	});

	// 旗鯖fork: ジョブを後の時刻へ回すのは失敗ではない
	test('passes DelayedError to the queue without treating it as a failure', async () => {
		const spanFailed = vi.fn();
		const telemetryService = {
			startSpan: <T>(_name: string, fn: () => T): T => (fn() as Promise<unknown>).catch(error => {
				spanFailed(error);
				throw error;
			}) as T,
		} as unknown as TelemetryService;
		const onError = vi.fn();
		const delayed = new DelayedError();

		await expect(runQueueJob(telemetryService, 'Queue: test', async () => {
			throw delayed;
		}, onError)).rejects.toBe(delayed);

		expect(onError).not.toHaveBeenCalled();
		expect(spanFailed).not.toHaveBeenCalled();
	});
});
