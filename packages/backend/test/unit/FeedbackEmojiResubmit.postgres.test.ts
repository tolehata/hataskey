/* SPDX-License-Identifier: AGPL-3.0-only */

// 旗鯖fork(2026-11-24): 絵文字の修正して再申請（申請枠・1件1回・保留の置き換え）と審査一覧を、実際の PostgreSQL で確かめる（使い捨ての DB を指定したときだけ）。

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { DataSource, EntitySchema } from 'typeorm';
import { FeedbackService } from '@/core/FeedbackService.js';
import { FeedbackEntityService } from '@/core/entities/FeedbackEntityService.js';
import { MiFeedbackEmojiRequest } from '@/models/FeedbackEmojiRequest.js';
import { MiFeedbackEmojiChangeRequest } from '@/models/FeedbackEmojiChangeRequest.js';
import ListEndpoint from '@/server/api/endpoints/hata/feedback/emoji-requests.js';
import CreateEndpoint from '@/server/api/endpoints/hata/feedback/emoji-requests/create.js';
import ReviewsEndpoint from '@/server/api/endpoints/hata/feedback/emoji-reviews.js';
import { FeedbackEmojiResubmit1795568400000 } from '../../migration/1795568400000-feedback-emoji-resubmit.js';

const url = process.env.HATA_FEEDBACK_TEST_URL;
if (url && !/^hataskey_feedback_test_[a-z0-9_]+$/.test(new URL(url).pathname.slice(1))) throw new Error('A disposable hataskey_feedback_test_* database is required');

describe.skipIf(!url)('絵文字の修正して再申請と審査一覧（PostgreSQL）', () => {
	const requestSchema = new EntitySchema({ name: MiFeedbackEmojiRequest.name, target: MiFeedbackEmojiRequest, tableName: 'feedback_emoji_request',
		columns: {
			id: { type: 'varchar', length: 32, primary: true }, createdAt: { type: 'timestamptz' }, updatedAt: { type: 'timestamptz', nullable: true }, requestedById: { type: String }, name: { type: String },
			category: { type: String, nullable: true }, aliases: { type: 'varchar', array: true, default: '{}' }, license: { type: String, nullable: true }, localOnly: { type: Boolean, default: false }, isSensitive: { type: Boolean, default: false },
			termsRequired: { type: Boolean, nullable: true }, termsUrl: { type: String, nullable: true }, termsAcceptedAt: { type: 'timestamptz', nullable: true },
			sourceType: { type: String, default: 'remote' }, originalUrl: { type: String, nullable: true }, remoteHost: { type: String, nullable: true }, fileId: { type: String, nullable: true }, status: { type: String, default: 'pending' },
			resolvedComment: { type: String, nullable: true }, resolvedById: { type: String, nullable: true }, resolvedAt: { type: 'timestamptz', nullable: true }, resolvedEmojiId: { type: String, nullable: true },
			cancelledAt: { type: 'timestamptz', nullable: true }, cancellationReason: { type: String, nullable: true }, resubmitOfId: { type: 'varchar', length: 32, nullable: true },
		}, indices: [{ name: 'IDX_feedback_emoji_request_resubmit', columns: ['resubmitOfId'], unique: true }],
	});
	const changeSchema = new EntitySchema({ name: MiFeedbackEmojiChangeRequest.name, target: MiFeedbackEmojiChangeRequest, tableName: 'feedback_emoji_change_request',
		columns: {
			id: { type: String, primary: true }, createdAt: { type: 'timestamptz' }, updatedAt: { type: 'timestamptz' }, requestedById: { type: String }, originalRequestId: { type: String }, targetEmojiId: { type: String, default: 'e' }, kind: { type: String }, status: { type: String },
			reason: { type: String, default: '' }, license: { type: String, nullable: true }, targetSnapshot: { type: 'jsonb' }, replacementImageUrl: { type: String, nullable: true }, resolvedById: { type: String, nullable: true }, resolvedAt: { type: 'timestamptz', nullable: true }, resolvedComment: { type: String, nullable: true },
			termsRequired: { type: Boolean, nullable: true }, termsUrl: { type: String, nullable: true }, termsAcceptedAt: { type: 'timestamptz', nullable: true }, events: { type: 'jsonb', default: '[]' },
		},
	});
	const userSchema = new EntitySchema({ name: 'user', tableName: 'user', columns: { id: { type: String, primary: true }, username: { type: String }, name: { type: String, nullable: true } } });
	const emojiSchema = new EntitySchema({ name: 'emoji', tableName: 'emoji', columns: { id: { type: String, primary: true }, host: { type: String, nullable: true }, name: { type: String }, aliases: { type: 'varchar', array: true, default: '{}' } } });
	const db = new DataSource({ type: 'postgres', url, entities: [requestSchema, changeSchema, userSchema, emojiSchema], synchronize: false, extra: { max: 8, statement_timeout: 10000 } });
	const requests = () => db.getRepository(MiFeedbackEmojiRequest);
	const day = (number: number) => new Date(Date.UTC(2026, 10, number));
	const call = (endpoint: object, ps: Record<string, unknown>, userId = 'me') => (endpoint as { exec: (ps: unknown, me: unknown, token: unknown) => Promise<unknown> }).exec.call(endpoint, ps, { id: userId }, null);
	let sequence = 0;
	const notifyStaff = vi.fn(async () => {});

	function feedback(): FeedbackService {
		const service: FeedbackService = Object.assign(Object.create(FeedbackService.prototype), {
			feedbackEmojiRequestsRepository: requests(),
			metaService: { fetch: async () => ({ emojiRequestTermsUrl: null }) },
			idService: { gen: () => `z${String(++sequence).padStart(4, '0')}` },
			achievementService: { create: async () => {} },
			roleService: { isModerator: async ({ id }: { id: string }) => id === 'mod', getUserPolicies: async () => ({ emojiRequestLimit: 2, canRequestRemoteEmoji: true, canAccessHataFeed: true }) },
		});
		Object.defineProperty(service, 'notifyStaff', { value: notifyStaff });
		return service;
	}

	const users = { pack: async (id: string) => ({ id }), packMany: async (ids: string[]) => ids.map(id => ({ id })) };
	const entity: FeedbackEntityService = Object.assign(Object.create(FeedbackEntityService.prototype), {
		feedbackEmojiRequestsRepository: requests(), feedbackEmojiChangesRepository: db.getRepository(MiFeedbackEmojiChangeRequest), emojisRepository: { findBy: async () => [] }, driveFilesRepository: { findBy: async () => [] }, userEntityService: users, driveFileEntityService: { packMany: async () => [] },
	});
	const create = (ps: Record<string, unknown>, userId = 'me') => call(new CreateEndpoint(requests() as never, entity as never, feedback() as never), { name: 'nyan', termsAccepted: false, aliases: [], localOnly: false, isSensitive: false, sourceType: 'remote', originalUrl: 'https://example.test/a.png', ...ps }, userId) as Promise<Record<string, any>>;
	const list = async (ps: Record<string, unknown>, userId = 'me') => await call(new ListEndpoint(requests() as never, { makePaginationQuery: (builder: unknown) => builder } as never, entity as never, feedback() as never), { filter: 'all', mine: false, limit: 30, ...ps }, userId) as Record<string, any>[];
	const reviews = async (ps: Record<string, unknown>) => await call(new ReviewsEndpoint(requests() as never, db.getRepository(MiFeedbackEmojiChangeRequest) as never, entity as never, users as never, feedback() as never), { offset: 0, limit: 30, ...ps }, 'mod') as { reviews: Record<string, any>[]; counts: Record<string, number>; reviewers: { id: string }[]; queue: Record<string, Record<string, number>> };
	const add = (id: string, values: Partial<MiFeedbackEmojiRequest>) => requests().insert({ id, createdAt: day(1), requestedById: 'me', name: id, originalUrl: 'https://example.test/x.png', ...values } as never);

	beforeAll(async () => { await db.initialize(); });
	beforeEach(async () => {
		await db.synchronize(true);
		notifyStaff.mockClear();
		await db.getRepository(userSchema).insert([{ id: 'me', username: 'me', name: '旗茶' }, { id: 'mod', username: 'mod', name: 'しのぶ' }, { id: 'mod2', username: 'mod2', name: null }]);
	});
	afterAll(async () => { if (db.isInitialized) await db.destroy(); });

	test('見送りの再申請：枠が残っていなくても出せて、枠を使わない。元の申請はそのまま残る', async () => {
		await add('r1', { status: 'rejected', resolvedById: 'mod', resolvedAt: day(2), resolvedComment: '似た絵文字がある' });
		await add('q1', { createdAt: new Date() });
		await add('q2', { createdAt: new Date() });
		await expect(create({})).rejects.toMatchObject({ code: 'HATAFEED_EMOJI_QUOTA_EXCEEDED' });
		const made = await create({ resubmitOf: 'r1', name: 'nyan2' });
		expect(made).toMatchObject({ status: 'pending', name: 'nyan2', isResubmission: true, canResubmit: false, resubmitOf: { id: 'r1', status: 'rejected', comment: '似た絵文字がある', by: { id: 'mod' } } });
		expect(await feedback().getEmojiRequestUsage('me')).toBe(2);
		const own = await list({ mine: true });
		expect(own.map(item => [item.id, item.status, item.canResubmit]).sort()).toEqual([['q1', 'pending', false], ['q2', 'pending', false], ['r1', 'rejected', false], [made.id, 'pending', false]].sort());
		expect(own.find(item => item.id === 'r1')).toMatchObject({ resubmittedById: made.id, resolvedBy: { id: 'mod' } });
		expect(notifyStaff).toHaveBeenCalledWith('me', 'newEmojiRequest', { emojiRequestId: made.id }, '絵文字「:nyan2:」が修正されて、再申請されました。');
	});

	test('保留の再申請：元の申請は取り消しになって一覧から消え、審査一覧には「保留」として残る', async () => {
		await add('h1', { status: 'held', resolvedById: 'mod', resolvedAt: day(2), resolvedComment: '線の太さをそろえてほしい' });
		const made = await create({ resubmitOf: 'h1' });
		expect(made.resubmitOf).toMatchObject({ status: 'held', comment: '線の太さをそろえてほしい' });
		expect((await list({ mine: true })).map(item => item.id)).toEqual([made.id]);
		expect((await list({}, 'mod')).map(item => item.id)).toEqual([made.id]);
		// 通知などから id で開くときは、元の申請も見られる
		expect((await list({ mine: true, id: 'h1' }))[0]).toMatchObject({ id: 'h1', status: 'cancelled', cancellationReason: '修正して再申請', canResubmit: false });
		const log = await reviews({});
		expect(log.reviews.map(item => [item.id, item.result])).toEqual([['h1', 'held']]);
		expect(log.queue.add).toEqual({ pending: 1 });
	});

	test('1件につき1回まで・再申請した分はもう出せない・他人の申請や確認待ちからは出せない', async () => {
		await add('r1', { status: 'rejected', resolvedAt: day(2) });
		await add('p1', { status: 'pending' });
		await add('a1', { status: 'approved', resolvedAt: day(2) });
		await add('o1', { status: 'rejected', requestedById: 'other', resolvedAt: day(2) });
		const made = await create({ resubmitOf: 'r1' });
		await expect(create({ resubmitOf: 'r1' })).rejects.toMatchObject({ code: 'HATAFEED_EMOJI_ALREADY_RESUBMITTED' });
		await requests().update(made.id, { status: 'rejected', resolvedAt: day(3) });
		await expect(create({ resubmitOf: made.id })).rejects.toMatchObject({ code: 'HATAFEED_EMOJI_ALREADY_RESUBMITTED' });
		for (const id of ['p1', 'a1']) await expect(create({ resubmitOf: id })).rejects.toMatchObject({ code: 'HATAFEED_EMOJI_REQUEST_CONFLICT' });
		for (const id of ['o1', 'zzzz']) await expect(create({ resubmitOf: id })).rejects.toMatchObject({ code: 'NO_SUCH_EMOJI_REQUEST' });
	});

	test('同時に押しても1件だけ', async () => {
		await add('r1', { status: 'rejected', resolvedAt: day(2) });
		const results = await Promise.allSettled(Array.from({ length: 6 }, () => create({ resubmitOf: 'r1' })));
		expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		expect(await requests().countBy({ resubmitOfId: 'r1' })).toBe(1);
	});

	test('審査一覧：新しい絵文字と更新・取り下げを新しい順に。結果・種類・審査した人・期間・言葉で絞り込む', async () => {
		await add('a1', { status: 'approved', name: 'arigato', resolvedById: 'mod', resolvedAt: day(20), license: '自分で描いたもの' });
		await add('a2', { status: 'rejected', name: 'gununu', resolvedById: 'mod2', resolvedAt: day(18), resolvedComment: '100%同じ' });
		await add('a3', { status: 'pending' });
		await add('a4', { status: 'cancelled', resolvedAt: day(19), resolvedById: 'mod' });
		await db.getRepository(MiFeedbackEmojiChangeRequest).insert([
			{ id: 'c1', createdAt: day(10), updatedAt: day(19), requestedById: 'me', originalRequestId: 'a1', kind: 'withdraw', status: 'held', targetSnapshot: { name: 'old_logo', originalUrl: 'o', publicUrl: 'p', license: null, updatedAt: null }, resolvedById: 'mod', resolvedAt: day(19), resolvedComment: '検討中', events: [{ status: 'pending', at: day(10).toISOString(), actorId: 'me', comment: null }, { status: 'held', at: day(19).toISOString(), actorId: 'mod', comment: '検討中' }] },
			{ id: 'c2', createdAt: day(10), updatedAt: day(10), requestedById: 'me', originalRequestId: 'a1', kind: 'updateImage', status: 'pending', targetSnapshot: { name: 'party', originalUrl: 'o', publicUrl: 'p', license: null, updatedAt: null } },
		] as never);
		const all = await reviews({});
		expect(all.reviews.map(item => [item.kind, item.name, item.result, item.reviewer.id])).toEqual([['add', 'arigato', 'approved', 'mod'], ['withdraw', 'old_logo', 'held', 'mod'], ['add', 'gununu', 'rejected', 'mod2']]);
		expect(all.counts).toEqual({ approved: 1, held: 1, rejected: 1 });
		expect(all.reviewers.map(item => item.id)).toEqual(['mod', 'mod2']);
		expect(all.queue).toEqual({ add: { approved: 1, rejected: 1, pending: 1, cancelled: 1 }, change: { held: 1, pending: 1 } });
		expect(all.reviews[1].events.map((event: any) => [event.status, event.actor.id])).toEqual([['pending', 'me'], ['held', 'mod']]);
		expect(all.reviews[0].events.map((event: any) => event.status)).toEqual(['pending', 'approved']);
		const names = async (ps: Record<string, unknown>) => (await reviews(ps)).reviews.map(item => item.name);
		expect(await names({ result: 'held' })).toEqual(['old_logo']);
		// 件数は、結果の絞り込みに左右されない
		expect((await reviews({ result: 'held' })).counts).toEqual({ approved: 1, held: 1, rejected: 1 });
		expect(await names({ kind: 'add' })).toEqual(['arigato', 'gununu']);
		expect(await names({ reviewerId: 'mod2' })).toEqual(['gununu']);
		expect(await names({ since: day(19).toISOString() })).toEqual(['arigato', 'old_logo']);
		expect(await names({ query: ':gunu:' })).toEqual(['gununu']);
		expect(await names({ query: 'しのぶ' })).toEqual(['arigato', 'old_logo']);
		expect(await names({ query: '100%' })).toEqual(['gununu']);
		expect(await names({ query: '%' })).toEqual(['gununu']);
		expect(await names({ offset: 1, limit: 1 })).toEqual(['old_logo']);
		expect((await reviews({ limit: 0 })).reviews).toEqual([]);
	});

	test('マイグレーションの上げ下げ', async () => {
		const runner = db.createQueryRunner();
		try {
			await runner.query('DROP TABLE "feedback_emoji_request"');
			await runner.query('CREATE TABLE "feedback_emoji_request" ("id" varchar(32) PRIMARY KEY)');
			await runner.query('INSERT INTO "feedback_emoji_request" ("id") VALUES (\'a\')');
			const migration = new FeedbackEmojiResubmit1795568400000();
			await migration.up(runner);
			await runner.query('INSERT INTO "feedback_emoji_request" ("id", "resubmitOfId") VALUES (\'b\', \'a\')');
			await expect(runner.query('INSERT INTO "feedback_emoji_request" ("id", "resubmitOfId") VALUES (\'c\', \'a\')')).rejects.toMatchObject({ driverError: { code: '23505' } });
			await runner.query('DELETE FROM "feedback_emoji_request" WHERE "id" = \'a\'');
			expect(await runner.query('SELECT "id", "resubmitOfId" FROM "feedback_emoji_request"')).toEqual([{ id: 'b', resubmitOfId: null }]);
			await migration.down(runner);
			expect(await runner.query('SELECT column_name FROM information_schema.columns WHERE table_name = \'feedback_emoji_request\'')).toEqual([{ column_name: 'id' }]);
		} finally {
			await runner.release();
		}
	});
});
