/* SPDX-License-Identifier: AGPL-3.0-only */

// 旗鯖fork(2026-11-24): HataFeed のイシューの一覧・件数・書き出しの件数を、実際の PostgreSQL で確かめる（使い捨ての DB を指定したときだけ）。

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { DataSource, EntitySchema } from 'typeorm';
import { MiFeedbackIssue } from '@/models/FeedbackIssue.js';
import ListIssuesEndpoint from '@/server/api/endpoints/hata/feedback/issues.js';
import StatusCountsEndpoint from '@/server/api/endpoints/hata/feedback/issues/status-counts.js';
import ExportCountEndpoint from '@/server/api/endpoints/hata/feedback/issues/export-count.js';
import { FeedbackProjectAssignPermission1795478400000 } from '../../migration/1795478400000-feedback-project-assign-permission.js';

const url = process.env.HATA_FEEDBACK_TEST_URL;
if (url && !/^hataskey_feedback_test_[a-z0-9_]+$/.test(new URL(url).pathname.slice(1))) throw new Error('A disposable hataskey_feedback_test_* database is required');

describe.skipIf(!url)('HataFeed のイシューの管理（PostgreSQL）', () => {
	const issueSchema = new EntitySchema({ name: MiFeedbackIssue.name, target: MiFeedbackIssue, tableName: 'feedback_issue',
		columns: {
			id: { type: String, primary: true }, number: { type: Number }, createdAt: { type: 'timestamptz' }, updatedAt: { type: 'timestamptz' }, lastCommentedAt: { type: 'timestamptz', nullable: true },
			title: { type: String, default: '' }, description: { type: String, default: '' }, category: { type: String, default: 'bug' }, status: { type: String, default: 'open' },
			pinned: { type: Boolean, default: false }, closed: { type: Boolean, default: false }, agreementsCount: { type: Number, default: 0 }, commentsCount: { type: Number, default: 0 },
			projectId: { type: String, nullable: true }, createdById: { type: String, nullable: true },
		},
	});
	const commentSchema = new EntitySchema({ name: 'comment', tableName: 'feedback_comment', columns: { id: { type: String, primary: true }, createdAt: { type: 'timestamptz' }, feedbackId: { type: String }, userId: { type: String }, text: { type: String, default: '' }, mark: { type: String, nullable: true } } });
	const moderatorSchema = new EntitySchema({ name: 'moderator', tableName: 'feedback_issue_moderator', columns: { id: { type: String, primary: true }, feedbackId: { type: String }, userId: { type: String } } });
	const db = new DataSource({ type: 'postgres', url, entities: [issueSchema, commentSchema, moderatorSchema], synchronize: false, extra: { max: 4, statement_timeout: 10000 } });
	const at = (minute: number) => new Date(Date.UTC(2026, 10, 1, 0, minute));
	const service = { canAccess: async () => true, findIssueProject: async () => ({ id: 'p', ownerId: 'me' }), canViewProject: async () => true, isStaff: async () => true } as never;
	const call = (endpoint: object, ps: Record<string, unknown>) => (endpoint as { exec: (ps: unknown, me: unknown, token: unknown) => Promise<unknown> }).exec.call(endpoint, ps, { id: 'me' }, null);
	const list = async (ps: Record<string, unknown>) => await call(new ListIssuesEndpoint(db.getRepository(MiFeedbackIssue) as never, { makePaginationQuery: (builder: unknown) => builder } as never, { packIssues: async (issues: MiFeedbackIssue[]) => issues.map(issue => issue.number) } as never, service), { includeClosed: false, order: 'pinned', limit: 20, offset: 0, answered: false, ...ps }) as number[];
	const counts = async (ps: Record<string, unknown>) => await call(new StatusCountsEndpoint(db.getRepository(MiFeedbackIssue) as never, service), { includeClosed: false, answered: false, ...ps }) as Record<string, number>;

	beforeAll(async () => {
		await db.initialize();
		await db.synchronize(true);
		const issue = (number: number, values: Partial<MiFeedbackIssue> = {}) => ({ id: `i${String(number).padStart(3, '0')}`, number, createdAt: at(number), updatedAt: at(number), projectId: 'p', createdById: `author${number}`, ...values });
		await db.getRepository(MiFeedbackIssue).insert([
			issue(1, { pinned: true, agreementsCount: 1 }),
			issue(2, { agreementsCount: 5, commentsCount: 1, lastCommentedAt: at(100) }),
			issue(3, { agreementsCount: 9, commentsCount: 4, updatedAt: at(90) }),
			issue(4, { status: 'monitoring', category: 'security', updatedAt: at(120) }),
			issue(5, { status: 'closed', closed: true }),
			issue(6, { projectId: 'other' }),
			issue(7, { createdById: null }),
		] as never);
		const comment = (id: string, feedbackId: string, userId: string, minute: number, mark: string | null = null) => ({ id, feedbackId, userId, createdAt: at(minute), mark });
		await db.getRepository(commentSchema).insert([
			// 2：質問のあとに起票者が返事
			comment('a1', 'i002', 'mod', 10, 'question'), comment('a2', 'i002', 'author2', 11),
			// 3：返事のあとに、また質問（最後の質問にはまだ返事が無い）
			comment('b1', 'i003', 'mod', 10, 'question'), comment('b2', 'i003', 'author3', 11), comment('b3', 'i003', 'mod', 12, 'question'),
			// 4：質問のあとに返事をしたのは別の人
			comment('c1', 'i004', 'mod', 10, 'question'), comment('c2', 'i004', 'someone', 11),
			// 1：質問の印が付いているのは起票者自身のコメント
			comment('d1', 'i001', 'author1', 10, 'question'), comment('d2', 'i001', 'author1', 11),
			// 7：起票者が退会している
			comment('e1', 'i007', 'mod', 10, 'question'), comment('e2', 'i007', 'someone', 11),
		]);
		await db.getRepository(moderatorSchema).insert([{ id: 'm1', feedbackId: 'i003', userId: 'mod' }]);
	});
	afterAll(async () => { if (db.isInitialized) await db.destroy(); });

	test('並べ替え（固定は常に先頭。更新順はコメントの時刻も数える）', async () => {
		expect(await list({ sort: 'new' })).toEqual([1, 7, 4, 3, 2]);
		expect(await list({ sort: 'old' })).toEqual([1, 2, 3, 4, 7]);
		expect(await list({ sort: 'updated' })).toEqual([1, 4, 2, 3, 7]);
		expect(await list({ sort: 'agreements' })).toEqual([1, 3, 2, 7, 4]);
		expect(await list({ sort: 'comments' })).toEqual([1, 3, 2, 7, 4]);
		expect(await list({ sort: 'new', offset: 1, limit: 2 })).toEqual([7, 4]);
		expect(await list({ sort: 'new', includeClosed: true })).toEqual([1, 7, 5, 4, 3, 2]);
	});

	test('絞り込み（状態のまとめ・担当未定・回答あり・番号の検索）', async () => {
		expect(await list({ sort: 'new', statuses: ['open'] })).toEqual([1, 7, 3, 2]);
		expect(await list({ sort: 'new', assignment: 'unassigned' })).toEqual([1, 7, 4, 2]);
		expect(await list({ sort: 'new', answered: true })).toEqual([2]);
		expect(await list({ sort: 'new', query: '#3' })).toEqual([3]);
	});

	test('件数は一覧と同じ', async () => {
		expect(await counts({})).toMatchObject({ total: 5, open: 4, monitoring: 1, closed: 0 });
		expect(await counts({ includeClosed: true })).toMatchObject({ total: 6, closed: 1 });
		expect((await counts({ assignment: 'unassigned' })).total).toBe(4);
		expect((await counts({ answered: true })).total).toBe(1);
	});

	test('書き出しの件数', async () => {
		const count = async (ps: Record<string, unknown>) => (await call(new ExportCountEndpoint(db.getRepository(MiFeedbackIssue) as never, service), { closedState: 'all', includeClosed: true, ...ps }) as { count: number }).count;
		expect(await count({})).toBe(6);
		expect(await count({ closedState: 'open' })).toBe(5);
		expect(await count({ closedState: 'closed' })).toBe(1);
		expect(await count({ numberFrom: 2, numberTo: 4 })).toBe(3);
		expect(await count({ createdFrom: at(4).toISOString(), createdTo: at(5).toISOString() })).toBe(2);
		expect(await count({ statuses: ['open'], categories: ['bug'] })).toBe(4);
		expect(await count({ categories: ['security'] })).toBe(1);
	});

	test('担当者を決められる人の列：今あるプロジェクトは管理者だけになり、戻せる', async () => {
		const runner = db.createQueryRunner();
		try {
			await runner.query('CREATE TABLE "feedback_project" ("id" varchar(32) PRIMARY KEY)');
			await runner.query('INSERT INTO "feedback_project" ("id") VALUES (\'old\')');
			const migration = new FeedbackProjectAssignPermission1795478400000();
			await migration.up(runner);
			expect(await runner.query('SELECT "id", "assignPermission" FROM "feedback_project"')).toEqual([{ id: 'old', assignPermission: 'admin' }]);
			await runner.query('INSERT INTO "feedback_project" ("id", "assignPermission") VALUES (\'new\', \'moderator\')');
			await migration.down(runner);
			expect(await runner.query('SELECT column_name FROM information_schema.columns WHERE table_name = \'feedback_project\'')).toEqual([{ column_name: 'id' }]);
		} finally {
			await runner.query('DROP TABLE IF EXISTS "feedback_project"');
			await runner.release();
		}
	});
});
