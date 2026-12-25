/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { NoteDeleteService } from '@/core/NoteDeleteService.js';
import type { MiNote } from '@/models/Note.js';

function build(markNoteDeleted: () => Promise<void>) {
	const notesRepository = { delete: vi.fn(async () => undefined), decrement: vi.fn(async () => undefined), findOneBy: vi.fn(async () => null) };
	const trendingService = { clearNoteScore: vi.fn(async () => undefined), addToRanking: vi.fn(async () => undefined) };
	const copyService = { markNoteDeleted: vi.fn(markNoteDeleted) };
	const userEntityService = { isLocalUser: vi.fn(() => false), isRemoteUser: vi.fn(() => false) };
	const searchService = { unindexNote: vi.fn() };
	const globalEventService = { publishNoteStream: vi.fn() };
	const stub = {} as never;
	const service = new NoteDeleteService(
		{ url: 'https://example.test' } as never,
		{ enableChartsForRemoteUser: false, enableStatsForFederatedInstances: false } as never,
		stub,
		notesRepository as never,
		stub,
		userEntityService as never,
		globalEventService as never,
		stub, stub, stub, stub,
		searchService as never,
		stub,
		{ update: vi.fn() } as never,
		{ update: vi.fn() } as never,
		stub,
		trendingService as never,
		copyService as never,
		stub, stub, stub,
	);
	return { service, notesRepository, copyService };
}

const note = { id: 'n1', userId: 'alice', replyId: null, renoteId: null, text: 'a', fileIds: [] } as unknown as MiNote;
const local = { id: 'alice', uri: null, host: null, isBot: false };
const remote = { id: 'bob', uri: 'https://r.test/u/bob', host: 'r.test', isBot: false };

test('ローカルのユーザーのノートを消すと、写しの対応に印を付ける', async () => {
	const f = build(async () => undefined);
	await f.service.delete(local, note);
	expect(f.copyService.markNoteDeleted).toHaveBeenCalledTimes(1);
	expect(f.copyService.markNoteDeleted).toHaveBeenCalledWith('n1', 'alice');
	expect(f.notesRepository.delete).toHaveBeenCalledWith({ id: 'n1', userId: 'alice' });
});

test('印を付けるのが投げても、ノートは消える', async () => {
	const f = build(async () => { throw new Error('db down'); });
	await expect(f.service.delete(local, note)).resolves.toBeUndefined();
	expect(f.notesRepository.delete).toHaveBeenCalledTimes(1);
});

test('同期で投げても、ノートは消える', async () => {
	const f = build(() => { throw new Error('sync'); });
	await expect(f.service.delete(local, note)).resolves.toBeUndefined();
	expect(f.notesRepository.delete).toHaveBeenCalledTimes(1);
});

test('リモートのユーザーでは印を付けない', async () => {
	const f = build(async () => undefined);
	await f.service.delete(remote, note, true);
	expect(f.copyService.markNoteDeleted).not.toHaveBeenCalled();
	expect(f.notesRepository.delete).toHaveBeenCalledTimes(1);
});
