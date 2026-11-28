/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { FeedbackService } from '@/core/FeedbackService.js';
import DeleteProject, { meta } from '@/server/api/endpoints/hata/feedback/projects/delete.js';
import CreateIssue from '@/server/api/endpoints/hata/feedback/issues/create.js';

describe('HataFeed initial project', () => {
	test('削除はスタッフが実行し、プロジェクト自身の削除を DB に任せる', async () => {
		const projects = {
			findOneBy: vi.fn().mockResolvedValue({ id: 'starter', isOfficial: true }),
			delete: vi.fn().mockResolvedValue({ affected: 1 }),
		};
		const issues = { delete: vi.fn() };
		const service: FeedbackService = Object.assign(Object.create(FeedbackService.prototype), {
			feedbackProjectsRepository: projects,
			feedbackIssuesRepository: issues,
			roleService: {
				isModerator: ({ id }: { id: string }) => Promise.resolve(id === 'staff'),
				getUserPolicies: () => Promise.resolve({ canAccessHataFeed: true }),
			},
		});
		const endpoint = new DeleteProject(service);

		expect(meta).toHaveProperty('secure', true);
		await expect(endpoint.exec({ projectId: 'starter' }, { id: 'viewer' } as never, null, null))
			.rejects.toMatchObject({ code: 'HATAFEED_PROJECT_STAFF_ONLY' });
		expect(projects.delete).not.toHaveBeenCalled();
		await endpoint.exec({ projectId: 'starter' }, { id: 'staff' } as never, null, null);
		expect(projects.delete).toHaveBeenCalledExactlyOnceWith('starter');
		expect(issues.delete).not.toHaveBeenCalled();

		projects.delete.mockResolvedValueOnce({ affected: 0 });
		await expect(endpoint.exec({ projectId: 'starter' }, { id: 'staff' } as never, null, null))
			.rejects.toMatchObject({ code: 'HATAFEED_NO_SUCH_PROJECT' });
	});

	test('既定のプロジェクトを ID に解決し、削除後や閲覧できないときは起票しない', async () => {
		const project = { id: 'starter', name: '改名したプロジェクト', isOfficial: true };
		const projects = { findOne: vi.fn().mockResolvedValue(project) };
		const service: FeedbackService = Object.assign(Object.create(FeedbackService.prototype), { feedbackProjectsRepository: projects });
		const canViewProject = vi.fn().mockResolvedValue(true);
		const createIssue = vi.fn().mockResolvedValue('newissue');
		const endpoint = new CreateIssue({ packIssue: vi.fn().mockResolvedValue({ id: 'newissue' }) } as never, {
			findIssueProject: service.findIssueProject,
			canAccess: vi.fn().mockResolvedValue(true),
			canViewProject,
			createIssue,
		} as never);
		const viewer = { id: 'viewer' } as never;
		await endpoint.exec({ title: 'タイトル' }, viewer, null, null);
		expect(projects.findOne).toHaveBeenCalledWith({ where: { isOfficial: true }, order: { id: 'DESC' } });
		expect(createIssue).toHaveBeenCalledExactlyOnceWith(viewer, expect.objectContaining({ project }));

		canViewProject.mockResolvedValueOnce(false);
		await expect(endpoint.exec({ title: 'タイトル', projectId: null }, viewer, null, null))
			.rejects.toMatchObject({ code: 'HATAFEED_NO_SUCH_PROJECT' });
		projects.findOne.mockResolvedValueOnce(null);
		await expect(endpoint.exec({ title: 'タイトル' }, viewer, null, null))
			.rejects.toMatchObject({ code: 'HATAFEED_NO_SUCH_PROJECT' });
		expect(createIssue).toHaveBeenCalledTimes(1);
	});
});
