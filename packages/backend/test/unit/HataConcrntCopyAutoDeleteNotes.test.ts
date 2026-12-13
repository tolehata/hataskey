/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { AutoDeleteNotesProcessorService } from '@/queue/processors/AutoDeleteNotesProcessorService.js';

function build(markNotesDeleted: () => Promise<void>, noteIds = ['n1', 'n2']) {
	const queryBuilder = {
		where: vi.fn(() => queryBuilder),
		andWhere: vi.fn(() => queryBuilder),
		select: vi.fn(() => queryBuilder),
		limit: vi.fn(() => queryBuilder),
		getMany: vi.fn(async () => noteIds.map(id => ({ id }))),
	};
	const usersRepository = { findBy: vi.fn(async () => [{ id: 'alice', autoDeleteNotesAfterDays: 7, autoDeleteKeepFavorites: false }]) };
	const notesRepository = { createQueryBuilder: vi.fn(() => queryBuilder), delete: vi.fn(async () => undefined) };
	const logger = { info: vi.fn(), error: vi.fn(), succ: vi.fn() };
	const queueLoggerService = { logger: { createSubLogger: () => logger } };
	const copyService = { markNotesDeleted: vi.fn(markNotesDeleted) };
	const service = new AutoDeleteNotesProcessorService(
		usersRepository as never,
		notesRepository as never,
		{ gen: vi.fn(() => 'cutoff') } as never,
		queueLoggerService as never,
		copyService as never,
	);
	return { service, notesRepository, copyService, logger };
}

test('古いノートを自動で消すと、消したノートの写しの対応にまとめて印を付ける', async () => {
	const f = build(async () => undefined);
	const stats = await f.service.process({} as never);
	expect(f.notesRepository.delete).toHaveBeenCalledWith(['n1', 'n2']);
	expect(f.copyService.markNotesDeleted).toHaveBeenCalledTimes(1);
	expect(f.copyService.markNotesDeleted).toHaveBeenCalledWith(['n1', 'n2'], 'alice');
	expect(stats).toEqual({ deletedCount: 2, processedUsers: 1 });
});

test('印を付けるのが失敗しても（非同期・同期）、自動削除はそのまま続く', async () => {
	for (const mark of [async () => { throw new Error('db down'); }, () => { throw new Error('sync'); }]) {
		const f = build(mark as () => Promise<void>);
		await expect(f.service.process({} as never)).resolves.toEqual({ deletedCount: 2, processedUsers: 1 });
		expect(f.notesRepository.delete).toHaveBeenCalledTimes(1);
		expect(f.logger.error).not.toHaveBeenCalled();
	}
});

test('消すノートが無ければ、印も付けない', async () => {
	const f = build(async () => undefined, []);
	await f.service.process({} as never);
	expect(f.notesRepository.delete).not.toHaveBeenCalled();
	expect(f.copyService.markNotesDeleted).not.toHaveBeenCalled();
});
