/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { ModuleRef } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import type { DataSource } from 'typeorm';
import { GlobalModule } from '@/GlobalModule.js';
import { ServerModule } from '@/server/ServerModule.js';
import { ServerService } from '@/server/ServerService.js';
import { HataTermsService } from '@/core/HataTermsService.js';
import * as endpoints from '@/server/api/endpoint-list.js';
import { endpointRegistry } from '@/server/api/endpoint-registry.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiUser, MiUserProfile } from '@/models/_.js';
import { HataTerms1798300500000 } from '../../migration/1798300500000-hata-terms.js';

const T0 = Date.parse('2026-12-28T00:00:00Z');

let app: TestingModule;
let db: DataSource;
let service: HataTermsService;
let admin: MiUser;

beforeAll(async () => {
	app = await Test.createTestingModule({ imports: [GlobalModule, ServerModule] }).compile();
	await app.init();
	db = app.get(DI.db);
	service = app.get(HataTermsService, { strict: false });
}, 120000);
beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: T0 });
	await db.query('DELETE FROM hata_consent_record');
	await db.query('DELETE FROM hata_terms_revision');
	await db.query('UPDATE user_profile SET "hataConsentNoteCharm" = false, "hataConsentTowerMaterial" = false');
	await db.query('DELETE FROM moderation_log');
	admin = await createUser();
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => {
	vi.spyOn(ServerService.prototype, 'dispose').mockResolvedValue(undefined);
	await app?.close();
});

async function createUser() {
	const id = genAidx(Date.now());
	await db.getRepository(MiUser).insert({ id, username: id, usernameLower: id });
	await db.getRepository(MiUserProfile).insert({ userId: id });
	return await db.getRepository(MiUser).findOneByOrFail({ id });
}

const call = async (name: string, params: object, me: MiUser): Promise<any> => {
	const { handler } = endpointRegistry.find(e => e.name === `${name}`)!;
	return await (await app.select(ServerModule).get(ModuleRef, { strict: true }).create(handler)).exec(params as never, me as never, null);
};
const consent = (me: MiUser, params: object) => call('hata/consent/update', { type: 'noteCharm', agree: true, ...params }, me);
const get = (me: MiUser, type = 'noteCharm') => call('hata/consent/get', { type }, me);
const records = (userId: string) => db.query('SELECT kind, revision, "agreedAt" FROM hata_consent_record WHERE "userId" = $1 ORDER BY "agreedAt", revision', [userId]);
const update = (expectedRevision: number, p: object = {}) => service.update(admin, { kind: 'noteCharm', body: '新しい規約', expectedRevision, reconsent: false, ...p });

describe('規約の版', () => {
	test('まだ変えていなければ版 0。変えると 1、初期の文章に戻すと 2 になり、前の版も残る', async () => {
		expect(await service.current('noteCharm')).toEqual({ kind: 'noteCharm', revision: 0, body: null, updatedAt: null });
		expect(await update(0)).toEqual({ revision: 1, cleared: 0 });
		expect(await service.current('noteCharm')).toEqual({ kind: 'noteCharm', revision: 1, body: '新しい規約', updatedAt: new Date(T0) });
		expect((await service.current('towerMaterial')).revision).toBe(0);
		expect(await update(1, { body: null })).toEqual({ revision: 2, cleared: 0 });
		expect(await service.current('noteCharm')).toMatchObject({ revision: 2, body: null });
		expect((await service.history('noteCharm')).map(r => [r.revision, r.body, r.editorId, r.reconsent])).toEqual([[2, null, admin.id, false], [1, '新しい規約', admin.id, false]]);
	});

	test('見ていた版が古ければ断り、同時の更新は 1 つだけ通る', async () => {
		await expect(update(1)).rejects.toMatchObject({ reason: 'conflict' });
		expect(await service.history('noteCharm')).toHaveLength(0);
		const results = await Promise.allSettled([update(0, { body: 'A' }), update(0, { body: 'B' })]);
		expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
		expect(await service.history('noteCharm')).toHaveLength(1);
	});

	test('空白だけの文章は断る', async () => {
		await expect(update(0, { body: ' \n　' })).rejects.toMatchObject({ reason: 'empty' });
	});

	test('再同意を求めたときだけ、その種類の印が外れる。同意の履歴は残る', async () => {
		const [a, b] = [await createUser(), await createUser()];
		for (const user of [a, b]) await service.agree(user.id, 'noteCharm', 0);
		await service.agree(a.id, 'towerMaterial', 0);
		expect((await update(0)).cleared).toBe(0);
		expect(await service.hasAgreed(a.id, 'noteCharm')).toBe(true);
		expect((await update(1, { reconsent: true })).cleared).toBe(2);
		expect(await service.hasAgreed(a.id, 'noteCharm')).toBe(false);
		expect(await service.hasAgreed(a.id, 'towerMaterial')).toBe(true);
		expect(await get(a)).toEqual({ agreed: false, agreedAt: null, version: null });
		expect(await records(a.id)).toHaveLength(2);
	});

	test('再同意では、索引のある列でローカルの利用者だけに絞る', async () => {
		const [local, remote] = [await createUser(), await createUser()];
		await db.getRepository(MiUserProfile).update({ userId: remote.id }, { userHost: 'remote.example' });
		for (const user of [local, remote]) await service.agree(user.id, 'noteCharm', 0);
		expect((await update(0, { reconsent: true })).cleared).toBe(1);
	});
});

describe('同意', () => {
	test('見ていた版と日時を残す。同じ版の 2 回目では何も変わらない', async () => {
		const me = await createUser();
		await update(0);
		await consent(me, { version: '1' });
		vi.setSystemTime(T0 + 5000);
		await Promise.all([consent(me, { version: '1' }), consent(me, { version: '1' })]);
		expect(await get(me)).toEqual({ agreed: true, agreedAt: new Date(T0).toISOString(), version: '1' });
		expect(await records(me.id)).toEqual([{ kind: 'noteCharm', revision: 1, agreedAt: new Date(T0) }]);
	});

	test('同じ版への同時の同意でも、履歴は 1 行', async () => {
		const me = await createUser();
		await Promise.all([0, 1, 2].map(() => service.agree(me.id, 'towerMaterial', 0)));
		expect(await records(me.id)).toHaveLength(1);
		expect(await get(me, 'towerMaterial')).toMatchObject({ agreed: true, version: '0' });
	});

	test.each([undefined, '0', '2', 'forged', ''])('文章が変わったあと、違う版（%s）への同意は断る', async version => {
		const me = await createUser();
		await update(0);
		await expect(consent(me, { version })).rejects.toMatchObject({ code: 'TERMS_CHANGED' });
		expect(await service.hasAgreed(me.id, 'noteCharm')).toBe(false);
		expect(await records(me.id)).toHaveLength(0);
	});

	test('版を送らない画面からの同意は、版 0 の間だけ受ける', async () => {
		const me = await createUser();
		await consent(me, {});
		expect(await get(me)).toMatchObject({ agreed: true, version: '0' });
	});

	test('取り消すと印だけが外れ、同じ版にもう一度同意すると履歴が増える', async () => {
		const me = await createUser();
		await consent(me, {});
		await consent(me, { agree: false });
		expect(await get(me)).toEqual({ agreed: false, agreedAt: null, version: null });
		vi.setSystemTime(T0 + 1000);
		await consent(me, {});
		expect(await records(me.id)).toHaveLength(2);
	});

	test('再同意を求める更新と同時に来た同意で、古い版の印が残らない', async () => {
		const users = await Promise.all(Array.from({ length: 8 }, createUser));
		const agrees = users.map(u => service.agree(u.id, 'noteCharm', 0).catch(() => {}));
		await Promise.all([...agrees.slice(0, 4), update(0, { reconsent: true }), ...agrees.slice(4)]);
		for (const u of users) expect(await service.hasAgreed(u.id, 'noteCharm')).toBe(false);
	});
});

describe('API', () => {
	test('編集は管理者だけ、表示はログインした人だけ', () => {
		const metas = endpoints as unknown as Record<string, { meta: object }>;
		expect(metas['admin/hata/terms/update'].meta).toMatchObject({ requireCredential: true, requireAdmin: true, secure: true });
		expect(metas['admin/hata/terms/show'].meta).toMatchObject({ requireCredential: true, requireAdmin: true, secure: true });
		expect(metas['hata/terms/show'].meta).toMatchObject({ requireCredential: true });
	});

	test('更新すると表示と履歴に出て、運営の記録に残る', async () => {
		const params = { kind: 'noteCharm', body: '一行目\n<b>二行目</b>', expectedRevision: 0, reconsent: true };
		await service.agree(admin.id, 'noteCharm', 0);
		expect(await call('admin/hata/terms/update', params, admin)).toEqual({ revision: 1, cleared: 1 });
		await expect(call('admin/hata/terms/update', params, admin)).rejects.toMatchObject({ code: 'CONFLICT' });
		await expect(call('admin/hata/terms/update', { ...params, expectedRevision: 1, body: '  ' }, admin)).rejects.toMatchObject({ code: 'EMPTY' });
		await expect(call('admin/hata/terms/update', { ...params, expectedRevision: 1, body: 'あ'.repeat(5001) }, admin)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(await call('admin/hata/terms/update', { ...params, expectedRevision: 1, body: 'あ'.repeat(5000), reconsent: false }, admin)).toEqual({ revision: 2, cleared: 0 });
		expect(await call('hata/terms/show', { kind: 'noteCharm' }, admin)).toEqual({ kind: 'noteCharm', revision: 2, body: 'あ'.repeat(5000), updatedAt: new Date(T0).toISOString() });
		const shown = await call('admin/hata/terms/show', { kind: 'noteCharm' }, admin);
		expect(shown).toMatchObject({ revision: 2 });
		expect(shown.history[1]).toEqual({ revision: 1, body: params.body, editor: { id: admin.id, username: admin.username }, createdAt: new Date(T0).toISOString(), reconsent: true });
		const logs = await db.query('SELECT "userId", info FROM moderation_log WHERE type = \'updateHataTerms\' ORDER BY id');
		expect(logs).toHaveLength(2);
		expect(logs[0]).toEqual({ userId: admin.id, info: { kind: 'noteCharm', revision: 1, before: null, after: params.body, reconsent: true, cleared: 1 } });
	});

	test('同意管理の一覧に版が出て、素材の同意で絞り込める', async () => {
		const [yes, no] = [await createUser(), await createUser()];
		await service.agree(yes.id, 'towerMaterial', 0);
		await service.agree(yes.id, 'noteCharm', 0);
		const list = async (filter: string) => (await call('admin/hata/consent-list', { filter, limit: 100 }, admin)).users;
		const agreed = await list('towerMaterial');
		expect(agreed).toHaveLength(1);
		expect(agreed[0]).toMatchObject({ id: yes.id, hataConsentNoteCharmVersion: 0, hataConsentTowerMaterial: true, hataConsentTowerMaterialDate: new Date(T0).toISOString(), hataConsentTowerMaterialVersion: 0 });
		const pending = await list('towerMaterialPending');
		expect(pending.map((u: { id: string }) => u.id)).toContain(no.id);
		expect(pending.map((u: { id: string }) => u.id)).not.toContain(yes.id);
	});
});

test('移行：前からの同意と日時を保ち、版 0 と履歴 1 行を付ける。戻すと元の列だけになる', async () => {
	const [agreed, undated, pending] = [await createUser(), await createUser(), await createUser()];
	const at = new Date('2026-10-27T01:02:03Z');
	const runner = db.createQueryRunner();
	const migration = new HataTerms1798300500000();
	await migration.down(runner);
	const columns = (await runner.query('SELECT column_name AS name FROM information_schema.columns WHERE table_name = \'user_profile\' AND column_name LIKE \'hataConsent%\'')).map((c: { name: string }) => c.name);
	expect(columns).toEqual(expect.arrayContaining(['hataConsentNoteCharm', 'hataConsentNoteCharmDate']));
	expect(columns.filter((c: string) => c.includes('TowerMaterial') || c === 'hataConsentNoteCharmVersion')).toEqual([]);
	await runner.query('UPDATE user_profile SET "hataConsentNoteCharm" = true, "hataConsentNoteCharmDate" = $2 WHERE "userId" = $1', [agreed.id, at]);
	await runner.query('UPDATE user_profile SET "hataConsentNoteCharm" = true WHERE "userId" = $1', [undated.id]);
	await migration.up(runner);
	await runner.release();
	expect(await get(agreed)).toEqual({ agreed: true, agreedAt: at.toISOString(), version: '0' });
	expect(await records(agreed.id)).toEqual([{ kind: 'noteCharm', revision: 0, agreedAt: at }]);
	expect(await get(undated)).toEqual({ agreed: true, agreedAt: null, version: '0' });
	expect(await get(pending)).toEqual({ agreed: false, agreedAt: null, version: null });
	expect(await records(pending.id)).toHaveLength(0);
});
