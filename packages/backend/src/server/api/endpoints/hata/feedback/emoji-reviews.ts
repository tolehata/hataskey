import ms from 'ms';
/*
 * 旗鯖fork(2026-11-24 利用者の裁定): HataFeed の絵文字の「審査一覧」。モデレーター専用。
 *   結果・種類・審査した人・期間・言葉で絞り込む。件数（結果ごと）は、結果以外の絞り込みを当てたもの。
 *   queue は、審査の画面のタブと絞り込みに出す件数（申請の状態ごと。一覧の絞り込みとは関係なく全体）。
 */
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { FeedbackEmojiChangeRequestsRepository, FeedbackEmojiRequestsRepository } from '@/models/_.js';
import { FeedbackEntityService } from '@/core/entities/FeedbackEntityService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { FeedbackService } from '@/core/FeedbackService.js';
import { DI } from '@/di-symbols.js';
import { feedbackEmojiErrors } from '@/misc/feedback-emoji-errors.js';
import { feedbackEmojiReviewSql } from '@/misc/feedback-emoji-review-log.js';
import type { FeedbackEmojiReviewRow } from '@/misc/feedback-emoji-review-log.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	requireModerator: true,
	// 審査した人の名前を返すので、サードパーティアプリからは呼べない（ほかの審査の API と同じ）
	secure: true,
	kind: 'write:admin',
	res: { type: 'object', optional: false, nullable: false },
	errors: { accessDenied: feedbackEmojiErrors.accessDenied },
	limit: { duration: ms('1min'), max: 120 },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		result: { type: 'string', enum: ['approved', 'held', 'rejected', null], nullable: true },
		kind: { type: 'string', enum: ['add', 'updateImage', 'withdraw', null], nullable: true },
		reviewerId: { type: 'string', format: 'misskey:id', nullable: true },
		since: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T', maxLength: 64, nullable: true },
		query: { type: 'string', maxLength: 128, nullable: true },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
		limit: { type: 'integer', minimum: 0, maximum: 100, default: 30 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.feedbackEmojiRequestsRepository)
		private feedbackEmojiRequestsRepository: FeedbackEmojiRequestsRepository,
		@Inject(DI.feedbackEmojiChangeRequestsRepository)
		private feedbackEmojiChangeRequestsRepository: FeedbackEmojiChangeRequestsRepository,

		private feedbackEntityService: FeedbackEntityService,
		private userEntityService: UserEntityService,
		private feedbackService: FeedbackService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if (!await this.feedbackService.canAccess(me.id) || !await this.feedbackService.isStaff(me.id)) throw new ApiError(meta.errors.accessDenied);
			const run = <T>(text: string, values: unknown[]) => this.feedbackEmojiRequestsRepository.query(text, values) as Promise<T[]>;
			const since = ps.since != null ? new Date(ps.since) : null;
			const filter = { result: ps.result, kind: ps.kind, reviewerId: ps.reviewerId, since: since != null && Number.isFinite(since.getTime()) ? since : null, query: ps.query };

			const listSql = feedbackEmojiReviewSql(filter);
			const countSql = feedbackEmojiReviewSql(filter, false);
			const [rows, counts, reviewerRows, addCounts, changeCounts] = await Promise.all([
				ps.limit === 0 ? [] : run<FeedbackEmojiReviewRow>(`SELECT v.* FROM ${listSql.from} ORDER BY v."at" DESC, v."id" DESC LIMIT ${ps.limit} OFFSET ${ps.offset}`, listSql.params),
				run<{ result: string; count: string }>(`SELECT v."result", COUNT(*) AS "count" FROM ${countSql.from} GROUP BY v."result"`, countSql.params),
				run<{ reviewerId: string }>(`SELECT v."reviewerId", MAX(v."at") AS "last" FROM ${feedbackEmojiReviewSql({}).from} WHERE v."reviewerId" IS NOT NULL GROUP BY v."reviewerId" ORDER BY "last" DESC LIMIT 50`, []),
				run<{ status: string; count: string }>('SELECT r."status", COUNT(*) AS "count" FROM "feedback_emoji_request" r WHERE NOT (r."status" = \'cancelled\' AND EXISTS (SELECT 1 FROM "feedback_emoji_request" n WHERE n."resubmitOfId" = r."id")) GROUP BY r."status"', []),
				run<{ status: string; count: string }>('SELECT c."status", COUNT(*) AS "count" FROM "feedback_emoji_change_request" c GROUP BY c."status"', []),
			]);

			const addIds = rows.filter(row => row.kind === 'add').map(row => row.id);
			const changeIds = rows.filter(row => row.kind !== 'add').map(row => row.id);
			const [requests, changes] = await Promise.all([
				addIds.length > 0 ? this.feedbackEmojiRequestsRepository.findBy({ id: In(addIds) }) : [],
				changeIds.length > 0 ? this.feedbackEmojiChangeRequestsRepository.findBy({ id: In(changeIds) }) : [],
			]);
			const packedRequests = new Map((await this.feedbackEntityService.packEmojiRequests(requests)).map(request => [request.id as string, request]));
			const packedChanges = new Map((await Promise.all(changes.map(change => this.feedbackEntityService.packEmojiChangeRequest(change)))).map(change => [change.id as string, change]));
			const userIds = new Set([...rows.flatMap(row => [row.reviewerId, row.applicantId]), ...changes.flatMap(change => change.events.map(event => event.actorId)), ...reviewerRows.map(row => row.reviewerId)].filter(id => id != null));
			const users = new Map((userIds.size > 0 ? await this.userEntityService.packMany([...userIds]) : []).map(user => [user.id, user]));
			const userOf = (id: string | null) => id != null ? users.get(id) ?? null : null;
			const tally = (list: { count: string }[], key: (row: never) => string) => Object.fromEntries(list.map(row => [key(row as never), Number(row.count)]));

			return {
				reviews: rows.map(row => {
					const change = changes.find(item => item.id === row.id);
					const request = requests.find(item => item.id === row.id);
					const packedRequest = packedRequests.get(row.id);
					const packedChange = packedChanges.get(row.id);
					return {
						id: row.id,
						kind: row.kind,
						result: row.result,
						at: row.at.toISOString(),
						reviewer: userOf(row.reviewerId),
						applicant: userOf(row.applicantId),
						name: row.name,
						reason: row.reason,
						imageUrl: packedChange ? packedChange.imageUrl ?? packedChange.previousImageUrl : (packedRequest?.currentEmoji as { imageUrl: string } | null | undefined)?.imageUrl ?? packedRequest?.imageUrl ?? null,
						license: change ? change.license : request?.license ?? null,
						remoteHost: request?.sourceType === 'remote' ? request.remoteHost : null,
						// 経過。新しい絵文字は申請と結果の2つ、更新・取り下げは記録されている分すべて
						events: change
							? change.events.map(event => ({ status: event.status, at: event.at, actor: userOf(event.actorId) }))
							: [
								{ status: 'pending', at: request?.createdAt.toISOString() ?? row.at.toISOString(), actor: userOf(row.applicantId) },
								{ status: row.result, at: row.at.toISOString(), actor: userOf(row.reviewerId) },
							],
					};
				}),
				counts: { approved: 0, held: 0, rejected: 0, ...tally(counts, (row: { result: string }) => row.result) },
				reviewers: reviewerRows.flatMap(row => { const user = userOf(row.reviewerId); return user ? [user] : []; }),
				queue: {
					add: tally(addCounts, (row: { status: string }) => row.status),
					change: tally(changeCounts, (row: { status: string }) => row.status),
				},
			};
		});
	}
}
