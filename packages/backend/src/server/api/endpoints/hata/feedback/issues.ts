/*
 * 旗鯖fork: HataFeed の Issue 一覧。旧クライアントの projectId 省略は初期プロジェクトへ。
 */
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { QueryService } from '@/core/QueryService.js';
import type { FeedbackIssuesRepository } from '@/models/_.js';
import { FeedbackEntityService } from '@/core/entities/FeedbackEntityService.js';
import { FeedbackService } from '@/core/FeedbackService.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { applyFeedbackIssueListFilter } from '@/misc/feedback-issue-list-filter.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'read:account',
	res: {
		type: 'array',
		optional: false, nullable: false,
		items: { type: 'object', optional: false, nullable: false },
	},
	errors: {
		accessDenied: {
			message: 'HataFeed is not available for your account.',
			code: 'HATAFEED_ACCESS_DENIED',
			id: 'b1c0e1a2-7f00-4e10-9a3c-0f1e2d3c4b5a',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		projectId: { type: 'string', format: 'misskey:id', nullable: true },
		category: { type: 'string', nullable: true },
		status: { type: 'string', nullable: true },
		// 旗鯖fork(2a): 作成者で絞り込む。
		createdById: { type: 'string', format: 'misskey:id', nullable: true },
		// 旗鯖fork: 検索。タイトル・説明・会話(コメント本文)を横断して絞り込む。
		query: { type: 'string', nullable: true },
		includeClosed: { type: 'boolean', default: false },
		order: { type: 'string', enum: ['pinned', 'recent'], default: 'pinned' },
		// 旗鯖fork(2026-11-24 利用者の裁定): 新しいデザインの並べ替え（固定は常に先頭）・状態のまとめ・担当未定。
		//   並べ替えは ID のカーソルでは追えないので、offset でページを送る（sort を渡したときは sinceId / untilId を使わない）
		sort: { type: 'string', enum: ['new', 'old', 'updated', 'agreements', 'comments'] },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
		statuses: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 32 } },
		assignment: { type: 'string', enum: ['unassigned', null], nullable: true },
		// 旗鯖fork(2026-11-24 利用者の裁定): 回答あり（質問の印のあとに起票者がコメントしたもの）
		answered: { type: 'boolean', default: false },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
		sinceId: { type: 'string', format: 'misskey:id' },
		untilId: { type: 'string', format: 'misskey:id' },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.feedbackIssuesRepository)
		private feedbackIssuesRepository: FeedbackIssuesRepository,

		private queryService: QueryService,
		private feedbackEntityService: FeedbackEntityService,
		private feedbackService: FeedbackService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if (!await this.feedbackService.canAccess(me.id)) throw new ApiError(meta.errors.accessDenied);

			const project = await this.feedbackService.findIssueProject(ps.projectId);
			if (project == null || !await this.feedbackService.canViewProject(me.id, project)) return [];

			const query = this.queryService.makePaginationQuery(this.feedbackIssuesRepository.createQueryBuilder('issue'), ps.sort ? undefined : ps.sinceId, ps.sort ? undefined : ps.untilId);

			applyFeedbackIssueListFilter(query, { ...ps, projectId: project.id }, await this.feedbackService.isStaff(me.id));

			if (ps.sort) {
				// 旗鯖fork(2026-11-24): 固定を先頭に置いたうえで並べる。同じ値どうしは新しい順（更新順はコメントの時刻も更新に数える）
				query.orderBy('issue.pinned', 'DESC');
				if (ps.sort === 'old') query.addOrderBy('issue.id', 'ASC');
				else {
					if (ps.sort === 'updated') query.addOrderBy('GREATEST("issue"."updatedAt", COALESCE("issue"."lastCommentedAt", "issue"."updatedAt"))', 'DESC');
					else if (ps.sort === 'agreements') query.addOrderBy('issue.agreementsCount', 'DESC');
					else if (ps.sort === 'comments') query.addOrderBy('issue.commentsCount', 'DESC');
					query.addOrderBy('issue.id', 'DESC');
				}
				query.offset(ps.offset);
			} else if (ps.order === 'recent') {
				// An ID cursor needs a matching sort for the cross-app feed; preserve the normal pinned list.
				query.orderBy('issue.id', 'DESC');
			} else {
				query.orderBy('issue.pinned', 'DESC').addOrderBy('issue.id', 'DESC');
			}

			const issues = await query.limit(ps.limit).getMany();
			// 旗鯖fork: N+1 解消のため packIssues でバッチ pack。
			return await this.feedbackEntityService.packIssues(issues, me);
		});
	}
}
