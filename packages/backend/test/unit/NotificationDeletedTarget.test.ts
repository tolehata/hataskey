/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EntityNotFoundError } from 'typeorm';
import { describe, expect, test, vi } from 'vitest';
import { NotificationEntityService } from '@/core/entities/NotificationEntityService.js';
import type { MiGroupedNotification, MiNotification } from '@/models/Notification.js';

const at = '2026-12-26T00:00:00.000Z';
const make = <T = MiNotification>(id: string, type: string, data: object = {}) => ({ id, createdAt: at, type, ...data }) as T;
const grouped = (id: string, type: string, data: object) => make<MiGroupedNotification>(id, type, data);

/** alice・role だけがいて、gone は消えている */
function fixture() {
	const users = [{ id: 'alice', host: null, isSuspended: false }];
	const packUser = vi.fn(async (id: string) => {
		const user = users.find(x => x.id === id);
		if (user == null) throw new EntityNotFoundError('MiUser', { id });
		return user;
	});
	const packRole = vi.fn(async (id: string) => {
		if (id !== 'role') throw new EntityNotFoundError('MiRole', { id });
		return { id };
	});
	const note = { id: 'note', userId: 'alice' };
	const services: Record<string, object> = {
		UserEntityService: { pack: packUser, packMany: async (list: object[]) => list },
		RoleEntityService: { pack: packRole },
		NoteEntityService: { pack: async () => note, packMany: async (list: object[]) => list, filterChannelVisibleNotes: async (list: object[]) => list },
	};
	const service = new NotificationEntityService(
		{ get: (name: string) => services[name] } as never,
		{ find: async () => [note] } as never, { find: async () => users } as never,
		{} as never, {} as never, {} as never,
		{ userMutingsCache: { fetch: async () => new Set() }, userProfileCache: { fetch: async () => ({ mutedInstances: [] }) } } as never,
	);
	service.onModuleInit();
	return { service, packUser, packRole };
}

const ids = (list: { id: string }[]) => list.map(x => x.id);

describe('消えたロールの通知', () => {
	const gone = make('n1', 'roleAssigned', { roleId: 'gone' });
	const kept = make('n2', 'roleAssigned', { roleId: 'role' });
	const other = make('n3', 'test');

	test('その通知だけを飛ばし、ほかの通知は一覧に残す', async () => {
		const { service } = fixture();
		expect(await service.pack(gone, 'me', {})).toBeNull();
		expect(await service.pack(kept, 'me', {})).toMatchObject({ id: 'n2', role: { id: 'role' } });
		expect(ids(await service.packMany([gone, kept, other], 'me'))).toEqual(['n2', 'n3']);
		expect(ids(await service.packGroupedMany([gone, kept, other], 'me'))).toEqual(['n2', 'n3']);
	});

	test('未読の件数にも数えない', async () => {
		const { service } = fixture();
		expect([...await service.filterVisibleIds([gone, kept, other], 'me')].sort()).toEqual(['n2', 'n3']);
	});

	test('DB の失敗は「無い」と扱わず、そのまま投げる', async () => {
		const { service, packRole } = fixture();
		packRole.mockRejectedValue(new Error('connection refused'));
		await expect(service.pack(kept, 'me', {})).rejects.toThrow('connection refused');
		await expect(service.packMany([kept, other], 'me')).rejects.toThrow('connection refused');
	});
});

describe('消えた利用者の通知', () => {
	const renoted = (userIds: string[]) => grouped('g1', 'renote:grouped', { noteId: 'note', userIds });
	const posted = (notifierIds: string[]) => grouped('g2', 'note:grouped', { noteIds: ['note'], notifierIds });
	const other = make('n3', 'test');

	test('まとめたリノートは、残っている人だけで出し、全員消えていれば飛ばす', async () => {
		const { service } = fixture();
		expect(await service.packGroupedMany([renoted(['gone', 'alice']), other], 'me')).toMatchObject([{ id: 'g1', users: [{ id: 'alice' }] }, { id: 'n3' }]);
		expect(ids(await service.packGroupedMany([renoted(['gone']), other], 'me'))).toEqual(['n3']);
	});

	test('まとめた投稿は、投稿した人が消えていれば飛ばす', async () => {
		const { service, packUser } = fixture();
		packUser.mockRejectedValue(new EntityNotFoundError('MiUser', { id: 'alice' }));
		expect(await service.pack(posted(['alice']), 'me', {})).toBeNull();
	});

	test('1 件だけを作るときも、確かめたあとに消えた人なら飛ばす', async () => {
		const { service, packUser } = fixture();
		const followed = make('n4', 'follow', { notifierId: 'alice' });
		expect(await service.pack(followed, 'me', {})).toMatchObject({ id: 'n4', user: { id: 'alice' } });
		packUser.mockRejectedValue(new EntityNotFoundError('MiUser', { id: 'alice' }));
		expect(await service.pack(followed, 'me', {})).toBeNull();
		packUser.mockRejectedValue(new Error('connection refused'));
		await expect(service.pack(followed, 'me', {})).rejects.toThrow('connection refused');
		await expect(service.packGroupedMany([renoted(['gone'])], 'me')).rejects.toThrow('connection refused');
	});
});
