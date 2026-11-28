/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed のイシューの一覧の並べ替え。実際の一覧の API を動かして、作られる SQL の並び順・送りを確かめる（DB にはつながない）。

import { beforeAll, describe, expect, test, vi } from 'vitest';
import { DataSource } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';
import { entities } from '@/postgres.js';
import { MiFeedbackIssue } from '@/models/FeedbackIssue.js';
import ListIssuesEndpoint from '@/server/api/endpoints/hata/feedback/issues.js';

describe('hata/feedback/issues の並べ替え', () => {
	const db = new DataSource({ type: 'postgres', entities });

	beforeAll(async () => {
		// 接続せずに、エンティティの定義だけを読み込む
		await (db as unknown as { buildMetadatas: () => Promise<void> }).buildMetadatas();
	});

	async function sql(ps: Record<string, unknown>): Promise<string> {
		let query = '';
		const repository = {
			createQueryBuilder: (alias: string) => {
				const builder = db.createQueryBuilder(MiFeedbackIssue, alias) as SelectQueryBuilder<MiFeedbackIssue>;
				vi.spyOn(builder, 'getMany').mockImplementation(async () => { query = builder.getQuery(); return []; });
				return builder;
			},
		};
		const endpoint = new ListIssuesEndpoint(
			repository as never,
			{ makePaginationQuery: (builder: unknown, sinceId?: string, untilId?: string) => { query = JSON.stringify([sinceId, untilId]); return builder; } } as never,
			{ packIssues: async () => [] } as never,
			{ canAccess: async () => true, findIssueProject: async () => ({ id: 'project' }), canViewProject: async () => true, isStaff: async () => false } as never,
		);
		const exec = (endpoint as unknown as { exec: (ps: unknown, me: unknown, token: unknown) => Promise<unknown> }).exec;
		await exec.call(endpoint, { includeClosed: false, order: 'pinned', limit: 20, offset: 0, ...ps }, { id: 'me' }, null);
		return query;
	}

	test.each([
		['new', 'ORDER BY "issue"."pinned" DESC, "issue"."id" DESC'],
		['old', 'ORDER BY "issue"."pinned" DESC, "issue"."id" ASC'],
		['updated', 'ORDER BY "issue"."pinned" DESC, GREATEST("issue"."updatedAt", COALESCE("issue"."lastCommentedAt", "issue"."updatedAt")) DESC, "issue"."id" DESC'],
		['agreements', 'ORDER BY "issue"."pinned" DESC, "issue"."agreementsCount" DESC, "issue"."id" DESC'],
		['comments', 'ORDER BY "issue"."pinned" DESC, "issue"."commentsCount" DESC, "issue"."id" DESC'],
	])('%s は固定を先頭に並べ、offset で送る', async (sort, order) => {
		const text = await sql({ sort, offset: 40, limit: 11, sinceId: 'since', untilId: 'until' });
		expect(text).toContain(order);
		expect(text).toMatch(/LIMIT 11 OFFSET 40/u);
	});

	test('sort を渡さないときは今までの並び（固定 → ID）で、カーソルを使う', async () => {
		const text = await sql({ untilId: 'until' });
		expect(text).toContain('ORDER BY "issue"."pinned" DESC, "issue"."id" DESC');
		expect(text).not.toContain('OFFSET');
		const recent = await sql({ order: 'recent' });
		expect(recent).toContain('ORDER BY "issue"."id" DESC');
	});

	test('担当未定と状態のまとめ', async () => {
		const text = await sql({ sort: 'new', assignment: 'unassigned', statuses: ['inProgress', 'monitoring'] });
		expect(text).toContain('NOT EXISTS (SELECT 1 FROM "feedback_issue_moderator" fim WHERE fim."feedbackId" = "issue"."id")');
		expect(text).toContain('"issue"."status" IN (:...statuses)');
	});

	test('回答あり：最後の質問より後に、起票者のコメントがあるもの', async () => {
		const text = await sql({ sort: 'new', answered: true });
		expect(text).toContain('ans."userId" = "issue"."createdById" AND ans."createdAt" > (SELECT MAX(que."createdAt") FROM "feedback_comment" que WHERE que."feedbackId" = "issue"."id" AND que.mark = \'question\' AND que."userId" <> "issue"."createdById")');
		expect(await sql({ sort: 'new' })).not.toContain('feedback_comment');
	});
});
