/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { DataSource } from 'typeorm';
import type { MiMeta } from '@/models/Meta.js';
import { entities } from '@/postgres.js';
import { HataboService, cleanHataboRecords } from '@/core/HataboService.js';
import { HATABO_CONSENT, HATABO_HISTORY_MS } from '@/core/hatabo.js';
import type { HataboReceipt } from '@/core/hatabo.js';
import type { RoleService } from '@/core/RoleService.js';
import type { IdService } from '@/core/IdService.js';
import type { MiLocalUser } from '@/models/User.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import type { UserProfilesRepository } from '@/models/_.js';
import Consent from '@/server/api/endpoints/hata/consent/update.js';
import { MiHataboHistory, MiHataboLog, MiHataboReview } from '@/models/Hatabo.js';
import LayoutRead from '@/server/api/endpoints/hata/ui-c/get.js';
import LayoutWrite from '@/server/api/endpoints/hata/ui-c/save.js';
import { HataUiC1797292800000 } from '../../migration/1797292800000-hata-ui-c.js';

const url = process.env.HATA_UIC_TEST_URL;
if (url && !/^hataskey_uic_test_[a-z0-9_]+$/.test(new URL(url).pathname.slice(1))) throw new Error('Use a disposable hataskey_uic_test_* database');

// 実際の migration、エンティティ、行ロックを使う。開発 DB とは別の使い捨て DB の中で、テスト専用のスキーマだけを操作する。
describe.skipIf(!url)('UI C と HATabo（PostgreSQL）', () => {
	const schema = 'uic_' + randomUUID().replaceAll('-', '');
	let db: DataSource;
	let ids = 0;
	let service: HataboService;
	let policies = { canUseHatabo: true, canUseUiC: true, hataboLimit: 0, hataboWindow: 60 };
	const roles = {
		getUserPolicies: async () => policies,
		isModerator: async (user: { id: string }) => user.id === 'staff' || user.id === 'admin',
		isAdministrator: async (user: { id: string }) => user.id === 'admin',
	} as unknown as RoleService;
	const alice = { id: 'alice' } as MiLocalUser;
	const bob = { id: 'bob' } as MiLocalUser;
	const history = { limit: 50 };
	const request = (message = 'タスク「会議」を作成') => ({ message, requestId: randomUUID() });
	const claim: HataboReceipt = { slot: 0, kind: 'task.create', digest: 'a'.repeat(64), state: 'claimed' };
	const done = { status: 'done', answer: '追加しました', elapsedMs: 348 } as const;
	const migration = new HataUiC1797292800000();

	beforeAll(async () => {
		db = await new DataSource({ type: 'postgres', url, entities, schema, synchronize: false, extra: { options: '-c search_path=' + schema } }).initialize();
		await db.query('CREATE SCHEMA "' + schema + '"');
		await db.query('CREATE TABLE "user" ("id" varchar(32) PRIMARY KEY)');
		await db.query('CREATE TABLE "user_profile" ("userId" varchar(32) PRIMARY KEY REFERENCES "user"("id"))');
		await db.query('INSERT INTO "user" ("id") VALUES ($1),($2),($3),($4)', ['alice', 'bob', 'staff', 'admin']);
		await db.query('INSERT INTO "user_profile" ("userId") SELECT id FROM "user"');
		await migration.up(db);
		await migration.down(db);
		await migration.up(db);
		service = new HataboService(db, roles, { gen: () => String(++ids).padStart(12, '0') } as IdService);
	}, 30000);

	beforeEach(async () => {
		await db.query('TRUNCATE hatabo_history, hatabo_log, hatabo_review, hata_ui_c_layout');
		await db.query('UPDATE user_profile SET "hataConsentHataboDate" = now(), "hataConsentHataboVersion" = $1', [HATABO_CONSENT]);
		policies = { canUseHatabo: true, canUseUiC: true, hataboLimit: 0, hataboWindow: 60 };
	});
	afterAll(async () => {
		if (!db?.isInitialized) return;
		try {
			await db.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
		} finally {
			await db.destroy();
		}
	});

	test('現行版への同意とロールを毎回確認し、本人以外は相談を完了できない', async () => {
		await db.query('UPDATE user_profile SET "hataConsentHataboVersion" = $1 WHERE "userId" = $2', ['old', bob.id]);
		await expect(service.begin(bob.id, request())).rejects.toMatchObject({ code: 'HATABO_CONSENT_REQUIRED' });
		const a = await service.begin(alice.id, request());
		policies.canUseHatabo = false;
		await expect(service.receipt(alice.id, a.id, claim)).rejects.toMatchObject({ code: 'HATABO_FORBIDDEN' });
		policies.canUseHatabo = true;
		await expect(service.finish('staff', { id: a.id, ...done })).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
		await expect(service.checkTurn('staff', a.id)).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
		await expect(service.history('staff', history)).resolves.toEqual([]);
		await expect(service.checkTurn(alice.id, a.id)).resolves.toBeUndefined();
		await service.finish(alice.id, { id: a.id, ...done });
		await expect(service.checkTurn(alice.id, a.id)).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
	});

	test('複数タブから同じ依頼を送っても受付と実行権はひとつずつ', async () => {
		const input = request();
		const calls = await Promise.all(Array.from({ length: 6 }, () => service.begin(alice.id, input)));
		expect(calls.filter(t => !t.replay)).toHaveLength(1);
		expect(new Set(calls.map(t => t.id)).size).toBe(1);
		const id = calls[0].id;
		await expect(service.begin(alice.id, { ...input, message: '別件' })).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
		const receipts = await Promise.all(Array.from({ length: 5 }, () => service.receipt(alice.id, id, { ...claim })));
		expect(receipts.filter(t => t.granted)).toHaveLength(1);
		await service.receipt(alice.id, id, { ...claim, state: 'committed', target: 'task1' });
		await expect(service.receipt(alice.id, id, { ...claim, slot: 1 })).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
		await service.finish(alice.id, { id, ...done });
		await expect(service.finish(alice.id, { id, ...done, answer: '別の結果' })).resolves.toMatchObject(done);
		await expect(service.begin(alice.id, input)).resolves.toMatchObject({ ...done, replay: true });
		expect(await db.manager.count(MiHataboHistory)).toBe(1);
		expect(await db.manager.count(MiHataboLog)).toBe(1);
	});

	test('再送では相談枠を増やさず、未実行の編集にだけ元の控えを渡す', async () => {
		policies.hataboLimit = 2;
		const owner = alice.id;
		const first = request('「買い物」のタスクを作成');
		const initial = await service.begin(owner, first);
		await expect(service.begin(owner, first)).resolves.toMatchObject({ id: initial.id, replay: true, resumable: true, usage: { remaining: 1 } });
		await service.receipt(owner, initial.id, claim);
		await expect(service.begin(owner, first)).resolves.toMatchObject({ resumable: false });
		await service.receipt(owner, initial.id, { ...claim, state: 'committed', target: 'task1' });
		await service.finish(owner, { id: initial.id, ...done });
		const edit = { ...request('「掃除」のタスクを作成'), editId: initial.id };
		const accepted = await service.begin(owner, edit);
		expect(accepted.previous).toMatchObject([{ state: 'committed', target: 'task1' }]);
		await expect(service.begin(owner, edit)).resolves.toMatchObject({
			id: accepted.id, replay: true, resumable: true, previous: accepted.previous, usage: { remaining: 0 },
		});
		await expect(service.begin(owner, { ...edit, message: '別の内容' })).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
		await expect(service.begin(owner, { ...edit, editId: undefined, replyId: initial.id })).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
		const update = { ...claim, kind: 'task.edit', digest: 'b'.repeat(64) };
		await service.receipt(owner, accepted.id, update);
		await expect(service.begin(owner, edit)).resolves.toMatchObject({ resumable: false, previous: [{ state: 'claimed' }] });
		await service.receipt(owner, accepted.id, { ...update, state: 'committed', target: 'task1' });
		await expect(service.begin(owner, edit)).resolves.toMatchObject({ resumable: false, previous: [{ state: 'committed' }] });
		await service.finish(owner, { id: accepted.id, ...done });
		await expect(service.begin(owner, edit)).resolves.toMatchObject({ resumable: false, status: 'done' });
		expect(await db.manager.countBy(MiHataboLog, { charged: true })).toBe(2);
		expect(await db.manager.count(MiHataboHistory)).toBe(2);
	});

	test('利用枠の競合、停止、確認への回答、履歴を消しても残る利用量', async () => {
		policies.hataboLimit = 1;
		const attempts = await Promise.allSettled(Array.from({ length: 4 }, () => service.begin(alice.id, request())));
		const successful = attempts.filter(t => t.status === 'fulfilled');
		expect(successful).toHaveLength(1);
		const first = successful[0].value;
		expect(first.usage).toMatchObject({ remaining: 0, limit: 1, retryAt: expect.any(String) });
		for (const t of attempts) if (t.status === 'rejected') expect(t.reason).toMatchObject({ code: 'HATABO_QUOTA', httpStatusCode: 429, info: { retryAt: first.usage.retryAt } });
		await service.finish(alice.id, { id: first.id, status: 'question', answer: '名前は？', elapsedMs: 70 });
		const reply = () => service.begin(alice.id, { ...request('会議'), replyId: first.id });
		const replies = await Promise.allSettled([reply(), reply()]);
		expect(replies.filter(t => t.status === 'fulfilled')).toHaveLength(1);
		const stop = await service.begin(alice.id, request('ストップ'));
		await expect(service.receipt(alice.id, stop.id, claim)).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
		await service.clear(alice.id);
		await expect(service.begin(alice.id, request())).rejects.toMatchObject({ code: 'HATABO_QUOTA' });
		await expect(service.begin(bob.id, request())).resolves.toMatchObject({ replay: false });
	});

	describe('未実行の補足の訂正', () => {
		const owner = alice.id;
		const conflict = { code: 'HATABO_CONFLICT' };

		async function ask() {
			const question = await service.begin(owner, request('タスクを2件作成'));
			await service.finish(owner, { id: question.id, status: 'question', answer: '名前は？', elapsedMs: 44 });
			return question.id;
		}

		async function pending() {
			const replyId = await ask();
			const initial = { ...request('料理\n洗濯'), replyId };
			const answer = await service.begin(owner, initial);
			const changed = { ...request('料理\n買い物'), replyId, priorReplyRequestIds: [initial.requestId] };
			return { initial, changed, answer };
		}

		test('元の本文は中止済みとして監査に残し、本人の履歴と無料回答には訂正後の1件だけ残す', async () => {
			policies.hataboLimit = 1;
			const { initial, changed, answer } = await pending();
			const actual = await service.begin(owner, changed);
			expect(actual).toMatchObject({ message: changed.message, replay: false, usage: { remaining: 0 } });
			await expect(service.begin(owner, changed)).resolves.toMatchObject({ id: actual.id, replay: true, resumable: true });
			await expect(service.begin(owner, initial)).rejects.toMatchObject(conflict);
			await expect(service.receipt(owner, answer.id, claim)).rejects.toMatchObject(conflict);
			await expect(service.receipt(owner, actual.id, claim)).resolves.toMatchObject({ granted: true });
			await service.receipt(owner, actual.id, { ...claim, state: 'committed', target: 'cooking' });
			await service.finish(owner, { id: actual.id, ...done });
			await expect(service.begin(owner, { ...request('別の回答'), replyId: initial.replyId })).rejects.toMatchObject(conflict);
			expect(await service.history(owner, history)).toMatchObject([
				{ message: changed.message, status: 'done' }, { id: initial.replyId, status: 'done' },
			]);
			const logs = await db.manager.find(MiHataboLog, { order: { id: 'ASC' } });
			expect(logs).toMatchObject([
				{ charged: true, status: 'done' },
				{ charged: false, message: initial.message, status: 'stopped', receipts: [] },
				{ charged: false, message: changed.message, status: 'done' },
			]);
		});

		test.each(['claimed', 'committed', 'failed', 'done'] as const)('実行権の取得後または完了後は差し替えない %s', async state => {
			const { changed, answer } = await pending();
			if (state === 'done') await service.finish(owner, { id: answer.id, ...done });
			else {
				await service.receipt(owner, answer.id, claim);
				if (state !== 'claimed') await service.receipt(owner, answer.id, { ...claim, state });
			}
			await expect(service.begin(owner, changed)).rejects.toMatchObject(conflict);
			expect(await db.manager.count(MiHataboLog)).toBe(2);
		});

		test('同じ質問を別の回答で同時に訂正しても実行できるのは1件だけ', async () => {
			const { changed, answer } = await pending();
			const group = await Promise.allSettled([changed, { ...changed, ...request('料理\n散歩') }].map(t => service.begin(owner, t)));
			expect(group.filter(t => t.status === 'fulfilled')).toHaveLength(1);
			expect(await db.manager.countBy(MiHataboLog, { status: 'pending' })).toBe(1);
			expect(await db.manager.count(MiHataboHistory)).toBe(2);
			await expect(service.receipt(owner, answer.id, claim)).rejects.toMatchObject(conflict);
		});

		test('受付に届かなかった訂正を挟んでも最後に受け付けた補足だけを差し替える', async () => {
			const { initial, changed } = await pending();
			const second = await service.begin(owner, changed);
			const edit = {
				...request('料理\n掃除'), replyId: initial.replyId,
				priorReplyRequestIds: [initial.requestId, changed.requestId, randomUUID()],
			};
			const third = await service.begin(owner, edit);
			await expect(service.receipt(owner, second.id, claim)).rejects.toMatchObject(conflict);
			await expect(service.begin(owner, changed)).rejects.toMatchObject(conflict);
			await expect(service.begin(owner, edit)).resolves.toMatchObject({ id: third.id, replay: true, resumable: true });
			expect(await db.manager.countBy(MiHataboLog, { status: 'stopped' })).toBe(2);
			expect(await db.manager.countBy(MiHataboLog, { charged: true })).toBe(1);
			expect(await service.history(owner, history)).toMatchObject([
				{ message: edit.message, status: 'pending' }, { id: initial.replyId, status: 'done' },
			]);
		});

		test('旧回答の実行権の取得と訂正が重なっても実行できるのは片方だけ', async () => {
			const { changed, answer } = await pending();
			const [original, replacement] = await Promise.allSettled([
				service.receipt(owner, answer.id, claim),
				service.begin(owner, changed),
			]);
			if (replacement.status === 'fulfilled') {
				expect(original).toMatchObject({ status: 'rejected', reason: conflict });
				await expect(service.receipt(owner, replacement.value.id, claim)).resolves.toMatchObject({ granted: true });
			} else {
				expect(replacement.reason).toMatchObject(conflict);
				expect(original).toMatchObject({ status: 'fulfilled', value: { granted: true } });
			}
			const logs = await db.manager.findBy(MiHataboLog, { userId: owner });
			expect(logs.flatMap(t => t.receipts)).toHaveLength(1);
			expect(logs.filter(t => t.status === 'pending')).toHaveLength(1);
			expect(await db.manager.count(MiHataboHistory)).toBe(2);
		});

		test('別の質問、別の人、別の受付番号、履歴消去後には引き継げない', async () => {
			const { changed } = await pending();
			const second = await ask();
			await expect(service.begin(owner, { ...changed, replyId: second })).rejects.toMatchObject(conflict);
			await expect(service.begin(bob.id, changed)).rejects.toMatchObject(conflict);
			await expect(service.begin(owner, { ...changed, priorReplyRequestIds: [randomUUID()] })).rejects.toMatchObject(conflict);
			await expect(service.begin(owner, { ...changed, replyId: undefined })).rejects.toMatchObject(conflict);
			await service.clear(owner);
			await expect(service.begin(owner, changed)).rejects.toMatchObject(conflict);
			expect(await db.manager.count(MiHataboLog)).toBe(3);
		});
	});

	test('一括依頼の編集で行を減らしても以前の控えの slot は変わらず、同じ対象の最新版は先に返る', async () => {
		const owner = alice.id;
		const second = '「掃除」のタスクを作成';
		const first = await service.begin(owner, request('「買い物」のタスクを作成\n' + second));
		const commit = async (id: string, receipt: HataboReceipt, target: string) => {
			expect((await service.receipt(owner, id, receipt)).granted).toBe(true);
			await service.receipt(owner, id, { ...receipt, state: 'committed', target });
		};
		await commit(first.id, claim, 'shopping');
		await commit(first.id, { ...claim, digest: 'b'.repeat(64), slot: 1 }, 'cleaning');
		await service.finish(owner, { ...done, id: first.id });
		const trimmed = await service.begin(owner, { ...request(second), editId: first.id });
		await service.finish(owner, { ...done, id: trimmed.id });
		const cancelled = await service.begin(owner, { ...request('「窓掃除」のタスクを作成'), editId: trimmed.id });
		await service.finish(owner, { ...done, id: cancelled.id, status: 'stopped' });
		const rename = await service.begin(owner, { ...request('「床掃除」のタスクを作成'), editId: cancelled.id });
		expect(rename.previous.map(r => [r.slot, r.target])).toEqual([[0, 'shopping'], [1, 'cleaning']]);
		await commit(rename.id, { ...claim, digest: 'c'.repeat(64), kind: 'task.edit' }, 'cleaning');
		await service.finish(owner, { ...done, id: rename.id });
		const next = await service.begin(owner, { ...request('「掃除機」のタスクを作成'), editId: rename.id });
		expect(next.previous.map(r => [r.slot, r.kind, r.target])).toEqual([
			[0, 'task.edit', 'cleaning'], [0, 'task.create', 'shopping'], [1, 'task.create', 'cleaning'],
		]);
	});

	test('補足で完了した操作を元の文から編集しても再作成させない', async () => {
		const original = await service.begin(alice.id, request('タスクを追加'));
		await service.finish(alice.id, { ...done, id: original.id, status: 'question' });
		const reply = await service.begin(alice.id, { ...request('会議'), replyId: original.id });
		await service.receipt(alice.id, reply.id, claim);
		await service.receipt(alice.id, reply.id, { ...claim, state: 'committed', target: 'task1' });
		await service.finish(alice.id, { ...done, id: reply.id });
		const edit = await service.begin(alice.id, { ...request('会議をタスクに追加'), editId: original.id });
		expect(edit.previous).toMatchObject([{ state: 'committed', target: 'task1' }]);
		await expect(service.receipt(alice.id, edit.id, { ...claim, digest: 'b'.repeat(64) })).resolves.toMatchObject({ granted: false, target: 'task1' });
		await expect(service.begin(bob.id, { ...request(), editId: original.id })).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
	});

	test('15日の経過と全消去は本人の履歴だけに適用。管理照会には閲覧者と理由を残す', async () => {
		const old = await service.begin(alice.id, request('ＤＭを送りたい'));
		const recent = await service.begin(alice.id, request('最近の予定'));
		await service.begin(bob.id, request('別の人の予定'));
		await db.manager.update(MiHataboHistory, { id: old.id }, { createdAt: new Date(Date.now() - HATABO_HISTORY_MS) });
		await db.manager.update(MiHataboLog, { id: old.id }, { createdAt: new Date(Date.now() - HATABO_HISTORY_MS) });
		await expect(service.history(alice.id, history)).resolves.toMatchObject([{ id: recent.id }]);
		await expect(service.begin(alice.id, { ...request(), editId: old.id })).rejects.toMatchObject({ code: 'HATABO_CONFLICT' });
		await service.clear(alice.id);
		await expect(service.history(alice.id, history)).resolves.toEqual([]);
		expect(await service.history(bob.id, history)).toHaveLength(1);
		await expect(service.review(bob.id, alice.id, 'support', history)).rejects.toMatchObject({ code: 'HATABO_FORBIDDEN' });
		await expect(service.review('staff', alice.id, 'support', history)).resolves.toMatchObject([{ id: recent.id }, { id: old.id, message: '[DM]' }]);
		expect(await db.manager.find(MiHataboReview)).toMatchObject([{ reviewerId: 'staff', userId: 'alice', reason: 'support' }]);
	});

	test('管理者の相談は管理者だけが確認できる。ページを変えても権限を確認する', async () => {
		const older = await service.begin('admin', request('前の予定'));
		const recent = await service.begin('admin', request('今の予定'));
		await expect(service.review('staff', 'admin', 'support', history)).rejects.toMatchObject({ code: 'HATABO_FORBIDDEN' });
		await expect(service.review('staff', 'admin', 'incident', { limit: 1, untilId: recent.id })).rejects.toMatchObject({ code: 'HATABO_FORBIDDEN' });
		expect(await db.manager.count(MiHataboReview)).toBe(0);
		await expect(service.review('admin', 'admin', 'support', history)).resolves.toMatchObject([{ id: recent.id }, { id: older.id }]);
		expect(await db.manager.count(MiHataboReview)).toBe(1);
	});

	test.each(['前の版', null])('記録済みの版が %s でも、本人の再同意で更新し、同じ版での日時は変えない', async version => {
		const profiles = db.getRepository(MiUserProfile) as UserProfilesRepository;
		const consent = new Consent(profiles, roles, {} as import('@/core/HataTermsService.js').HataTermsService);
		const first = new Date('2025-12-01T00:00:00.000Z');
		await profiles.update(alice.id, { hataConsentHataboDate: first, hataConsentHataboVersion: version });
		const read = () => profiles.findOneOrFail({
			select: { userId: true, hataConsentHataboDate: true, hataConsentHataboVersion: true },
			where: { userId: alice.id },
		});
		const agree = () => consent.exec({ type: 'hatabo', agree: true, version: HATABO_CONSENT }, alice, null, null);
		await expect(service.begin(alice.id, request())).rejects.toMatchObject({ code: 'HATABO_CONSENT_REQUIRED' });
		await agree();
		const renewed = await read();
		expect(renewed.hataConsentHataboVersion).toBe(HATABO_CONSENT);
		expect(renewed.hataConsentHataboDate!.getTime()).toBeGreaterThan(first.getTime());
		await service.begin(alice.id, request());
		await agree();
		expect((await read()).hataConsentHataboDate).toEqual(renewed.hataConsentHataboDate);
	});

	test('運営の相談は90日で閲覧対象から外し、定期処理で本人15日・運営90日・閲覧1年を別々に削除する', async () => {
		const day = 86400000;
		const now = Date.now();
		const expired = await service.begin(alice.id, request('期限を過ぎた記録'));
		const kept = await service.begin(alice.id, request('期限内'));
		for (const entity of [MiHataboLog, MiHataboHistory]) {
			await db.manager.update(entity, expired.id, { createdAt: new Date(now - 90 * day) });
			await db.manager.update(entity, kept.id, { createdAt: new Date(now - 90 * day + 60000) });
		}
		await expect(service.review('staff', alice.id, 'support', history)).resolves.toMatchObject([{ id: kept.id }]);
		await expect(service.review('staff', alice.id, 'abuse', { ...history, untilId: kept.id })).resolves.toEqual([]);
		const [oldView, recentView] = await db.manager.find(MiHataboReview, { order: { id: 'ASC' } });
		const oneYearAgo = new Date(now);
		oneYearAgo.setUTCFullYear(oneYearAgo.getUTCFullYear() - 1);
		await db.manager.update(MiHataboReview, oldView.id, { createdAt: oneYearAgo });
		await db.manager.update(MiHataboReview, recentView.id, { createdAt: new Date(+oneYearAgo + 1000) });
		expect(await db.manager.count(MiHataboLog)).toBe(2);
		await cleanHataboRecords(db.manager, now);
		expect(await db.manager.count(MiHataboHistory)).toBe(0);
		expect(await db.manager.find(MiHataboLog)).toMatchObject([{ id: kept.id }]);
		expect(await db.manager.find(MiHataboReview)).toMatchObject([{ id: recentView.id }]);
	});

	test('UI C の初回インポートと更新は本人専用。別のタブの上書きを拒否する', async () => {
		const settings = { uiCHighlight: { target: 'hatask.garden', text: 'お花を育てよう', startsAt: new Date(Date.now() - 60000).toISOString(), endsAt: new Date(Date.now() + 60000).toISOString() } } as MiMeta;
		const read = new LayoutRead(db, roles, settings);
		const write = new LayoutWrite(db, roles);
		const item = { id: 'home', visible: true, pinned: false };
		const layout = { timelines: [item], menu: [], threads: [{ ...item, id: 'dm:a000000002', name: '相談' }], showWidgets: true, showProgress: true, motion: true, showExamples: true };
		const save = (revision: number) => write.exec({ layout, revision }, alice, null, null);
		const attempts = await Promise.allSettled([save(0), save(0)]);
		expect(attempts.filter(t => t.status === 'fulfilled')).toHaveLength(1);
		await expect(read.exec({}, bob, null, null)).resolves.toEqual({ revision: 0, layout: null, highlight: settings.uiCHighlight });
		await expect(read.exec({}, alice, null, null)).resolves.toEqual({ revision: 1, layout, highlight: settings.uiCHighlight });
		await expect(save(0)).rejects.toMatchObject({ code: 'UI_C_CONFLICT' });
		await expect(save(1)).resolves.toEqual({ revision: 2 });
		await expect(write.exec({ layout: { ...layout, timelines: [item, item] }, revision: 2 }, alice, null, null)).rejects.toMatchObject({ code: 'UI_C_LAYOUT_INVALID' });
		policies.canUseUiC = false;
		await expect(save(2)).rejects.toMatchObject({ code: 'UI_C_FORBIDDEN' });
		await expect(read.exec({}, alice, null, null)).rejects.toMatchObject({ code: 'UI_C_FORBIDDEN' });
	});
});
