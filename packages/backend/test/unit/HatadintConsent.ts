/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { unlink } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { mockDeep } from 'vitest-mock-extended';
import ConsentGet, { meta as getMeta } from '@/server/api/endpoints/hata/consent/get.js';
import ConsentUpdate, { meta as updateMeta } from '@/server/api/endpoints/hata/consent/update.js';
import ConsentList, { meta as listMeta } from '@/server/api/endpoints/admin/hata/consent-list.js';
import DriveCreate, { meta as driveMeta } from '@/server/api/endpoints/drive/files/create.js';
import type { MiLocalUser } from '@/models/User.js';
import type { MiUserProfile, MiMeta, UserProfilesRepository, UsersRepository, MiDriveFile } from '@/models/_.js';
import type { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import type { DriveService } from '@/core/DriveService.js';

vi.mock('node:fs', async (importOriginal) => ({
	...await importOriginal<typeof import('node:fs')>(),
	unlink: vi.fn(),
}));

const user = { id: 'owner' } as MiLocalUser;
const file = { name: 'canvas.png', path: '/tmp/hatadint-consent-unit-only.png' };

afterEach(() => {
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe('アカウント同意', () => {
	test('本人同意APIは第三者トークンを拒否し、一覧はモデレーターに限定する', () => {
		expect(getMeta).toMatchObject({ requireCredential: true, secure: true, kind: 'read:account' });
		expect(updateMeta).toMatchObject({ requireCredential: true, secure: true, kind: 'write:account' });
		expect(listMeta).toMatchObject({ requireCredential: true, requireModerator: true, secure: true, kind: 'read:admin:show-user' });
		expect(driveMeta).toMatchObject({ requireCredential: true, kind: 'write:drive' });
	});

	test.each([{}, { type: 'drawing' }])('廃止したお絵描きの同意は、種類を省いた取得も含めて受け付けない（%j）', async (params) => {
		const profiles = mockDeep<UserProfilesRepository>();
		await expect(new ConsentGet(profiles).exec({ ...params }, user, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		await expect(new ConsentUpdate(profiles, {} as import('@/core/RoleService.js').RoleService, {} as import('@/core/HataTermsService.js').HataTermsService).exec({ ...params, agree: true }, user, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(profiles.findOneByOrFail).not.toHaveBeenCalled();
		expect(profiles.update).not.toHaveBeenCalled();
	});

	test.each(['externalTl', 'customFont', 'mascot'])('既存の%sの取り消し処理を維持する', async (type) => {
		const profiles = mockDeep<UserProfilesRepository>();
		await new ConsentUpdate(profiles, {} as import('@/core/RoleService.js').RoleService, {} as import('@/core/HataTermsService.js').HataTermsService).exec({ type, agree: false }, user, null, null);
		const prefix = `hataConsent${type[0].toUpperCase()}${type.slice(1)}`;
		expect(profiles.update).toHaveBeenCalledWith(user.id, { [prefix]: false, [`${prefix}Date`]: null });
	});

	test.each([
		['drawing', true],
		['drawingPending', false],
	] as const)('管理一覧の%sフィルタと初回記録を返す', async (filter, agreed) => {
		const profiles = mockDeep<UserProfilesRepository>();
		const users = mockDeep<UsersRepository>();
		const userQuery = mockDeep<ReturnType<UsersRepository['createQueryBuilder']>>();
		const profileQuery = mockDeep<ReturnType<UserProfilesRepository['createQueryBuilder']>>();
		userQuery.where.mockReturnValue(userQuery);
		userQuery.andWhere.mockReturnValue(userQuery);
		userQuery.orderBy.mockReturnValue(userQuery);
		profileQuery.where.mockReturnValue(profileQuery);
		profileQuery.andWhere.mockReturnValue(profileQuery);
		users.createQueryBuilder.mockReturnValue(userQuery);
		profiles.createQueryBuilder.mockReturnValue(profileQuery);
		userQuery.getMany.mockResolvedValue([user]);
		profileQuery.getMany.mockResolvedValue([{ userId: user.id, hataConsentDrawing: agreed, hataConsentDrawingDate: agreed ? new Date('2026-09-09T00:00:00Z') : null, hataConsentDrawingVersion: agreed ? 'old' : null } as MiUserProfile]);
		const result = await new ConsentList(users, profiles).exec({ filter }, user, null, null);
		expect(userQuery.where).toHaveBeenCalledWith('user.host IS NULL');
		expect(userQuery.andWhere).toHaveBeenCalledWith('user.isDeleted = false');
		expect(profileQuery.andWhere).toHaveBeenCalledWith(`profile."hataConsentDrawing" = ${agreed}`);
		expect(result.users[0]).toMatchObject({ hataConsentDrawing: agreed, hataConsentDrawingDate: agreed ? '2026-09-09T00:00:00.000Z' : null, hataConsentDrawingVersion: agreed ? 'old' : null });
	});
});

describe('ドライブ保存', () => {
	function setup() {
		const drive = mockDeep<DriveService>();
		const entity = mockDeep<DriveFileEntityService>();
		entity.validateFileName.mockReturnValue(true);
		drive.addFile.mockResolvedValue({ id: 'saved' } as MiDriveFile);
		const endpoint = new DriveCreate({ enableIpLogging: false } as MiMeta, entity, drive);
		return { drive, entity, endpoint };
	}

	test('通常のアップロードは保存し、一時ファイルを消す', async () => {
		const { drive, endpoint } = setup();
		await endpoint.exec({}, user, null, null, file);
		expect(drive.addFile).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ user, path: file.path }));
		expect(unlink).toHaveBeenCalledOnce();
	});

	test('不正ファイル名は保存せず一時ファイルを1回だけ消す', async () => {
		const { drive, entity, endpoint } = setup();
		entity.validateFileName.mockReturnValue(false);
		await expect(endpoint.exec({ name: 'invalid/name.png' }, user, null, null, file)).rejects.toMatchObject({ code: 'INVALID_FILE_NAME' });
		expect(drive.addFile).not.toHaveBeenCalled();
		expect(unlink).toHaveBeenCalledOnce();
		expect(unlink).toHaveBeenCalledWith(file.path, expect.any(Function));
	});

	test('形の合わない値はスキーマで拒否し、一時ファイルを消す', async () => {
		const { drive, endpoint } = setup();
		await expect(endpoint.exec({ isSensitive: 'unknown' }, user, null, null, file)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(drive.addFile).not.toHaveBeenCalled();
		expect(unlink).toHaveBeenCalledOnce();
	});
});
