/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { PostScheduledNoteProcessorService } from '@/queue/processors/PostScheduledNoteProcessorService.js';

function setup(deliveryTargets: unknown, failure = false, overrides: Record<string, unknown> = {}) {
	const draft = { id: 'draft', userId: 'owner', user: { id: 'owner' }, scheduledAt: new Date(), isActuallyScheduled: true,
		visibility: 'followers', visibleUserIds: ['recipient'], deliveryTargets, localOnly: false,
		text: '予約の本文', fileIds: [], hasPoll: false, renoteId: null, ...overrides };
	const drafts = { findOne: vi.fn().mockResolvedValue(draft), remove: vi.fn(), update: vi.fn().mockResolvedValue({ affected: 1 }) };
	const notes = { fetchAndCreate: failure ? vi.fn().mockRejectedValue(new Error('invalid audience')) : vi.fn().mockResolvedValue({ id: 'note' }) };
	const notifications = { createNotification: vi.fn() };
	const service = new PostScheduledNoteProcessorService(drafts as never, notes as never, notifications as never, { logger: { createSubLogger: () => ({}) } } as never);
	return { service, drafts, notes, notifications };
}

describe('scheduled audience preservation', () => {
	test.each([null, undefined, { mode: 'include', hosts: ['remote.example'] }, { mode: 'exclude', hosts: ['remote.example'] }])('passes saved targets unchanged: %j', async targets => {
		const current = setup(targets);
		await current.service.process({ data: { noteDraftId: 'draft' } } as never);
		expect(current.notes.fetchAndCreate).toHaveBeenCalledWith({ id: 'owner' }, expect.objectContaining({ deliveryTargets: targets, visibility: 'followers', visibleUserIds: ['recipient'], localOnly: false }));
		expect(current.drafts.remove).toHaveBeenCalledOnce();
		expect(current.notifications.createNotification).toHaveBeenCalledWith('owner', 'scheduledNotePosted', { noteId: 'note' });
	});
	test('retains the original draft and its delivery conditions if posting fails', async () => {
		const current = setup({ mode: 'exclude', hosts: ['remote.example'] }, true);
		await current.service.process({ data: { noteDraftId: 'draft' } } as never);
		expect(current.drafts.remove).not.toHaveBeenCalled();
		expect(current.notifications.createNotification).toHaveBeenCalledWith('owner', 'scheduledNotePostFailed', { noteDraftId: 'draft' });
	});
	test.each([{ isSuspended: true }, { movedToUri: 'https://remote.example/users/new' }])('unschedules but keeps the draft when the account can no longer post: %j', async state => {
		const user = { id: 'owner', isDeleted: false, isSuspended: false, movedToUri: null, ...state };
		const current = setup(null, false, { user });
		const { scheduledAt } = await current.drafts.findOne();
		await current.service.process({ data: { noteDraftId: 'draft' } } as never);
		expect(current.notes.fetchAndCreate).not.toHaveBeenCalled();
		expect(current.drafts.remove).not.toHaveBeenCalled();
		expect(current.drafts.update).toHaveBeenCalledWith({ id: 'draft', scheduledAt, isActuallyScheduled: true }, { isActuallyScheduled: false });
		expect(current.notifications.createNotification).toHaveBeenCalledWith('owner', 'scheduledNotePostFailed', { noteDraftId: 'draft' });

		// 予約がその間に変わっていたら、知らせない
		const changed = setup(null, false, { user });
		changed.drafts.update.mockResolvedValue({ affected: 0 });
		await changed.service.process({ data: { noteDraftId: 'draft' } } as never);
		expect(changed.notes.fetchAndCreate).not.toHaveBeenCalled();
		expect(changed.notifications.createNotification).not.toHaveBeenCalled();
	});
	test('does nothing for an account that is being deleted', async () => {
		const current = setup(null, false, { user: { id: 'owner', isDeleted: true, isSuspended: true, movedToUri: null } });
		await current.service.process({ data: { noteDraftId: 'draft' } } as never);
		expect(current.notes.fetchAndCreate).not.toHaveBeenCalled();
		expect(current.drafts.update).not.toHaveBeenCalled();
		expect(current.notifications.createNotification).not.toHaveBeenCalled();
	});
	// 旗鯖fork: ノートのイベントを廃止したので、イベントだけを付けていた予約には何も残らない
	test('fails instead of posting an empty note, and still posts files, polls and quotes without text', async () => {
		const empty = setup(null, false, { text: null });
		await empty.service.process({ data: { noteDraftId: 'draft' } } as never);
		expect(empty.notes.fetchAndCreate).not.toHaveBeenCalled();
		expect(empty.drafts.remove).not.toHaveBeenCalled();
		expect(empty.notifications.createNotification).toHaveBeenCalledWith('owner', 'scheduledNotePostFailed', { noteDraftId: 'draft' });
		for (const kept of [{ fileIds: ['file'] }, { hasPoll: true, pollChoices: ['a', 'b'] }, { renoteId: 'quoted' }]) {
			const current = setup(null, false, { text: null, ...kept });
			await current.service.process({ data: { noteDraftId: 'draft' } } as never);
			expect(current.notes.fetchAndCreate).toHaveBeenCalledOnce();
		}
	});
});
