/*
 * 旗鯖fork(2026-11-24 利用者の裁定): HataFeed の絵文字の「審査一覧」。新しい絵文字と、画像の更新・取り下げの審査を1つの並びにする。
 *   1つの申請につき、いちばん新しい審査の結果を1行にする（保留のあとに承認したら「承認」の1行）。
 *   再申請に置き換わった保留の申請は「保留」の1行として残す。
 */
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';

export type FeedbackEmojiReviewFilter = {
	result?: 'approved' | 'held' | 'rejected' | null;
	kind?: 'add' | 'updateImage' | 'withdraw' | null;
	reviewerId?: string | null;
	/** この時刻以降 */
	since?: Date | null;
	query?: string | null;
};

export type FeedbackEmojiReviewRow = {
	kind: 'add' | 'updateImage' | 'withdraw';
	id: string;
	result: 'approved' | 'held' | 'rejected';
	at: Date;
	reviewerId: string | null;
	applicantId: string;
	name: string;
	reason: string | null;
};

const REVIEWS = `
	SELECT 'add' AS "kind", r."id" AS "id", CASE WHEN r."status" = 'cancelled' THEN 'held' ELSE r."status" END AS "result", r."resolvedAt" AS "at", r."resolvedById" AS "reviewerId", r."requestedById" AS "applicantId", r."name" AS "name", r."resolvedComment" AS "reason"
	FROM "feedback_emoji_request" r
	WHERE r."resolvedAt" IS NOT NULL AND (r."status" IN ('approved', 'held', 'rejected') OR (r."status" = 'cancelled' AND EXISTS (SELECT 1 FROM "feedback_emoji_request" n WHERE n."resubmitOfId" = r."id")))
	UNION ALL
	SELECT c."kind" AS "kind", c."id" AS "id", c."status" AS "result", c."resolvedAt" AS "at", c."resolvedById" AS "reviewerId", c."requestedById" AS "applicantId", c."targetSnapshot"->>'name' AS "name", c."resolvedComment" AS "reason"
	FROM "feedback_emoji_change_request" c
	WHERE c."resolvedAt" IS NOT NULL AND c."status" IN ('approved', 'held', 'rejected')`;

/** 絞り込んだ審査の並び。withResult を false にすると、結果以外の絞り込みだけを当てる（件数の集計用）。 */
export function feedbackEmojiReviewSql(filter: FeedbackEmojiReviewFilter, withResult = true): { from: string; params: unknown[] } {
	const params: unknown[] = [];
	const where: string[] = [];
	const bind = (value: unknown) => { params.push(value); return `$${params.length}`; };
	if (withResult && filter.result != null) where.push(`v."result" = ${bind(filter.result)}`);
	if (filter.kind != null) where.push(`v."kind" = ${bind(filter.kind)}`);
	if (filter.reviewerId != null) where.push(`v."reviewerId" = ${bind(filter.reviewerId)}`);
	if (filter.since != null) where.push(`v."at" >= ${bind(filter.since)}`);
	// 「:名前:」と書いても名前で探せるようにする
	const search = filter.query?.trim().replace(/^:|:$/gu, '').trim();
	if (search) {
		const q = bind(`%${sqlLikeEscape(search)}%`);
		where.push(`(v."name" ILIKE ${q} OR v."reason" ILIKE ${q} OR EXISTS (SELECT 1 FROM "user" u WHERE u."id" IN (v."reviewerId", v."applicantId") AND (u."username" ILIKE ${q} OR u."name" ILIKE ${q})))`);
	}
	return { from: `(${REVIEWS}) v${where.length > 0 ? ` WHERE ${where.join(' AND ')}` : ''}`, params };
}
