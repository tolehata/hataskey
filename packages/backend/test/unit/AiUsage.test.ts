// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it, vi } from 'vitest';
import { note } from 'cherrypick-js';
import { validateAiUsage } from '@/misc/ai-usage.js';
import { NoteCreateService } from '@/core/NoteCreateService.js';
import { NoteUpdateService } from '@/core/NoteUpdateService.js';
import { NoteDraftService } from '@/core/NoteDraftService.js';
import NotesCreate from '@/server/api/endpoints/notes/create.js';
import NotesUpdate from '@/server/api/endpoints/notes/update.js';
import DraftCreate from '@/server/api/endpoints/notes/drafts/create.js';
import DraftUpdate from '@/server/api/endpoints/notes/drafts/update.js';
import { RoleService } from '@/core/RoleService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { PostScheduledNoteProcessorService } from '@/queue/processors/PostScheduledNoteProcessorService.js';

const author = { id: 'u', host: null, username: 'alice', isCat: false, isBot: false };
const image = { id: 'a', type: 'image/png', userId: 'u', comment: '竹林' };
const aiUsage: note.AiUsage = { text: 'partial', images: [{ fileId: 'a', scope: 'full' }], append: false };
const roleService = { getUserPolicies: vi.fn(async () => ({ canUseAiUsage: false, noteDraftLimit: 5, scheduledNoteLimit: 5 })) };
const denied = { code: 'AI_USAGE_DENIED', kind: 'permission' };

describe('AI usage declarations', () => {
	it('honors the highest priority and denies a tie', async () => {
		const role = (priority: number, value: boolean) => ({ policies: { canUseAiUsage: { priority, value, useDefault: false } } });
		const roles = [role(0, true), role(0, false)];
		const service: RoleService = Object.setPrototypeOf({
			meta: { policies: {} }, config: { maxFileSize: 1024 }, getUserRoles: async () => roles,
		}, RoleService.prototype);
		expect((await service.getUserPolicies('u')).canUseAiUsage).toBe(false);
		roles.push(role(2, true));
		expect(await service.getUserPolicies('u')).toMatchObject({ canUseAiUsage: true, canUseNoteCharm: false });
	});

	it('does not trust flags submitted directly to any of the four write endpoints', async () => {
		const service: NoteCreateService = Object.setPrototypeOf({ roleService }, NoteCreateService.prototype);
		const edit: NoteUpdateService = Object.setPrototypeOf({ roleService }, NoteUpdateService.prototype);
		const drafts: NoteDraftService = Object.setPrototypeOf({
			roleService, noteDraftsRepository: { countBy: async () => 0, findOneBy: async () => ({ userId: author.id }) },
		}, NoteDraftService.prototype);
		const create = new NotesCreate({} as never, service);
		const update = new NotesUpdate({} as never, { getNote: async () => ({ userId: author.id }) } as never,
			{ isChannelVisibleForMe: async () => true } as never, edit);
		const params = { text: '竹', cw: null, aiUsage: { text: 'partial', append: false } };
		await expect(create.exec({ ...params }, author as never, null, null)).rejects.toMatchObject(denied);
		await expect(update.exec({ ...params, noteId: 'n' }, author as never, null, null)).rejects.toMatchObject(denied);
		await expect(new DraftCreate(drafts, {} as never).exec({ ...params }, author as never, null, null)).rejects.toMatchObject(denied);
		await expect(new DraftUpdate(drafts, {} as never).exec({ ...params, draftId: 'd' }, author as never, null, null)).rejects.toMatchObject(denied);
		await expect(create.exec({ ...params, aiUsage: { text: 'invalid' } }, author as never, null, null))
			.rejects.toMatchObject({ code: 'INVALID_PARAM' });
	});

	it('denies create and edit even for direct callers', async () => {
		const create: NoteCreateService = Object.setPrototypeOf({ roleService }, NoteCreateService.prototype);
		const edit: NoteUpdateService = Object.setPrototypeOf({ roleService }, NoteUpdateService.prototype);
		await expect(create.create(author, { text: 'a', aiUsage })).rejects.toMatchObject(denied);
		await expect(edit.update(author, { text: 'a', aiUsage }, { userId: author.id } as never)).rejects.toMatchObject(denied);
		await expect(edit.update(author, { text: 'b', aiUsage: null }, { userId: author.id, aiUsage } as never)).rejects.toMatchObject(denied);
		await expect(edit.update(author, { text: 'b' }, { userId: author.id, aiUsage } as never)).rejects.toMatchObject(denied);
	});

	it('checks stored scope when updating a draft and rejects a new scheduled draft', async () => {
		const draft = { text: 'abc', aiUsage, isActuallyScheduled: true, scheduledAt: new Date(Date.now() + 60000) };
		const service: NoteDraftService = Object.setPrototypeOf({
			roleService, noteDraftsRepository: { countBy: async () => 0, findOneBy: async () => draft },
		}, NoteDraftService.prototype);
		await expect(service.create(author as never, draft as never)).rejects.toMatchObject(denied);
		await expect(service.update(author as never, 'draft', { aiUsage: null })).rejects.toMatchObject(denied);
		await expect(service.update(author as never, 'draft', { text: 'new' })).rejects.toMatchObject(denied);
	});

	it('rechecks policy at delivery time and keeps the draft after revocation', async () => {
		roleService.getUserPolicies.mockClear();
		const draft = {
			id: 'd', user: author, userId: author.id, text: 'a', aiUsage: { text: 'partial' },
			fileIds: [], visibleUserIds: [], scheduledAt: new Date(), isActuallyScheduled: true,
		};
		const remove = vi.fn();
		const createNotification = vi.fn();
		const processor: PostScheduledNoteProcessorService = Object.setPrototypeOf({
			noteDraftsRepository: { findOne: async () => draft, remove },
			notificationService: { createNotification },
			noteCreateService: Object.setPrototypeOf({ roleService }, NoteCreateService.prototype),
		}, PostScheduledNoteProcessorService.prototype);
		await processor.process({ data: { noteDraftId: draft.id } } as never);
		expect(roleService.getUserPolicies).toHaveBeenCalledWith(author.id);
		expect(remove).not.toHaveBeenCalled();
		expect(createNotification).toHaveBeenCalledWith(author.id, 'scheduledNotePostFailed', { noteDraftId: draft.id });
	});

	it('rejects empty targets, invalid offsets, duplicate, absent, foreign and non-image attachments', () => {
		const check = (usage: note.AiUsage, files = [image]) => validateAiUsage(usage, true, author.id, '🌿', files);
		check({ ...aiUsage, offset: 2 });
		expect(() => check({})).toThrow();
		for (const offset of [-1, 1, 3]) expect(() => check({ ...aiUsage, offset })).toThrow();
		expect(() => check({ images: [...aiUsage.images!, ...aiUsage.images!] })).toThrow();
		expect(() => check(aiUsage, [])).toThrow();
		expect(() => check(aiUsage, [{ ...image, userId: 'other' }])).toThrow();
		expect(() => check(aiUsage, [{ ...image, type: 'video/webm' }])).toThrow();
	});

	it('always labels ActivityPub content, source and targeted captions without changing Drive', async () => {
		const service: ApRendererService = Object.setPrototypeOf({
			config: { url: 'https://local.example' },
			userEntityService: { genLocalUserUri: () => 'https://local.example/users/u' },
			driveFilesRepository: { findBy: async () => [image, { ...image, id: 'b' }] },
			idService: { parse: () => ({ date: new Date() }) },
			apMfmService: { getNoteHtml: ({ text }: { text: string }) => ({ content: text, noMisskeyContent: true }) },
			renderDocument: () => ({ type: 'Document' }), getEmojis: async () => [],
		}, ApRendererService.prototype);
		const rendered = await service.renderNote({
			id: 'n', userId: 'u', visibility: 'public', text: '竹', aiUsage,
			fileIds: ['a', 'b'], mentions: [], mentionedRemoteUsers: '[]', tags: [],
		} as never);
		const content = '竹\n[一部に生成AIを使用]';
		expect(rendered).toMatchObject({
			content, _misskey_content: content, source: { content },
			attachment: [{ name: '竹林\n[すべてに生成AIを使用]' }, { name: '竹林' }],
		});
		expect(image.comment).toBe('竹林');
		expect(note.aiText('竹', aiUsage, false)).toBe('竹');
		expect(note.aiCaption(image.comment, 'a', aiUsage, false)).toBe('竹林');
	});
});
