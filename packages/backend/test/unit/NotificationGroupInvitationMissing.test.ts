/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { NotificationEntityService } from '@/core/entities/NotificationEntityService.js';
import type { MiNotification } from '@/models/Notification.js';

function fixture() {
	const users = [{ id: 'inviter', host: null }];
	const userEntity = {
		pack: vi.fn(async (id: string) => users.find(user => user.id === id)),
		packMany: vi.fn(async () => users),
	};
	const service = new NotificationEntityService(
		{ get: () => userEntity } as never,
		{ find: vi.fn(async () => []) } as never, { find: async () => users } as never,
		{} as never, {} as never, {} as never,
		{ userMutingsCache: { fetch: async () => new Set() }, userProfileCache: { fetch: async () => ({ mutedInstances: [] }) } } as never,
	);
	service.onModuleInit();
	const at = new Date('2026-12-18').getTime();
	// ユーザーグループを廃止する前に Redis へ書かれた通知。型からは無くなっている
	const invited = { id: 'n1', createdAt: at, type: 'groupInvited', notifierId: 'inviter', userGroupInvitationId: 'invitation' } as unknown as MiNotification;
	const followed = { id: 'n2', createdAt: at, type: 'follow', notifierId: 'inviter' } as unknown as MiNotification;
	return { service, invited, followed };
}

describe('groupInvited notifications left in Redis after user groups were abolished', () => {
	test('pack drops them instead of throwing', async () => {
		const { service, invited, followed } = fixture();
		expect(await service.pack(invited, 'viewer', { checkValidNotifier: false })).toBeNull();
		expect(await service.pack(followed, 'viewer', { checkValidNotifier: false })).toMatchObject({ id: 'n2', type: 'follow' });
	});

	test('packMany keeps the other notifications', async () => {
		const { service, invited, followed } = fixture();
		expect((await service.packMany([invited, followed], 'viewer')).map(x => x.id)).toEqual(['n2']);
	});
});
