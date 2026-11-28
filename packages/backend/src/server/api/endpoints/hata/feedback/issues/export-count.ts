import ms from 'ms';
/*
 * 旗鯖fork(2026-11-24 利用者の裁定): HataFeed の書き出しの前に、選んだ範囲に当てはまるイシューの数だけを返す。
 *   書き出しは1時間に10回までなので、数えるのには使えない。条件は書き出し（issues/export）と同じ。
 */
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { FeedbackIssuesRepository } from '@/models/_.js';
import { FeedbackService } from '@/core/FeedbackService.js';
import { DI } from '@/di-symbols.js';
import { applyFeedbackExportFilter, feedbackExportRangeParams, parseFeedbackExportRange } from '@/misc/feedback-export-filter.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'read:account',
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			count: { type: 'integer', optional: false, nullable: false },
		},
	},
	errors: {
		accessDenied: { message: 'HataFeed is not available for your account.', code: 'HATAFEED_ACCESS_DENIED', id: 'c41a6f0e-9b1d-4d0b-8a55-3f1f5a7c2e01' },
		exportDenied: { message: 'Only the server staff or the project owner can export.', code: 'HATAFEED_EXPORT_DENIED', id: 'c41a6f0e-9b1d-4d0b-8a55-3f1f5a7c2e02' },
		invalidRange: { message: 'The export range is invalid.', code: 'HATAFEED_EXPORT_INVALID_RANGE', id: 'c41a6f0e-9b1d-4d0b-8a55-3f1f5a7c2e03' },
	},
	limit: { duration: ms('1min'), max: 120 },
} as const;

export const paramDef = {
	type: 'object',
	properties: { ...feedbackExportRangeParams },
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.feedbackIssuesRepository)
		private feedbackIssuesRepository: FeedbackIssuesRepository,

		private feedbackService: FeedbackService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if (!await this.feedbackService.canAccess(me.id)) throw new ApiError(meta.errors.accessDenied);

			const project = await this.feedbackService.findIssueProject(ps.projectId);
			const isStaff = await this.feedbackService.isStaff(me.id);
			if (project == null || (!isStaff && project.ownerId !== me.id)) throw new ApiError(meta.errors.exportDenied);
			const dates = parseFeedbackExportRange(ps);
			if (dates == null) throw new ApiError(meta.errors.invalidRange);

			return { count: await applyFeedbackExportFilter(this.feedbackIssuesRepository.createQueryBuilder('issue'), project.id, ps, dates, isStaff).getCount() };
		});
	}
}
