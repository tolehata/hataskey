/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HataSpongeService, SPONGE_DAILY_PUBLISH_MAX, SPONGE_WORK_MAX } from '@/core/HataSpongeService.js';
import type { RoleService } from '@/core/RoleService.js';
import type { IdService } from '@/core/IdService.js';
import type { MiLocalUser } from '@/models/User.js';
import { HataSponge1797382800000 } from '../../migration/1797382800000-hata-sponge.js';
import type { DataSource } from 'typeorm';

const external = vi.hoisted(() => vi.fn());
vi.mock('@/core/RoleService.js', () => ({ RoleService: class {} }));
vi.mock('@/core/activitypub/ApDeliverManagerService.js', () => ({ ApDeliverManagerService: external }));
vi.mock('@/core/activitypub/ApResolverService.js', () => ({ ApResolverService: external }));
vi.mock('@/core/QueueService.js', () => ({ QueueService: external }));
vi.mock('@/core/NoteCreateService.js', () => ({ NoteCreateService: external }));
vi.mock('@/core/AbuseReportService.js', () => ({ AbuseReportService: external }));

const user = (id: string) => ({ id, host: null, isDeleted: false, isSuspended: false }) as MiLocalUser;
const author = user('author'), reader = user('reader'), admin = user('admin'), staff = user('staff');
const owner = { id: author.id, username: 'author', name: 'あわ' };
const mold = { width: 8, height: 6, data: Buffer.alloc(8 * 6 * 4, 77).toString('base64') };
const input = { ...mold, title: '写真', access: 'play' as const };
const denied = { code: 'SPONGE_FORBIDDEN' }, missing = { code: 'SPONGE_NOT_FOUND' };
const invalid = { code: 'SPONGE_INVALID' }, conflict = { code: 'SPONGE_CONFLICT' };

let sql: DatabaseSync;
let locks: string[];
let service: HataSpongeService;
const roles = { isModerator: vi.fn(async ({ id }: { id: string }) => ['admin', 'staff'].includes(id)) };

// 実際の migration とサービスの SQL をメモリで実行する。行ロックの直列化は PostgreSQL の結合試験で扱う。
beforeEach(async () => {
	sql = new DatabaseSync(':memory:');
	sql.function('hashtext', key => key);
	sql.function('pg_advisory_xact_lock', key => { locks.push(String(key)); return null; });
	locks = [];
	sql.exec(`
		CREATE TABLE "user" (id TEXT PRIMARY KEY, username TEXT, name TEXT, host TEXT, "movedToUri" TEXT, "isDeleted" boolean DEFAULT false, "isSuspended" boolean DEFAULT false);
		INSERT INTO "user" (id, username, name) VALUES ('author','author','あわ'), ('reader','reader',NULL), ('admin','admin','管理者'), ('staff','staff',NULL);
		CREATE TABLE blocking ("blockerId" TEXT, "blockeeId" TEXT);
		CREATE TABLE muting ("muterId" TEXT, "muteeId" TEXT, "expiresAt" TEXT);
	`);

	async function query(statement: string, params: (SQLInputValue | Date | boolean)[] = []) {
		const bindings = Object.fromEntries(params.map((value, i) => [
			'$' + (i + 1),
			typeof value === 'boolean' ? Number(value) : value instanceof Date ? value.toISOString() : value,
		]));
		const rows = sql.prepare(statement.replace(/ FOR (?:UPDATE|SHARE)(?: OF w)?\b/g, '')).all(bindings);
		for (const row of rows) {
			for (const column of ['thumbnail', 'frame', 'mold']) {
				if (typeof row[column] === 'string') row[column] = JSON.parse(row[column]);
			}
			if ('isSensitive' in row) Object.assign(row, { isSensitive: !!row.isSensitive });
		}
		return rows;
	}

	const migration = new HataSponge1797382800000();
	await migration.up({ query });
	await migration.down({ query });
	await migration.up({ query });
	const db = {
		query,
		async transaction(fn: (manager: { query: typeof query }) => Promise<unknown>) {
			sql.exec('BEGIN');
			try {
				const result = await fn({ query });
				sql.exec('COMMIT');
				return result;
			} catch (err) {
				sql.exec('ROLLBACK');
				throw err;
			}
		},
	};
	let next = 0;
	service = new HataSpongeService(db as unknown as DataSource, roles as unknown as RoleService, { gen: () => String(++next) } as IdService);
});
afterEach(() => {
	sql.close();
	expect(external).not.toHaveBeenCalled();
});

describe('スポンジ工房での公開と閲覧', () => {
	test('引っ越し済みの本人が認証キャッシュに残っていても新作の公開だけを拒む', async () => {
		const work = await service.publish(author, input, null, null);
		sql.exec(`UPDATE "user" SET "movedToUri" = 'https://example.test/other' WHERE id = 'author'`);
		await expect(service.publish(author, input, null, null)).rejects.toMatchObject(denied);
		expect(await service.list(author, {})).toEqual([work]);
		expect(await service.show(null, work)).toMatchObject({ id: work.id });
		await service.withdraw(author, work, null, null);
		expect(await service.list(null, {})).toEqual([]);
	});

	test('表示専用を既定にし、指定外の公開設定や元画像・作業状態を受け取らない', async () => {
		const payload = { ...mold, title: ' 写真 ', authorId: 'reader', visibility: 'private', thumbnail: 'https://invalid', exif: 'private', water: 1 };
		const post = await service.publish(author, payload, null, null);
		expect(post).toEqual({ id: '1', title: '写真', access: 'view', author: owner, createdAt: expect.any(String), isSensitive: false,
			thumbnail: { width: 8, height: 6, rgba: expect.any(String) } });
		expect(await service.list(null, {})).toEqual([post]);
		const view = await service.show(null, { id: post.id });
		const { thumbnail, ...summary } = post;
		expect(view).toEqual({ ...summary, frame: { ...thumbnail, vertices: expect.any(String), indices: expect.any(String) } });
		expect(sql.prepare('SELECT mold FROM hata_sponge_work').get()).toEqual({ mold: null });
		for (const viewer of [null, reader, author, admin]) {
			await expect(service.play(viewer, post)).rejects.toMatchObject({ code: 'SPONGE_VIEW_ONLY' });
		}
	});

	test('手元で遊べる作品でも型は play だけで渡す。公開情報に通報や運営記録を混ぜない', async () => {
		const post = await service.publish(author, { ...input, isSensitive: true, data: mold.data, ...{ original: 'secret' } }, null, null);
		expect(post.isSensitive).toBe(true);
		const { id, thumbnail, ...summary } = post;
		await service.report(reader, { id, reason: '非公開' }, null, null);
		expect(await service.list(author, {})).toEqual([post]);
		expect(await service.play(null, { id })).toEqual({ ...summary, id, mold });
		const view = await service.show(reader, { id });
		expect(Object.keys(view).sort()).toEqual(['access', 'author', 'createdAt', 'frame', 'id', 'isSensitive', 'title']);
		const detail = await service.inspect(admin, { id }, null, null);
		expect(detail.frame).toEqual(view.frame);
		expect(detail).not.toHaveProperty('mold');
		expect(JSON.stringify(detail)).not.toContain('secret');
	});

	test('試遊時に立体が消える縞は鑑賞のみ公開できる', async () => {
		const pixels = Buffer.alloc(384 * 24 * 4);
		for (let i = 0; i < 384 * 24; i++) {
			if (i % 16 === 7 || i % 16 === 8) pixels.set([25, 150, 200, 77], 4 * i);
		}
		const stripes = { ...input, width: 384, height: 24, data: pixels.toString('base64') };
		await expect(service.publish(author, stripes, null, null)).rejects.toMatchObject({ code: 'SPONGE_INVALID_MOLD' });
		expect(await service.list(null, {})).toEqual([]);
		const post = await service.publish(author, { ...stripes, access: 'view' }, null, null);
		expect((await service.show(null, post)).frame.indices.length).toBeGreaterThan(0);
	});

	test('公開と運営の一覧に順序・件数・カーソルと通報の絞り込みを適用する', async () => {
		const one = await service.publish(author, input, null, null);
		const two = await service.publish(reader, input, null, null);
		await service.report(reader, { id: one.id, reason: '通報' }, null, null);
		expect(await service.list(null, { limit: 1 })).toEqual([two]);
		expect(await service.list(null, { untilId: two.id, limit: 1 })).toEqual([one]);
		expect(await service.review(admin, { limit: 1, pendingOnly: true }, null, null)).toMatchObject([{ id: one.id, pendingReports: 1 }]);
		expect(await service.review(staff, { untilId: two.id }, null, null)).toMatchObject([{ id: one.id }]);
		for (const limit of [-1, 0, 1.5, 31]) await expect(service.list(null, { limit })).rejects.toMatchObject(invalid);
		await expect(service.list(null, { untilId: '\'' })).rejects.toMatchObject(invalid);
	});

	test.each([
		'INSERT INTO blocking VALUES (\'reader\', \'author\')',
		'INSERT INTO blocking VALUES (\'author\', \'reader\')',
		'INSERT INTO muting VALUES (\'reader\', \'author\', NULL)',
		'INSERT INTO muting VALUES (\'reader\', \'author\', \'2999-01-01\')',
		'UPDATE "user" SET "isSuspended"=true WHERE id=\'author\'',
		'UPDATE "user" SET "isDeleted"=true WHERE id=\'author\'',
		'UPDATE "user" SET host=\'remote.example\' WHERE id=\'author\'',
	])('通常の全経路に共通で適用する %s', async (statement) => {
		const post = await service.publish(author, input, null, null);
		sql.exec(statement);
		const viewers = statement.startsWith('UPDATE') ? [reader, null, author, staff] : [reader];
		for (const viewer of viewers) {
			expect(await service.list(viewer, {})).toEqual([]);
			await expect(service.show(viewer, post)).rejects.toMatchObject(missing);
			await expect(service.play(viewer, post)).rejects.toMatchObject(missing);
		}
		await expect(service.report(reader, { id: post.id, reason: '通報' }, null, null)).rejects.toMatchObject(missing);
		if (viewers.length === 1) expect(await service.list(null, {})).toEqual([post]);
	});
	test('相手側のミュートと期限切れのミュートでは作品を除外しない', async () => {
		const post = await service.publish(author, input, null, null);
		sql.exec("INSERT INTO muting VALUES ('author', 'reader', NULL), ('reader', 'author', '2001-01-01')");
		expect(await service.list(reader, {})).toEqual([post]);
	});

	test('凍結前の認証キャッシュに残った閲覧者は未ログイン扱いにしない', async () => {
		const post = await service.publish(author, input, null, null);
		sql.exec("UPDATE user SET isSuspended = true WHERE id='reader'");
		expect(await service.list(reader, {})).toEqual([]);
		await expect(service.show(reader, post)).rejects.toMatchObject(missing);
		await expect(service.play(reader, post)).rejects.toMatchObject(missing);
		await expect(service.report(reader, { id: post.id, reason: '通報' }, null, null)).rejects.toMatchObject(denied);
		expect(await service.list(null, {})).toEqual([post]);
	});

	test('空欄・制御文字・長すぎる文章や想定外の値を拒否する', async () => {
		for (const fields of [{ title: ' ' }, { title: 'a\0b' }, { title: '字'.repeat(61) }, { access: 'admin' }, { isSensitive: 1 }]) {
			await expect(service.publish(author, { ...input, ...fields } as typeof input, null, null)).rejects.toMatchObject(invalid);
		}
		const { id } = await service.publish(author, { ...input, title: '字'.repeat(60) }, null, null);
		for (const reason of [' ', '字'.repeat(401)]) {
			await expect(service.report(reader, { id, reason }, null, null)).rejects.toMatchObject(invalid);
			await expect(service.moderate(staff, { id, reason, action: 'delete', expectedRevision: 0 }, null, null)).rejects.toMatchObject(invalid);
		}
		await service.report(reader, { id, reason: '字'.repeat(400) }, null, null);
	});
});

describe('公開できる数の上限', () => {
	// 前からある作品を、中身を最小にして直接入れる
	function add(count: number, createdAt: string, status = 'public', authorId = 'author') {
		const insert = sql.prepare('INSERT INTO hata_sponge_work (id,"authorId","createdAt",title,status,thumbnail,frame) VALUES (?,?,?,?,?,?,?)');
		const body = ['public', 'hidden'].includes(status) ? '{}' : null;
		for (let i = 0; i < count; i++) insert.run(`${status}${createdAt}${authorId}${i}`, authorId, createdAt, '作品', status, body, body);
	}

	const ago = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

	test('公開中と非表示の合計が上限なら断り、取り下げれば公開できる', async () => {
		add(SPONGE_WORK_MAX - 2, ago(100));
		add(1, ago(100), 'hidden');
		add(30, ago(100), 'withdrawn');
		add(30, ago(100), 'deleted');
		add(40, ago(100), 'public', 'reader');
		const work = await service.publish(author, input, null, null);
		await expect(service.publish(author, input, null, null)).rejects.toMatchObject({ code: 'SPONGE_TOO_MANY_WORKS' });
		await expect(service.publish(reader, input, null, null)).resolves.toBeDefined();
		await service.withdraw(author, work, null, null);
		await expect(service.publish(author, input, null, null)).resolves.toBeDefined();
		expect(new Set(locks)).toEqual(new Set(['hata-sponge:author', 'hata-sponge:reader']));
	});

	test('24 時間の数には取り下げた作品も入れ、いちばん古い公開から 24 時間たてば空く', async () => {
		add(20, ago(25));
		add(SPONGE_DAILY_PUBLISH_MAX - 1, ago(23));
		await service.withdraw(author, await service.publish(author, input, null, null), null, null);
		const error = await service.publish(author, input, null, null).catch(err => err);
		expect(error).toMatchObject({ code: 'RATE_LIMIT_EXCEEDED', httpStatusCode: 429 });
		expect(Math.round((error.info.resetMs - Date.now()) / 60_000)).toBe(60);
		await expect(service.publish(reader, input, null, null)).resolves.toBeDefined();
	});
});

describe('本人の権限と管理操作', () => {
	test('第三者のトークン、未ログイン、リモート、凍結・削除済みでは書き込みも管理もできない', async () => {
		const { id } = await service.publish(author, input, null, null);
		const actors = [
			[admin, {}, null], [admin, null, {}], [null, null, null],
			[{ ...admin, host: 'example.org' }, null, null], [{ ...admin, isDeleted: true }, null, null],
			[{ ...admin, isSuspended: true }, null, null],
		] as const;
		sql.exec("UPDATE user SET isDeleted=true WHERE id='staff'");
		for (const [actor, token, flash] of [...actors, [staff, null, null] as const]) {
			const me = actor as MiLocalUser;
			await expect(service.publish(me, input, token, flash)).rejects.toMatchObject(denied);
			await expect(service.withdraw(me, { id }, token, flash)).rejects.toMatchObject(denied);
			await expect(service.report(me, { id, reason: '通報' }, token, flash)).rejects.toMatchObject(denied);
			await expect(service.review(me, {}, token, flash)).rejects.toMatchObject(denied);
			await expect(service.inspect(me, { id }, token, flash)).rejects.toMatchObject(denied);
			await expect(service.moderate(me, { id, expectedRevision: 0, action: 'delete', reason: '理由' }, token, flash)).rejects.toMatchObject(denied);
		}
	});

	test('作者だけが取り下げられる。自作への通報や作者による管理操作を断る', async () => {
		const { id } = await service.publish(author, input, null, null);
		await expect(service.withdraw(reader, { id }, null, null)).rejects.toMatchObject(denied);
		await expect(service.withdraw(author, { id }, {}, null)).rejects.toMatchObject(denied);
		await expect(service.report(author, { id, reason: '通報' }, null, null)).rejects.toMatchObject(denied);
		await expect(service.review(author, {}, null, null)).rejects.toMatchObject(denied);
		await expect(service.inspect(author, { id }, null, null)).rejects.toMatchObject(denied);
		await expect(service.moderate(author, { id, expectedRevision: 0, action: 'hide', reason: '理由' }, null, null)).rejects.toMatchObject(denied);
		await service.withdraw(author, { id }, null, null);
		expect(await service.inspect(admin, { id }, null, null)).toMatchObject({ status: 'withdrawn', frame: null, events: [{ action: 'withdraw', actor: owner }] });
		expect(sql.prepare('SELECT mold,frame,thumbnail FROM hata_sponge_work').get()).toEqual({ mold: null, frame: null, thumbnail: null });
		await expect(service.play(author, { id })).rejects.toMatchObject(missing);
	});

	test('通報の追加と担当者間の競合を検出し、対応を記録する。削除後は復元できない', async () => {
		const { id } = await service.publish(author, input, null, null);
		const hide = { id, action: 'hide' as const, reason: '対応' };
		await service.report(reader, { id, reason: '不適切' }, null, null);
		await expect(service.moderate(admin, { ...hide, expectedRevision: 0 }, null, null)).rejects.toMatchObject(conflict);
		const detail = await service.inspect(staff, { id }, null, null);
		expect(detail).toMatchObject({ revision: 1, pendingReports: 1, events: [{ action: 'report', actor: { id: reader.id }, reason: '不適切', pending: true }] });
		await service.moderate(staff, { ...hide, expectedRevision: 1 }, null, null);
		await expect(service.moderate(admin, { ...hide, expectedRevision: 1 }, null, null)).rejects.toMatchObject(conflict);
		await expect(service.moderate(admin, { ...hide, expectedRevision: 2 }, null, null)).rejects.toMatchObject({ code: 'SPONGE_INVALID_STATE' });
		expect(await service.review(admin, { pendingOnly: true }, null, null)).toEqual([]);
		for (const viewer of [null, author, staff]) {
			expect(await service.list(viewer, {})).toEqual([]);
			await expect(service.show(viewer, { id })).rejects.toMatchObject(missing);
			await expect(service.play(viewer, { id })).rejects.toMatchObject(missing);
		}
		await expect(service.report(reader, { id, reason: '通報' }, null, null)).rejects.toMatchObject(missing);
		const hidden = await service.inspect(admin, { id }, null, null);
		expect(hidden.frame).toEqual(detail.frame);
		expect(hidden.events).toMatchObject([{ revision: 2, action: 'hide', actor: { id: staff.id }, createdAt: expect.any(String), reason: '対応' }, { pending: false }]);
		await service.moderate(admin, { ...hide, action: 'restore', expectedRevision: 2 }, null, null);
		expect(await service.play(null, { id })).toMatchObject({ mold });
		await service.report(reader, { id, reason: '別件' }, null, null);
		await service.moderate(admin, { ...hide, action: 'dismiss', expectedRevision: 4 }, null, null);
		expect(await service.show(null, { id })).toMatchObject({ id });
		await expect(service.moderate(admin, { ...hide, action: 'dismiss', expectedRevision: 5 }, null, null)).rejects.toMatchObject({ code: 'SPONGE_INVALID_STATE' });
		await service.moderate(staff, { ...hide, action: 'delete', expectedRevision: 5 }, null, null);
		expect(sql.prepare('SELECT mold,frame,thumbnail FROM hata_sponge_work').get()).toEqual({ mold: null, frame: null, thumbnail: null });
		await expect(service.moderate(admin, { ...hide, action: 'restore', expectedRevision: 6 }, null, null)).rejects.toMatchObject({ code: 'SPONGE_INVALID_STATE' });
		const deleted = await service.inspect(admin, { id, untilRevision: 3 }, null, null);
		expect(deleted).toMatchObject({ status: 'deleted', frame: null, events: hidden.events, nextUntilRevision: null });
	});

	test('記録の失敗で処理も巻き戻し、剥奪された管理権限を再利用させない', async () => {
		const { id } = await service.publish(author, input, null, null);
		sql.exec("CREATE TRIGGER fail BEFORE INSERT ON hata_sponge_event BEGIN SELECT RAISE(ABORT, 'audit failed'); END");
		const action = { id, expectedRevision: 0, action: 'delete' as const, reason: '理由' };
		await expect(service.moderate(staff, action, null, null)).rejects.toThrow('audit failed');
		expect(await service.play(null, { id })).toMatchObject({ mold });
		roles.isModerator.mockResolvedValueOnce(false);
		await expect(service.moderate(staff, action, null, null)).rejects.toMatchObject(denied);
	});

	test('担当者は通報の続きも重複せず読める。追加分を旧版で閉じられない', async () => {
		const { id } = await service.publish(author, input, null, null);
		for (let i = 0; i < 51; i++) {
			await service.report(reader, { id, reason: String(i) }, null, null);
		}
		const page = await service.inspect(staff, { id }, null, null);
		expect(page.events).toHaveLength(50);
		expect(page.nextUntilRevision).toBe(2);
		await service.report(reader, { id, reason: '追加' }, null, null);
		const older = await service.inspect(staff, { id, untilRevision: page.nextUntilRevision! }, null, null);
		expect(older.events).toMatchObject([{ pending: true, revision: 1, reason: '0' }]);
		expect(older.nextUntilRevision).toBeNull();
		await expect(service.moderate(admin, { id, reason: '確認', expectedRevision: page.revision, action: 'dismiss' }, null, null)).rejects.toMatchObject(conflict);
	});

	test('通報者の退会で通報を匿名化し、作者の退会で作品と操作履歴を消す', async () => {
		const { id } = await service.publish(author, input, null, null);
		await service.report(reader, { id, reason: '通報' }, null, null);
		sql.exec("DELETE FROM user WHERE id='reader'");
		expect(await service.inspect(staff, { id }, null, null)).toMatchObject({ events: [{ actor: null }] });
		sql.exec("DELETE FROM user WHERE id='author'");
		expect(await service.review(admin, {}, null, null)).toEqual([]);
		expect(sql.prepare('SELECT * FROM hata_sponge_event').all()).toEqual([]);
	});
});
