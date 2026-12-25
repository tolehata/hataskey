/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { QueueService } from '@/core/QueueService.js';

afterEach(() => { vi.restoreAllMocks(); });

test('schedules the notification email digest at 8, 12 and 20 o\'clock JST, and only it gets a time zone', async () => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const createQueue = () => ({
		upsertJobScheduler: vi.fn(async () => ({})),
		getJobSchedulers: vi.fn(async () => []),
		removeJobScheduler: vi.fn(async () => true),
	});
	const systemQueue = createQueue();
	const systemDailyQueue = createQueue();
	const other = {} as never;
	const service = new QueueService(
		{} as never, systemQueue as never,
		other, other, other, other, other, other, other, other, other, other, other, other,
		systemDailyQueue as never,
	);
	await service.onModuleInit();

	expect(systemQueue.upsertJobScheduler).toHaveBeenCalledWith(
		'sendNotificationEmailDigest',
		{ pattern: '0 8,12,20 * * *', immediately: false, tz: 'Asia/Tokyo' },
		expect.objectContaining({ name: 'sendNotificationEmailDigest' }),
	);
	const calls = [...systemQueue.upsertJobScheduler.mock.calls, ...systemDailyQueue.upsertJobScheduler.mock.calls] as unknown as [string, Record<string, unknown>, unknown][];
	for (const [name, repeat] of calls) {
		if (name === 'sendNotificationEmailDigest') continue;
		expect(repeat).not.toHaveProperty('tz');
	}
	expect(calls.length).toBeGreaterThan(1);
});
