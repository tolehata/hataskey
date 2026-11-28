/*
 * 旗鯖fork: HataFeed の Issue 個別のモデレーター対処権限を付与する。管理者と、プロジェクトの設定で許されたモデレーターだけ。
 */
import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { FeedbackIssuesRepository } from '@/models/_.js';
import { FeedbackService } from '@/core/FeedbackService.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 旗鯖fork(2026-11-24 利用者の裁定): プロジェクトの設定が「モデレーター」ならモデレーターもできる。実際の判定は canAssignIssue。
	requireModerator: true,
	// 旗鯖fork: kind が permissions enum の要素ではないため、IEndpointMeta の union を
	// secure(サードパーティアプリからの呼び出し不可)側で満たす。サードパーティアプリからは呼べないまま。
	secure: true,
	kind: 'write:admin',
	errors: {
		accessDenied: { message: 'You cannot assign moderators of this issue.', code: 'HATAFEED_ASSIGN_DENIED', id: 'c41a6f0e-9b1d-4d0b-8a55-3f1f5a7c2e05' },
		noSuchIssue: { message: 'No such issue.', code: 'NO_SUCH_ISSUE', id: 'a6b7c834-c2bb-4365-bf50-1425a647596a' },
	},
	// 旗鯖fork(セキュリティ): 管理操作だが連続実行の正当性もあるため、1分60回まで。
	limit: { duration: ms('1min'), max: 60 },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		issueId: { type: 'string', format: 'misskey:id' },
		userId: { type: 'string', format: 'misskey:id' },
	},
	required: ['issueId', 'userId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.feedbackIssuesRepository)
		private feedbackIssuesRepository: FeedbackIssuesRepository,

		private feedbackService: FeedbackService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const issue = await this.feedbackIssuesRepository.findOneBy({ id: ps.issueId });
			if (issue == null) throw new ApiError(meta.errors.noSuchIssue);
			if (!await this.feedbackService.canAssignIssue(me.id, issue)) throw new ApiError(meta.errors.accessDenied);
			await this.feedbackService.grantModerator(me, issue, ps.userId);
		});
	}
}
