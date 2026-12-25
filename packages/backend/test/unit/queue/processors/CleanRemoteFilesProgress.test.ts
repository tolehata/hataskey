/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import type * as Bull from 'bullmq';
import { CleanRemoteFilesProcessorService } from '@/queue/processors/CleanRemoteFilesProcessorService.js';

async function run(total: number, counted = total) {
	const files = Array.from({ length: total }, (_, i) => ({ id: String(i) }));
	const deleteFileSync = vi.fn(async () => {});
	let offset = 0;
	const service = Reflect.construct(CleanRemoteFilesProcessorService, [
		{ countBy: async () => counted, find: async ({ take }: { take: number }) => files.slice(offset, offset += take) },
		{ deleteFileSync },
		{ logger: { createSubLogger: () => ({ info: vi.fn(), succ: vi.fn() }) } },
	]) as CleanRemoteFilesProcessorService;
	const updateProgress = vi.fn();
	await service.process({ updateProgress } as unknown as Bull.Job<Record<string, unknown>>);
	expect(deleteFileSync).toHaveBeenCalledTimes(total);
	return updateProgress.mock.calls.map(call => call[0]);
}

describe('CleanRemoteFilesProcessorService', () => {
	test('進み具合を、消した数の割合（%）で伝える', async () => {
		expect(await run(20)).toEqual([40, 80, 100, 100]);
	});

	test('途中でファイルが増えても 100 を超えない', async () => {
		expect(await run(16, 8)).toEqual([100, 100, 100]);
	});

	test('ファイルが無ければ 100 だけを伝える', async () => {
		expect(await run(0)).toEqual([100]);
	});
});
