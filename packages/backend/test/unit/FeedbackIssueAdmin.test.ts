/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed のイシューの管理に足した API。担当者を決められる人（プロジェクトごと）と、書き出しの件数。

import { beforeAll, describe, expect, test, vi } from 'vitest';
import { DataSource } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';
import { entities } from '@/postgres.js';
import { FeedbackService } from '@/core/FeedbackService.js';
import { MiFeedbackIssue } from '@/models/FeedbackIssue.js';
import GrantEndpoint from '@/server/api/endpoints/hata/feedback/moderators/grant.js';
import RevokeEndpoint from '@/server/api/endpoints/hata/feedback/moderators/revoke.js';
import UpdateProjectEndpoint from '@/server/api/endpoints/hata/feedback/projects/update.js';
import ExportCountEndpoint from '@/server/api/endpoints/hata/feedback/issues/export-count.js';

type Permission = 'admin' | 'moderator';

function service(permission: Permission): FeedbackService {
	const target = Object.create(FeedbackService.prototype) as FeedbackService;
	Object.assign(target, {
		roleService: {
			isAdministrator: async ({ id }: { id: string }) => id === 'admin',
			isModerator: async ({ id }: { id: string }) => id === 'admin' || id === 'mod',
		},
		feedbackProjectsRepository: { findOneBy: async () => ({ id: 'p', assignPermission: permission }), findOne: async () => ({ id: 'official', assignPermission: permission }) },
	});
	return target;
}

function call(endpoint: object, ps: Record<string, unknown>, userId: string): Promise<unknown> {
	return (endpoint as { exec: (ps: unknown, me: unknown, token: unknown) => Promise<unknown> }).exec.call(endpoint, ps, { id: userId }, null);
}

describe('HataFeed の担当者を決められる人', () => {
	test.each<[Permission, string | null, boolean]>([
		['admin', 'admin', true], ['admin', 'mod', false], ['admin', 'delegate', false], ['admin', null, false],
		['moderator', 'admin', true], ['moderator', 'mod', true], ['moderator', 'delegate', false], ['moderator', null, false],
	])('プロジェクトの設定が %s のとき、%s は %s', async (permission, userId, expected) => {
		expect(await service(permission).canAssignIssue(userId, { projectId: 'p' })).toBe(expected);
		// プロジェクトの無い古いイシューは、初期プロジェクトの設定
		expect(await service(permission).canAssignIssue(userId, { projectId: null })).toBe(expected);
	});

	test.each([['grant', GrantEndpoint], ['revoke', RevokeEndpoint]] as const)('%s は、決められない人には何もしない', async (_name, Endpoint) => {
		const change = vi.fn(async () => {});
		const make = (allowed: boolean) => new Endpoint({ findOneBy: async () => ({ id: 'i', projectId: 'p' }) } as never, { canAssignIssue: async () => allowed, grantModerator: change, revokeModerator: change } as never);
		await expect(call(make(false), { issueId: 'i', userId: 'u' }, 'mod')).rejects.toMatchObject({ code: 'HATAFEED_ASSIGN_DENIED' });
		expect(change).not.toHaveBeenCalled();
		await call(make(true), { issueId: 'i', userId: 'u' }, 'mod');
		expect(change).toHaveBeenCalledTimes(1);
	});

	test('この設定を変えられるのは管理者だけ（変えないときは、モデレーターもほかの項目を保存できる）', async () => {
		const updateProject = vi.fn(async () => {});
		const make = () => new UpdateProjectEndpoint({ findOneBy: async () => ({ id: 'p', assignPermission: 'admin' }) } as never, { packProject: async () => ({}) } as never, { canAccess: async () => true, isStaff: async () => true, isAdmin: async (id: string) => id === 'admin', updateProject } as never);
		await expect(call(make(), { projectId: 'p', assignPermission: 'moderator' }, 'mod')).rejects.toMatchObject({ code: 'HATAFEED_PROJECT_ADMIN_ONLY' });
		expect(updateProject).not.toHaveBeenCalled();
		await call(make(), { projectId: 'p', name: '新しい名前', assignPermission: 'admin' }, 'mod');
		expect(updateProject).toHaveBeenLastCalledWith('p', { name: '新しい名前', assignPermission: 'admin' });
		await call(make(), { projectId: 'p', assignPermission: 'moderator' }, 'admin');
		expect(updateProject).toHaveBeenLastCalledWith('p', { assignPermission: 'moderator' });
	});
});

describe('HataFeed の書き出しの件数', () => {
	const db = new DataSource({ type: 'postgres', entities });

	beforeAll(async () => { await (db as unknown as { buildMetadatas: () => Promise<void> }).buildMetadatas(); });

	function make(options: { staff?: boolean; owner?: boolean } = {}) {
		let query = '';
		let parameters: Record<string, unknown> = {};
		const endpoint = new ExportCountEndpoint(
			{
				createQueryBuilder: (alias: string) => {
					const builder = db.createQueryBuilder(MiFeedbackIssue, alias) as SelectQueryBuilder<MiFeedbackIssue>;
					vi.spyOn(builder, 'getCount').mockImplementation(async () => { query = builder.getQuery(); parameters = builder.getParameters(); return 7; });
					return builder;
				},
			} as never,
			{ canAccess: async () => true, findIssueProject: async () => ({ id: 'p', ownerId: options.owner ? 'me' : 'other' }), isStaff: async () => options.staff === true } as never,
		);
		return { endpoint, query: () => query, parameters: () => parameters };
	}

	const base = { closedState: 'all', includeClosed: true };

	test('書き出しと同じ条件で数える', async () => {
		const target = make({ staff: true });
		expect(await call(target.endpoint, { ...base, numberFrom: 3, numberTo: 40, createdFrom: '2026-11-01T00:00:00.000Z', closedState: 'open', statuses: ['open', 'planned'], categories: ['bug'] }, 'me')).toEqual({ count: 7 });
		for (const part of ['"issue"."number" >= :numberFrom', '"issue"."number" <= :numberTo', '"issue"."createdAt" >= :createdFrom', '"issue"."closed" = FALSE', '"issue"."status" IN (:...statuses)', '"issue"."category" IN (:...categories)']) expect(target.query()).toContain(part);
		expect(target.query()).not.toContain(':createdTo');
		expect(target.query()).not.toContain('securityCategory');
		expect(target.parameters()).toMatchObject({ projectId: 'p', numberFrom: 3, numberTo: 40 });
	});

	test('スタッフでもプロジェクトの作成者でもない人は数えられない。作成者にはセキュリティ対応を数えない', async () => {
		await expect(call(make().endpoint, base, 'me')).rejects.toMatchObject({ code: 'HATAFEED_EXPORT_DENIED' });
		const owner = make({ owner: true });
		await call(owner.endpoint, base, 'me');
		expect(owner.query()).toContain('"issue"."category" != :securityCategory');
	});

	test.each([
		[{ numberFrom: 5, numberTo: 2 }],
		[{ createdFrom: '2026-11-02T00:00:00.000Z', createdTo: '2026-11-01T00:00:00.000Z' }],
		[{ createdFrom: '2026-99-99T00:00:00.000Z' }],
	])('範囲が逆さ・日付が正しくないときは断る（%j）', async range => {
		await expect(call(make({ staff: true }).endpoint, { ...base, ...range }, 'me')).rejects.toMatchObject({ code: 'HATAFEED_EXPORT_INVALID_RANGE' });
	});
});
