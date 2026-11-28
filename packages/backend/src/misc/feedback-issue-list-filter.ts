/*
 * 旗鯖fork: HataFeed のイシュー一覧と状態別件数で同じ絞り込みを使う。
 *   件数だけ別条件になると、一覧の件数と対応状況の数値が食い違うため共通化している。
 */
import { Brackets } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';
import type { MiFeedbackIssue } from '@/models/_.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';

export type FeedbackIssueListFilter = {
	projectId: string;
	category?: string | null;
	status?: string | null;
	// 旗鯖fork(2026-11-24): 状態をまとめて絞り込む（新しいデザインの「対応中」は 対応中・次回修正・修正監視中 をまとめて見せる）
	statuses?: readonly string[] | null;
	// 旗鯖fork(2026-11-24): 担当（イシュー個別のモデレーター）がまだ決まっていないものだけ
	assignment?: 'unassigned' | null;
	// 旗鯖fork(2026-11-24 利用者の裁定): 回答あり＝最後の質問（質問の印が付いたコメント）より後に、起票者がコメントしたもの（イシューの管理）
	answered?: boolean;
	createdById?: string | null;
	query?: string | null;
	includeClosed?: boolean;
};

export function applyFeedbackIssueListFilter(
	query: SelectQueryBuilder<MiFeedbackIssue>,
	filter: FeedbackIssueListFilter,
	isStaff: boolean,
): SelectQueryBuilder<MiFeedbackIssue> {
	query.andWhere('issue.projectId = :projectId', { projectId: filter.projectId });
	if (filter.category != null) query.andWhere('issue.category = :category', { category: filter.category });
	if (filter.status != null) query.andWhere('issue.status = :status', { status: filter.status });
	if (filter.statuses != null && filter.statuses.length > 0) query.andWhere('issue.status IN (:...statuses)', { statuses: [...filter.statuses] });
	if (filter.assignment === 'unassigned') query.andWhere('NOT EXISTS (SELECT 1 FROM "feedback_issue_moderator" fim WHERE fim."feedbackId" = issue.id)');
	if (filter.answered) query.andWhere('EXISTS (SELECT 1 FROM "feedback_comment" ans WHERE ans."feedbackId" = issue.id AND ans."userId" = issue.createdById AND ans."createdAt" > (SELECT MAX(que."createdAt") FROM "feedback_comment" que WHERE que."feedbackId" = issue.id AND que.mark = \'question\' AND que."userId" <> issue.createdById))');
	if (filter.createdById != null) query.andWhere('issue.createdById = :createdById', { createdById: filter.createdById });
	// 「受付終了」で絞り込むときは、終了分を除外すると常に空になるため含める。
	if (!filter.includeClosed && filter.status !== 'closed') query.andWhere('issue.closed = FALSE');

	// セキュリティ対応(security)のイシューはスタッフ(管理者/モデ)のみ閲覧可。
	if (!isStaff) {
		query.andWhere('issue.category != :securityCategory', { securityCategory: 'security' });
	}

	// 検索: タイトル・説明・会話(コメント本文)のいずれかにマッチ。
	if (filter.query) {
		const q = '%' + sqlLikeEscape(filter.query) + '%';
		// 旗鯖fork(2026-11-24): 「#148」「148」は番号でも探す（新しいデザインの検索の例「タイトル・本文・#番号」）
		const number = /^#?(\d{1,9})$/u.exec(filter.query.trim())?.[1];
		query.andWhere(new Brackets(qb => {
			qb.where('issue.title ILIKE :q', { q })
				.orWhere('issue.description ILIKE :q', { q })
				.orWhere('EXISTS (SELECT 1 FROM "feedback_comment" fc WHERE fc."feedbackId" = issue.id AND fc.text ILIKE :q)', { q });
			if (number != null) qb.orWhere('issue.number = :searchNumber', { searchNumber: Number(number) });
		}));
	}

	return query;
}
