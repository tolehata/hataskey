/*
 * 旗鯖fork: HataFeed の書き出しの範囲。書き出し（issues/export）と、書き出す前の件数（issues/export-count）で同じ条件を使う。
 */
import type { SelectQueryBuilder } from 'typeorm';
import type { MiFeedbackIssue } from '@/models/_.js';

/** 書き出しの範囲の引数（両方の API で共通）。 */
export const feedbackExportRangeParams = {
	// 旧クライアントの projectId 省略は初期プロジェクトへ。
	projectId: { type: 'string', format: 'misskey:id', nullable: true },
	numberFrom: { type: 'integer', minimum: 1 },
	numberTo: { type: 'integer', minimum: 1 },
	createdFrom: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T', maxLength: 64 },
	createdTo: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T', maxLength: 64 },
	closedState: { type: 'string', enum: ['all', 'open', 'closed'], default: 'all' },
	statuses: {
		type: 'array',
		items: { type: 'string', enum: ['open', 'planned', 'nextFixConfirmed', 'nextFixPlanned', 'inProgress', 'monitoring', 'resolved', 'wontfix', 'unknown', 'closed'] },
		minItems: 1,
		maxItems: 10,
		uniqueItems: true,
	},
	categories: {
		type: 'array',
		items: { type: 'string', enum: ['bug', 'improvement', 'unresolved', 'featureRequest', 'adoptionRequest', 'security', 'betaFeature', 'other'] },
		minItems: 1,
		maxItems: 8,
		uniqueItems: true,
	},
	// v1 クライアントとの互換用。新UIは closedState を使用する。
	includeClosed: { type: 'boolean', default: true },
} as const;

export type FeedbackExportRange = {
	numberFrom?: number;
	numberTo?: number;
	createdFrom?: string;
	createdTo?: string;
	closedState: 'all' | 'open' | 'closed';
	statuses?: readonly string[];
	categories?: readonly string[];
	includeClosed: boolean;
};

/** 範囲の指定が正しいか。正しければ日付に直したものを返し、間違っていれば null。 */
export function parseFeedbackExportRange(range: FeedbackExportRange): { createdFrom: Date | null; createdTo: Date | null } | null {
	if (range.numberFrom != null && range.numberTo != null && range.numberFrom > range.numberTo) return null;
	const createdFrom = range.createdFrom != null ? new Date(range.createdFrom) : null;
	const createdTo = range.createdTo != null ? new Date(range.createdTo) : null;
	if ((createdFrom != null && !Number.isFinite(createdFrom.getTime())) || (createdTo != null && !Number.isFinite(createdTo.getTime()))) return null;
	if (createdFrom != null && createdTo != null && createdFrom.getTime() > createdTo.getTime()) return null;
	return { createdFrom, createdTo };
}

export function applyFeedbackExportFilter(
	query: SelectQueryBuilder<MiFeedbackIssue>,
	projectId: string,
	range: FeedbackExportRange,
	dates: { createdFrom: Date | null; createdTo: Date | null },
	isStaff: boolean,
): SelectQueryBuilder<MiFeedbackIssue> {
	query.where('issue.projectId = :projectId', { projectId });
	if (range.numberFrom != null) query.andWhere('issue.number >= :numberFrom', { numberFrom: range.numberFrom });
	if (range.numberTo != null) query.andWhere('issue.number <= :numberTo', { numberTo: range.numberTo });
	if (dates.createdFrom != null) query.andWhere('issue.createdAt >= :createdFrom', { createdFrom: dates.createdFrom });
	if (dates.createdTo != null) query.andWhere('issue.createdAt <= :createdTo', { createdTo: dates.createdTo });
	if (range.closedState === 'open' || (range.closedState === 'all' && !range.includeClosed)) query.andWhere('issue.closed = FALSE');
	if (range.closedState === 'closed') query.andWhere('issue.closed = TRUE');
	if (range.statuses != null) query.andWhere('issue.status IN (:...statuses)', { statuses: range.statuses });
	if (range.categories != null) query.andWhere('issue.category IN (:...categories)', { categories: range.categories });
	// セキュリティ対応カテゴリは一覧・詳細と同様、非スタッフには存在ごと返さない。
	if (!isStaff) query.andWhere('issue.category != :securityCategory', { securityCategory: 'security' });
	return query;
}
