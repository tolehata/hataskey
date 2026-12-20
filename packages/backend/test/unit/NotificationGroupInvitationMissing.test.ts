/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EntityNotFoundError } from 'typeorm';
import { describe, expect, test, vi } from 'vitest';
import { NotificationEntityService } from '@/core/entities/NotificationEntityService.js';
import type { MiNotification } from '@/models/Notification.js';

function fixture() {
	const users = [{ id: 'inviter', host: null }];
	const userEntity = {
		pack: vi.fn(async (id: string) => users.find(user => user.id === id)),
		packMany: vi.fn(async () => users),
	};
	const invitationEntity = {
		pack: vi.fn(async (id: string) => {
			if (id === 'gone') throw new EntityNotFoundError('UserGroupInvitation', id);
			return { id, group: { id: 'g', name: '旗の会' } };
		}),
	};
	const service = new NotificationEntityService(
		{ get: (name: string) => name === 'UserGroupInvitationEntityService' ? invitationEntity : userEntity } as never,
		{ find: vi.fn(async () => []) } as never, { find: async () => users } as never,
		{} as never, {} as never, {} as never, {} as never,
		{ userMutingsCache: { fetch: async () => new Set() }, userProfileCache: { fetch: async () => ({ mutedInstances: [] }) } } as never,
	);
	service.onModuleInit();
	const invited = (id: string, userGroupInvitationId: string): MiNotification => ({
		id, createdAt: new Date('2026-12-18').getTime(), type: 'groupInvited', notifierId: 'inviter', userGroupInvitationId,
	} as MiNotification);
	return { service, invited };
}

describe('groupInvited notification whose invitation was deleted', () => {
	test('pack drops it instead of throwing', async () => {
		const { service, invited } = fixture();
		expect(await service.pack(invited('n1', 'gone'), 'viewer', { checkValidNotifier: false })).toBeNull();
		expect(await service.pack(invited('n2', 'alive'), 'viewer', { checkValidNotifier: false })).toMatchObject({ type: 'groupInvited', invitation: { id: 'alive' } });
	});

	test('packMany keeps the other notifications', async () => {
		const { service, invited } = fixture();
		const result = await service.packMany([invited('n1', 'gone'), invited('n2', 'alive')], 'viewer');
		expect(result.map(x => x.id)).toEqual(['n2']);
	});
});
