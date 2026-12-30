/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { existsSync } from 'node:fs';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { ModuleRef } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import sharp from 'sharp';
import type { DataSource } from 'typeorm';
import { GlobalModule } from '@/GlobalModule.js';
import { ServerModule } from '@/server/ServerModule.js';
import { ServerService } from '@/server/ServerService.js';
import { QueueProcessorModule } from '@/queue/QueueProcessorModule.js';
import { DeleteAccountProcessorService } from '@/queue/processors/DeleteAccountProcessorService.js';
import { DriveService } from '@/core/DriveService.js';
import { InternalStorageService } from '@/core/InternalStorageService.js';
import { HataTermsService } from '@/core/HataTermsService.js';
import { HataTowerMaterialService } from '@/core/HataTowerMaterialService.js';
import { endpointRegistry } from '@/server/api/endpoint-registry.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiBlocking, MiDriveFile, MiHataTowerMaterial, MiMuting, MiUser, MiUserProfile } from '@/models/_.js';

let app: TestingModule;
let db: DataSource;
let drive: DriveService;
let service: HataTowerMaterialService;
let dir: string;

beforeAll(async () => {
	app = await Test.createTestingModule({ imports: [GlobalModule, ServerModule, QueueProcessorModule] }).compile();
	await app.init();
	db = app.get(DI.db);
	drive = app.get(DriveService, { strict: false });
	service = app.get(HataTowerMaterialService, { strict: false });
	dir = await mkdtemp(join(tmpdir(), 'tower-'));
}, 120000);
/** ベースロールの値を変える */
const setLimit = (limit: number) => { app.get(DI.meta).policies = { hataTowerMaterialLimit: limit }; };
beforeEach(async () => {
	app.get(DI.meta).policies = {};
	app.get(DI.meta).ugcVisibilityForVisitor = 'local';
	await db.query('DELETE FROM hata_tower_material');
	await db.query('DELETE FROM moderation_log');
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => {
	vi.spyOn(ServerService.prototype, 'dispose').mockResolvedValue(undefined);
	if (dir) await rm(dir, { recursive: true });
	await app?.close();
});

const call = async (name: string, params: object, me: MiUser | null): Promise<any> => {
	const { handler } = endpointRegistry.find(e => e.name === `${name}`)!;
	return await (await app.select(ServerModule).get(ModuleRef, { strict: true }).create(handler)).exec(params as never, me as never, null);
};

async function createUser(agreed = true) {
	const id = genAidx(Date.now());
	await db.getRepository(MiUser).insert({ id, username: id, usernameLower: id });
	await db.getRepository(MiUserProfile).insert({ userId: id });
	if (agreed) await app.get(HataTermsService, { strict: false }).agree(id, 'towerMaterial', 0);
	return await db.getRepository(MiUser).findOneByOrFail({ id });
}

let serial = 0;

async function upload(user: MiUser, opts: { body?: string; format?: 'png' | 'gif' | 'webp' | 'jpeg'; sensitive?: boolean } = {}) {
	const { body = '<circle cx="100" cy="100" r="80" fill="#c00"/>', format = 'png' } = opts;
	const path = join(dir, `${++serial}.${format}`);
	const data = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">${body}</svg>`)).toFormat(format).toBuffer();
	await writeFile(path, data);
	return await drive.addFile({ user, path, name: `${serial}.${format}`, force: true, sensitive: opts.sensitive ?? false });
}

const add = async (user: MiUser, title = '赤い丸') => await call('hata/tower/materials/create', { fileId: (await upload(user)).id, title }, user);
const row = (id: string) => db.getRepository(MiHataTowerMaterial).findOneBy({ id });
const rows = (userId: string) => db.getRepository(MiHataTowerMaterial).countBy({ userId });
const ownerless = () => db.query('SELECT id FROM drive_file WHERE "userId" IS NULL').then((r: unknown[]) => r.length);
const imageOf = async (id: string) => await db.getRepository(MiDriveFile).findOneByOrFail({ id: (await row(id))!.imageFileId! });
const pathOf = (file: MiDriveFile) => app.get(InternalStorageService, { strict: false }).resolvePath(file.accessKey!);
const poolIds = async (...viewers: MiUser[]) => Object.keys((await service.pool(viewers.map(v => v.id))).images).map(name => name.slice(2));

/** 絵は作らず、行だけを足す */
async function insertMany(user: MiUser, count: number) {
	const made = await add(user);
	const source = (await row(made.id))!;
	const list = Array.from({ length: count - 1 }, (_, i) => ({ ...source, id: genAidx(Date.now()), title: `${i}`, user: undefined, imageFile: undefined, sourceFile: undefined }));
	if (list.length > 0) await db.getRepository(MiHataTowerMaterial).insert(list as never);
}

describe('素材の追加', () => {
	test('仕上がりを見てから追加でき、すぐに一覧と抽選に出る。絵は本人のドライブに入らない', async () => {
		const me = await createUser();
		const file = await upload(me);
		const preview = await call('hata/tower/materials/preview', { fileId: file.id }, me);
		expect(preview.kind).toBe('cutout');
		expect(preview.dataUrl).toMatch(/^data:image\/webp;base64,/);
		expect(await rows(me.id)).toBe(0);
		const made = await call('hata/tower/materials/create', { fileId: file.id, title: '  赤い丸 ' }, me);
		expect(made).toMatchObject({ title: '赤い丸', status: 'public' });
		expect(await call('hata/tower/materials/list-mine', {}, me)).toEqual({ limit: 5, used: 1, items: [made] });
		expect(await db.getRepository(MiDriveFile).countBy({ userId: me.id })).toBe(1);
		expect(existsSync(pathOf(await imageOf(made.id)))).toBe(true);

		const pool = await call('hata/tower/materials/pool', {}, null);
		const name = `m:${made.id}`;
		expect(pool.images[name]).toEqual({ url: made.imageUrl, title: '赤い丸', author: { id: me.id, username: me.username, name: null } });
		expect(pool.shapes.find((s: any) => s.name === name).parts.length).toBeGreaterThan(0);
	});

	test('同意していなければ断る', async () => {
		const me = await createUser(false);
		const file = await upload(me);
		await expect(call('hata/tower/materials/create', { fileId: file.id, title: 'a' }, me)).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });
		await expect(call('hata/tower/materials/preview', { fileId: file.id }, me)).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });
	});

	test('使えない画像を断り、小さすぎる画像は別の理由にする', async () => {
		const [me, other] = [await createUser(), await createUser()];
		const big = await upload(me);
		await db.getRepository(MiDriveFile).update(big.id, { size: 5 * 1024 * 1024 + 1 });
		const files = [
			await upload(other), await upload(me, { sensitive: true }), await upload(me, { format: 'gif' }), big,
			await upload(me),
		];
		await writeFile(pathOf(files[4]), 'broken');
		for (const { id } of [...files, { id: 'none' }]) await expect(call('hata/tower/materials/create', { fileId: id, title: 'a' }, me)).rejects.toMatchObject({ code: 'INVALID_FILE' });
		const thin = await upload(me, { body: '<rect y="100" width="200" height="1"/>' });
		await expect(call('hata/tower/materials/preview', { fileId: thin.id }, me)).rejects.toMatchObject({ code: 'TOO_SMALL' });
		expect(await rows(me.id)).toBe(0);
	});

	test.each(['webp', 'jpeg'] as const)('%s も追加できる', async format => {
		const me = await createUser();
		const file = await upload(me, { format, body: '<rect width="200" height="200" fill="#fff"/><circle cx="100" cy="100" r="80" fill="#c00"/>' });
		expect((await call('hata/tower/materials/preview', { fileId: file.id }, me)).kind).toBe('background');
	});

	test('上限までしか追加できない。非表示は本人が削除しても数に入り、公開中を削除した分は空く', async () => {
		const [me, staff] = [await createUser(), await createUser()];
		setLimit(2);
		const [first, second] = [await add(me), await add(me)];
		await service.moderate(staff, first.id, 'hide', '理由');
		await expect(add(me)).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
		await call('hata/tower/materials/delete', { materialId: first.id }, me);
		await expect(add(me)).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
		await call('hata/tower/materials/delete', { materialId: second.id }, me);
		await add(me);
		setLimit(0);
		const newcomer = await createUser();
		await expect(add(newcomer)).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
		// 上限が下がっても、追加済みの素材は残る
		expect(await call('hata/tower/materials/list-mine', {}, me)).toMatchObject({ limit: 0, used: 2 });
		setLimit(1000);
		expect(await call('hata/tower/materials/list-mine', {}, me)).toMatchObject({ limit: 100 });
	});

	test('残り 1 のとき同時に追加しても 1 つだけで、断った分の絵は残らない', async () => {
		const me = await createUser();
		setLimit(1);
		const before = await ownerless();
		const results = await Promise.allSettled([add(me), add(me), add(me)]);
		expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
		expect(await rows(me.id)).toBe(1);
		await vi.waitFor(async () => expect(await ownerless()).toBe(before + 1));
	});

	test('追加のあとの読み取りが遅れていても（DB の複製）、追加した絵を消さない', async () => {
		const me = await createUser();
		const file = await upload(me);
		const existsBy = db.manager.existsBy.bind(db.manager);
		const outside = [
			vi.spyOn(db.manager, 'findOneOrFail').mockRejectedValue(new Error('stale')),
			vi.spyOn(db.manager, 'existsBy').mockImplementation(async (entity, where) => entity !== MiHataTowerMaterial && await existsBy(entity, where)),
		];
		const made = await service.create(me, { fileId: file.id, title: 'a' }).finally(() => outside.forEach(spy => spy.mockRestore()));
		expect(made.imageUrl).not.toBeNull();
		expect(existsSync(pathOf(await imageOf(made.id)))).toBe(true);
	});

	test('保存の途中で失敗したら、絵のファイルを残さない', async () => {
		const me = await createUser();
		const file = await upload(me);
		const before = await ownerless();
		const spy = vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('boom'));
		await expect(service.create(me, { fileId: file.id, title: 'a' })).rejects.toThrow('boom');
		spy.mockRestore();
		await vi.waitFor(async () => expect(await ownerless()).toBe(before));
	});
});

describe('素材の抽選', () => {
	test('元の画像を消しても残り、センシティブになると出ない（そのあと元を消しても戻らない）', async () => {
		const me = await createUser();
		const [kept, hidden] = [await add(me), await add(me)];
		const source = async (id: string) => await db.getRepository(MiDriveFile).findOneByOrFail({ id: (await row(id))!.sourceFileId! });
		await drive.deleteFileSync(await source(kept.id));
		const file = await source(hidden.id);
		await drive.updateFile(file, { isSensitive: true }, me);
		await drive.deleteFileSync(file);
		expect(await poolIds()).toEqual([kept.id]);
		expect(await row(hidden.id)).toMatchObject({ status: 'hidden', sourceFileId: null });
	});

	test('10 種に満たなければ、ハタキュで補う', async () => {
		const me = await createUser();
		await insertMany(me, 3);
		const { shapes, images } = await service.pool([]);
		expect(shapes).toHaveLength(10);
		expect(new Set(shapes.map(s => s.name)).size).toBe(10);
		expect(Object.keys(images)).toHaveLength(3);
		expect((await service.pool([])).shapes.map(s => s.name)).not.toEqual(shapes.map(s => s.name));
	});

	test('60 種まで、同じ人は 10 種まで', async () => {
		const users = await Promise.all(Array.from({ length: 7 }, () => createUser()));
		for (const user of users) await insertMany(user, 12);
		const { shapes, images } = await service.pool([]);
		expect(shapes).toHaveLength(60);
		const byUser = Map.groupBy(Object.values(images), i => i.author.id);
		expect(Math.max(...[...byUser.values()].map(v => v.length))).toBeLessThanOrEqual(10);
	});

	test('凍結・削除中・ブロック（両方向）・ミュートの相手の素材を出さず、部屋では全員の分を外す', async () => {
		const [me, friend, blocking, blocked, muted, friendMuted, suspended, deleted, ok] = await Promise.all(Array.from({ length: 9 }, () => createUser()));
		const made = new Map<MiUser, string>();
		for (const user of [blocking, blocked, muted, friendMuted, suspended, deleted, ok]) made.set(user, (await add(user)).id);
		await db.getRepository(MiBlocking).insert([
			{ id: genAidx(Date.now()), blockerId: blocking.id, blockeeId: me.id },
			{ id: genAidx(Date.now()), blockerId: me.id, blockeeId: blocked.id },
		]);
		await db.getRepository(MiMuting).insert([
			{ id: genAidx(Date.now()), muterId: me.id, muteeId: muted.id },
			{ id: genAidx(Date.now()), muterId: friend.id, muteeId: friendMuted.id },
		]);
		await db.getRepository(MiUser).update(suspended.id, { isSuspended: true });
		await db.getRepository(MiUser).update(deleted.id, { isDeleted: true });
		expect((await poolIds(me)).sort()).toEqual([made.get(friendMuted), made.get(ok)].sort());
		expect(await poolIds(me, friend)).toEqual([made.get(ok)]);
	});

	test('サーバーが投稿を未ログインに見せない設定なら、未ログインにはハタキュだけを出す', async () => {
		const me = await createUser();
		const made = await add(me);
		app.get(DI.meta).ugcVisibilityForVisitor = 'none';
		const { shapes, images } = await service.pool([]);
		expect([shapes.length, images]).toEqual([10, {}]);
		expect(await poolIds(me)).toEqual([made.id]);
	});

	test('ログインしていない人に見せない設定の人の素材は、未ログインには出さない', async () => {
		const [me, hidden] = [await createUser(), await createUser()];
		const made = await add(hidden);
		await db.getRepository(MiUser).update(hidden.id, { requireSigninToViewContents: true });
		expect(await poolIds()).toEqual([]);
		expect(await poolIds(me)).toEqual([made.id]);
	});
});

describe('通報と見守り', () => {
	test('通報は 1 人 1 回。自分の素材と、無い素材は断る', async () => {
		const [owner, a, b] = [await createUser(), await createUser(), await createUser()];
		const { id } = await add(owner);
		const report = (user: MiUser, materialId = id) => call('hata/tower/materials/report', { materialId, reason: '権利' }, user);
		await report(a);
		await expect(report(a)).rejects.toMatchObject({ code: 'ALREADY_REPORTED' });
		await expect(report(owner)).rejects.toMatchObject({ code: 'NOT_FOUND' });
		await expect(report(b, 'none')).rejects.toMatchObject({ code: 'NOT_FOUND' });
		await report(b);
		expect((await row(id))!.reportCount).toBe(2);
	});

	test('一覧は通報ありが先。非表示・再公開で通報の数が 0 に戻り、運営の記録が残る', async () => {
		const [owner, reporter, staff] = [await createUser(), await createUser(), await createUser()];
		const [first, second] = [await add(owner, '一'), await add(owner, '二')];
		await service.report(reporter, first.id, '権利を侵害');
		const list = (filter = 'all') => call('admin/hata/tower/materials/list', { filter }, staff);
		expect((await list()).items.map((i: any) => i.id)).toEqual([first.id, second.id]);
		expect((await list('reported')).items).toMatchObject([{ id: first.id, reportCount: 1, user: { id: owner.id }, reports: [{ reason: '権利を侵害', user: { id: reporter.id } }] }]);

		await call('admin/hata/tower/materials/moderate', { materialId: first.id, action: 'hide', reason: '確認のため' }, staff);
		expect(await row(first.id)).toMatchObject({ status: 'hidden', reportCount: 0 });
		expect(await poolIds()).toEqual([second.id]);
		expect((await list('hidden')).items.map((i: any) => i.id)).toEqual([first.id]);
		await call('admin/hata/tower/materials/moderate', { materialId: first.id, action: 'show', reason: '' }, staff);
		expect((await poolIds()).sort()).toEqual([first.id, second.id].sort());
		const logs = await db.query('SELECT "userId", info FROM moderation_log WHERE type = \'moderateHataTowerMaterial\' ORDER BY id');
		expect(logs).toMatchObject([
			{ userId: staff.id, info: { action: 'hide', reason: '確認のため', materialId: first.id, title: '一', userId: owner.id, userUsername: owner.username } },
			{ info: { action: 'show' } },
		]);
	});

	test('運営が削除すると絵のファイルも消え、本人の一覧に状態が出る。再公開はできない', async () => {
		const [owner, staff] = [await createUser(), await createUser()];
		const { id } = await add(owner);
		const path = pathOf(await imageOf(id));
		await service.moderate(staff, id, 'delete', '権利の侵害');
		await vi.waitFor(() => expect(existsSync(path)).toBe(false));
		expect(await service.listMine(owner)).toMatchObject({ used: 0, items: [{ id, status: 'removed', imageUrl: null }] });
		await expect(call('admin/hata/tower/materials/moderate', { materialId: id, action: 'show', reason: '' }, staff)).rejects.toMatchObject({ code: 'NOT_FOUND' });
	});

	test('本人が削除すると絵のファイルも消える。ほかの人は削除できない', async () => {
		const [owner, other] = [await createUser(), await createUser()];
		const { id } = await add(owner);
		const path = pathOf(await imageOf(id));
		await expect(call('hata/tower/materials/delete', { materialId: id }, other)).rejects.toMatchObject({ code: 'NOT_FOUND' });
		await call('hata/tower/materials/delete', { materialId: id }, owner);
		expect(await row(id)).toBeNull();
		await vi.waitFor(() => expect(existsSync(path)).toBe(false));
	});

	test('通報された素材を本人が削除すると、絵は消えて公開が止まり、通報は運営が片付けるまで残る', async () => {
		const [owner, reporter, staff] = [await createUser(), await createUser(), await createUser()];
		const { id } = await add(owner);
		await service.report(reporter, id, '権利を侵害');
		const path = pathOf(await imageOf(id));
		await call('hata/tower/materials/delete', { materialId: id }, owner);
		await vi.waitFor(() => expect(existsSync(path)).toBe(false));
		expect(await poolIds()).toEqual([]);
		expect(await service.listMine(owner)).toMatchObject({ used: 1, items: [{ id, status: 'hidden', imageUrl: null }] });
		expect((await service.listForStaff(staff, { filter: 'reported', limit: 10, offset: 0 })).items).toMatchObject([{ id, reportCount: 1, reports: [{ reason: '権利を侵害' }] }]);
		// 絵が無いので、再公開はできない
		await expect(service.moderate(staff, id, 'show', '')).rejects.toMatchObject({ reason: 'notFound' });
		await service.moderate(staff, id, 'delete', '');
		expect(await service.listMine(owner)).toMatchObject({ used: 0 });
	});

	test('利用者を削除すると、素材と絵のファイルも消える', async () => {
		const owner = await createUser();
		const { id } = await add(owner);
		const file = await imageOf(id);
		await app.get(DeleteAccountProcessorService, { strict: false }).process({ data: { user: { id: owner.id }, soft: false } } as never);
		expect(await row(id)).toBeNull();
		expect(await db.getRepository(MiDriveFile).findOneBy({ id: file.id })).toBeNull();
		await vi.waitFor(() => expect(existsSync(pathOf(file))).toBe(false));
	});

	test('「不要なファイルの掃除」で、素材の絵を消さない', async () => {
		const owner = await createUser();
		const { id } = await add(owner);
		const file = await imageOf(id);
		const deleted = vi.spyOn(drive, 'deleteFile').mockResolvedValue(undefined);
		await call('admin/drive/cleanup', {}, owner);
		expect(deleted.mock.calls.map(([f]) => f.id)).not.toContain(file.id);
		deleted.mockRestore();
	});
});
