/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as argon2 from 'argon2';
import { QueryFailedError } from 'typeorm';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DeleteAccountService } from '@/core/DeleteAccountService.js';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { defaultLogRedactor } from '@/logging/LogNormalizer.js';
import { MiHataConcrntSignin } from '@/models/HataConcrntSignin.js';
import ListEndpoint from '@/server/api/endpoints/admin/registration-applications.js';
import ApplyEndpoint, { meta as applyMeta } from '@/server/api/endpoints/registration/apply.js';
import { FakeRows } from './helpers/concrnt-fake-rows.js';
import { FakeRedis } from './helpers/fake-redis.js';

vi.mock('argon2', async importOriginal => {
	const original = await importOriginal<typeof import('argon2')>();
	return { ...original, hash: vi.fn(original.hash) };
});

const applicant = { username: 'Applicant', password: 'password123', reason: '参加したいです', email: 'applicant@example.test' };
const identity = { ccid: 'con1applicant', name: 'ふゆ', domain: 'concrnt.example' };
const errors = {
	unavailable: { code: 'CONCRNT_SIGNIN_UNAVAILABLE', id: 'b15a57c7-50dd-474d-a475-1e964d32878b', httpStatusCode: 403 },
	ticketExpired: { code: 'CONCRNT_TICKET_EXPIRED', id: '46ab4ffc-f2a2-46ab-a3b5-986a6c99c512', httpStatusCode: 400 },
	alreadyLinked: { code: 'CONCRNT_ALREADY_LINKED', id: '4c9a3822-669d-4132-a721-c8b681ee0a7f', httpStatusCode: 400 },
	disabled: { code: 'REGISTRATION_APPLICATIONS_DISABLED' },
	saveFailed: { code: 'REGISTRATION_APPLICATION_SAVE_FAILED' },
};

type Application = { id: string; username: string; hashedPassword: string; email: string; status: string };

function fixture() {
	const serverMeta = { registrationClosed: false, disableRegistration: true, preservedUsernames: [], enableConcrntSignin: true } as Record<string, unknown>;
	const redis = new FakeRedis();
	const links = new FakeRows();
	const applications = new Map<string, Application>();
	const events: string[] = [];
	const hooks: Record<string, (() => void) | undefined> = {};
	const at = (phase: string) => { events.push(phase); hooks[phase]?.(); };
	let ids = 0;
	const idService = { gen: () => `id${++ids}` };

	const insertApplication = async (row: Application) => { applications.set(row.id, row); at('insert'); };
	// 取引の代わり。失敗したら、申請と連携の両方を元に戻す
	const db = {
		transaction: vi.fn(async (fn: (manager: unknown) => Promise<unknown>) => {
			const before = { links: new Map(links.rows), applications: new Map(applications) };
			try {
				const result = await fn({ getRepository: (entity: unknown) => entity === MiHataConcrntSignin ? links : { insert: insertApplication, findOne: async () => null } });
				at('commit');
				return result;
			} catch (e) {
				links.rows = before.links;
				applications.clear();
				for (const [k, v] of before.applications) applications.set(k, v);
				throw e;
			}
		}),
	};
	const repository = {
		exists: vi.fn(async () => false),
		insert: vi.fn(insertApplication),
	};
	const none = { exists: vi.fn(async () => false) };
	const concrnt = new HataConcrntSigninService(
		{ url: 'https://hata.example' } as never, serverMeta as never, redis as never, db as unknown as DataSource,
		links as never, { findOneBy: async ({ id }: { id: string }) => ({ id, host: null, isDeleted: false }) } as never, idService as never,
	);
	const captcha = { verifyTestcaptcha: vi.fn(async () => undefined) };
	const notification = { notifyNewApplication: vi.fn(async () => undefined) };
	const apply = new ApplyEndpoint(
		serverMeta as never, repository as never, none as never, none as never, idService as never, captcha as never, notification as never,
		db as never, concrnt,
	);
	const issue = async () => (await concrnt.proofs.issue('identity', identity)).proofToken;
	const send = (extra: object = {}) => apply.exec({ ...applicant, ...extra }, null, null, null);
	const proofOf = (token: string) => concrnt.proofs.read('identity', token);
	const nothingSaved = () => {
		expect([...applications.values()]).toEqual([]);
		expect(notification.notifyNewApplication).not.toHaveBeenCalled();
	};
	return { serverMeta, redis, links, applications, events, hooks, db, repository, none, concrnt, captcha, notification, issue, send, proofOf, nothingSaved };
}

beforeEach(() => { vi.mocked(argon2.hash).mockClear(); });
afterEach(() => {
	vi.unstubAllEnvs();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('registration/apply：引換券なし', () => {
	test('今までどおり申請でき、パスワードは argon2 のハッシュで、連携の行はできない', async () => {
		const f = fixture();
		expect(await f.send()).toEqual({ success: true });
		const [row] = f.applications.values();
		expect(row.hashedPassword).toMatch(/^\$argon2/);
		expect(await argon2.verify(row.hashedPassword, applicant.password)).toBe(true);
		expect(f.links.rows.size).toBe(0);
		expect(f.repository.insert).toHaveBeenCalledOnce();
		expect(f.db.transaction).not.toHaveBeenCalled();
	});

	test('コンカレントでのログインが切でも、Redis が落ちていても申請できる', async () => {
		const f = fixture();
		f.serverMeta.enableConcrntSignin = false;
		for (const key of ['get', 'set', 'getdel'] as const) vi.spyOn(f.redis, key).mockRejectedValue(new Error('down'));
		expect(await f.send()).toEqual({ success: true });
	});
});

describe('registration/apply：引換券あり', () => {
	test('申請の行と連携の行ができ、書き終えてから引換券を使い終える', async () => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		const consume = vi.spyOn(f.concrnt.proofs, 'consume').mockImplementation(async (kind, token) => { f.events.push('consume'); return await Object.getPrototypeOf(f.concrnt.proofs).consume.call(f.concrnt.proofs, kind, token); });
		expect(await f.send({ concrntProofToken })).toEqual({ success: true });
		const [row] = f.applications.values();
		expect(row).toMatchObject({ username: 'Applicant', status: 'pending', email: applicant.email, hashedPassword: expect.stringMatching(/^\$argon2/) });
		expect([...f.links.rows.values()]).toMatchObject([{ ...identity, applicationId: row.id, userId: null }]);
		expect(f.events).toEqual(['insert', 'commit', 'consume']);
		expect(consume).toHaveBeenCalledExactlyOnceWith('identity', concrntProofToken);
		expect(await f.proofOf(concrntProofToken)).toBeNull();
		expect(f.notification.notifyNewApplication).toHaveBeenCalledOnce();
	});

	test('引換券を使い終えられなくても、申請は成功する', async () => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		vi.spyOn(f.redis, 'getdel').mockRejectedValue(new Error('down'));
		expect(await f.send({ concrntProofToken })).toEqual({ success: true });
		expect(f.applications.size).toBe(1);
		expect(f.links.rows.size).toBe(1);
	});

	test.each(['期限切れ', '知らない券', '空の文字列', '長すぎる', 'ほかの種類'])('使えない引換券（%s）は CONCRNT_TICKET_EXPIRED。連携なしで受け付けず、ハッシュも作らない', async kind => {
		const f = fixture();
		let concrntProofToken = { '知らない券': 'unknown', '空の文字列': '', '長すぎる': 'a'.repeat(1000) }[kind];
		if (kind === '期限切れ') {
			concrntProofToken = await f.issue();
			const later = Date.now() + 3600_000;
			vi.useFakeTimers({ toFake: ['Date'], now: later });
		}
		if (kind === 'ほかの種類') concrntProofToken = (await f.concrnt.proofs.issue('move', { ...identity, userId: 'u1', startedAt: Date.now() })).proofToken;
		await expect(f.send({ concrntProofToken })).rejects.toMatchObject(errors.ticketExpired);
		f.nothingSaved();
		expect(argon2.hash).not.toHaveBeenCalled();
	});

	test.each([null, 1, {}, ['a']])('文字列でない引換券（%j）は INVALID_PARAM。なしとして扱わない', async concrntProofToken => {
		const f = fixture();
		await expect(f.send({ concrntProofToken })).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		f.nothingSaved();
	});

	test.each(['username', 'email'])('%s の重複で失敗しても引換券は残り、直して送ると通る', async field => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		const read = vi.spyOn(f.concrnt.proofs, 'read');
		if (field === 'username') f.none.exists.mockResolvedValueOnce(true);
		else f.repository.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
		await expect(f.send({ concrntProofToken })).rejects.toMatchObject({ code: field === 'username' ? 'USERNAME_ALREADY_EXISTS' : 'EMAIL_ALREADY_EXISTS' });
		// 重複の検査が先
		expect(read).not.toHaveBeenCalled();
		f.nothingSaved();
		expect(await f.proofOf(concrntProofToken)).toEqual(identity);
		expect(await f.send({ concrntProofToken })).toEqual({ success: true });
		expect(f.links.rows.size).toBe(1);
	});

	test.each(['アカウント', 'ほかの申請'])('その ID が%sと連携済みなら CONCRNT_ALREADY_LINKED。申請の行は残らず、引換券なしなら申請できる', async owner => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		if (owner === 'アカウント') await f.concrnt.link('u1', identity);
		else await f.concrnt.attachApplication({ getRepository: () => f.links } as never, 'other', identity);
		const before = [...f.links.rows.values()];
		const error = await f.send({ concrntProofToken }).catch(e => e);
		expect(error).toMatchObject(errors.alreadyLinked);
		expect(error.info).toBeUndefined();
		expect(error.cause).toBeUndefined();
		for (const secret of [identity.ccid, identity.name, concrntProofToken, applicant.email]) expect(`${JSON.stringify(error)} ${error.stack}`).not.toContain(secret);
		f.nothingSaved();
		expect([...f.links.rows.values()]).toEqual(before);
		expect(await f.proofOf(concrntProofToken)).toEqual(identity);
		expect(await f.send()).toEqual({ success: true });
	});

	test('許可が切なら、CAPTCHA を使う前に CONCRNT_SIGNIN_UNAVAILABLE', async () => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		vi.stubEnv('NODE_ENV', 'production');
		Object.assign(f.serverMeta, { enableTestcaptcha: true, enableConcrntSignin: false });
		await expect(f.send({ concrntProofToken })).rejects.toMatchObject(errors.unavailable);
		expect(f.captcha.verifyTestcaptcha).not.toHaveBeenCalled();
		f.nothingSaved();
		f.serverMeta.enableConcrntSignin = true;
		expect(await f.send({ concrntProofToken })).toEqual({ success: true });
		expect(f.captcha.verifyTestcaptcha).toHaveBeenCalledOnce();
	});

	test.each(['ハッシュを作る間', '申請の行を書く間'])('%sに許可が切になったら CONCRNT_SIGNIN_UNAVAILABLE で、何も残らない', async phase => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		const off = () => { f.serverMeta.enableConcrntSignin = false; };
		if (phase === 'ハッシュを作る間') vi.mocked(argon2.hash).mockImplementationOnce(async () => { off(); return 'hash'; });
		else f.hooks.insert = off;
		await expect(f.send({ concrntProofToken })).rejects.toMatchObject(errors.unavailable);
		f.nothingSaved();
		expect(f.links.rows.size).toBe(0);
	});

	test.each(['引換券を読む間', 'ハッシュを作る間', '申請の行を書く間', '連携の行を書く間'])('%sに申請の受け付けが止まったら、何も残らない', async phase => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		const off = () => { f.serverMeta.disableRegistration = false; };
		if (phase === '引換券を読む間') vi.spyOn(f.concrnt.proofs, 'read').mockImplementationOnce(async () => { off(); return identity; });
		if (phase === 'ハッシュを作る間') vi.mocked(argon2.hash).mockImplementationOnce(async () => { off(); return 'hash'; });
		if (phase === '申請の行を書く間') f.hooks.insert = off;
		if (phase === '連携の行を書く間') f.links.beforeInsert = off;
		await expect(f.send({ concrntProofToken })).rejects.toMatchObject(errors.disabled);
		if (phase === '引換券を読む間') expect(argon2.hash).not.toHaveBeenCalled();
		f.nothingSaved();
		expect(f.links.rows.size).toBe(0);
	});

	test.each(['申請の行', '連携の行', 'コミット'])('%sの想定外の DB のエラーは、値を含まない REGISTRATION_APPLICATION_SAVE_FAILED', async phase => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		const secrets = [identity.ccid, identity.name, concrntProofToken, applicant.email];
		const fail = () => { throw new QueryFailedError('INSERT', secrets, Object.assign(new Error(secrets.join()), { detail: secrets.join() })); };
		if (phase === '申請の行') f.hooks.insert = fail;
		if (phase === '連携の行') f.links.beforeInsert = fail;
		if (phase === 'コミット') f.hooks.commit = fail;
		const error = await f.send({ concrntProofToken }).catch(e => e);
		expect(error).toMatchObject(errors.saveFailed);
		expect(error.info).toBeUndefined();
		expect(error.cause).toBeUndefined();
		for (const secret of secrets) expect(`${JSON.stringify(error)} ${error.stack}`).not.toContain(secret);
		f.nothingSaved();
		expect(f.links.rows.size).toBe(0);
		expect(await f.proofOf(concrntProofToken)).toEqual(identity);
	});

	test.each(['連携できた', '連携を調べられない'])('申請の行が書けず、その間に同じ ID が%sとき', async state => {
		const f = fixture();
		const concrntProofToken = await f.issue();
		f.hooks.insert = () => { throw new QueryFailedError('INSERT', [], new Error('duplicate username')); };
		// 先に終わった同じ申請が書いた行は、取引のあとで読める
		const lookup = vi.spyOn(f.links, 'findOneBy');
		if (state === '連携できた') lookup.mockResolvedValueOnce({ ...identity, userId: null, applicationId: 'other' } as MiHataConcrntSignin);
		else lookup.mockRejectedValueOnce(new Error(identity.ccid));
		await expect(f.send({ concrntProofToken })).rejects.toMatchObject(state === '連携できた' ? errors.alreadyLinked : errors.saveFailed);
		f.nothingSaved();
	});

	test('エラーは決めた code・id・HTTP で公開し、引換券の項目はログで伏せ字になる', () => {
		const published = Object.values(applyMeta.errors);
		for (const error of [errors.unavailable, errors.ticketExpired, errors.alreadyLinked]) expect(published).toContainEqual(expect.objectContaining(error));
		expect(defaultLogRedactor(['body'], 'concrntProofToken')).toBe(true);
	});
});

describe('admin/registration-applications の concrnt', () => {
	const email = 'applicant@example.test';

	function listFixture(isRoot: boolean, rows: { id: string; status: string; concrnt?: { ccid: string; name: string | null; domain: string | null } }[]) {
		const links = new FakeRows();
		rows.forEach((row, n) => {
			if (row.concrnt) links.rows.set(`l${n}`, { id: `l${n}`, userId: null, applicationId: row.id, linkedAt: new Date(), lastUsedAt: null, ...row.concrnt } as MiHataConcrntSignin);
		});
		const find = vi.spyOn(links, 'find');
		const concrnt = new HataConcrntSigninService({ url: 'https://hata.example' } as never, { enableConcrntSignin: false } as never, {} as never, {} as never, links as never, {} as never, {} as never);
		const viewer = { userId: 'me', name: null, username: 'me', isRoot, isAdministrator: isRoot, eligibilityKey: 'k' };
		const review = { assertStaff: async () => viewer, getCurrentStaff: async () => [viewer], packReview: () => ({ revision: 'r', voters: [] }) };
		const applications = rows.map(row => ({ id: row.id, username: row.id, reason: 'r', email, status: row.status, createdAt: new Date(), personalDataDeletedAt: null, rejectedAt: null }));
		const list = new ListEndpoint({ disableRegistration: true } as never, { find: async () => applications } as never, review as never, concrnt);
		return { find, exec: (status = 'pending') => list.exec({ status }, { id: 'me' } as never, null, null) as Promise<Record<string, unknown>[]> };
	}

	test.each([true, false])('サーバー管理者（%s）にもモデレーターにも出て、連携なしは null。許可が切でも出す', async isRoot => {
		const f = listFixture(isRoot, [{ id: 'a1', status: 'pending', concrnt: identity }, { id: 'a2', status: 'pending' }]);
		expect((await f.exec()).map(row => row.concrnt)).toEqual([identity, null]);
	});

	test('連携は、一覧の件数によらず 1 回で読む', async () => {
		const f = listFixture(true, [1, 2, 3].map(n => ({ id: `a${n}`, status: 'pending', concrnt: { ...identity, ccid: `con${n}` } })));
		expect((await f.exec()).map(row => (row.concrnt as { ccid: string }).ccid)).toEqual(['con1', 'con2', 'con3']);
		expect(f.find).toHaveBeenCalledOnce();
	});

	test('表示名とサーバー名に入れた申請者のメールは、モデレーターには伏せる。ID はそのまま', async () => {
		const concrnt = { ccid: 'con1@other.test', name: `ふゆ ${email}`, domain: email };
		const [seen] = await listFixture(false, [{ id: 'a1', status: 'pending', concrnt }]).exec();
		expect(seen.concrnt).toEqual({ ccid: 'con1@other.test', name: 'ふゆ ［メールアドレス非公開］', domain: '［メールアドレス非公開］' });
		expect(JSON.stringify(seen)).not.toContain(email);
		const [raw] = await listFixture(true, [{ id: 'a1', status: 'pending', concrnt }]).exec();
		expect(raw.concrnt).toEqual(concrnt);
	});

	test.each([['approved', 'approved'], ['rejected', 'rejected'], ['pending', 'approved']])('%s の一覧の、%s の申請は null で、連携も読まない', async (requested, status) => {
		const f = listFixture(true, [{ id: 'a1', status, concrnt: identity }]);
		const [row] = await f.exec(requested);
		expect(row).toHaveProperty('concrnt', null);
		expect(f.find).not.toHaveBeenCalled();
	});
});

describe('DeleteAccountService', () => {
	function deleteFixture(host: string | null) {
		const order: string[] = [];
		const user = { id: 'alice', username: 'alice', host };
		const links = new FakeRows();
		links.rows.set('l1', { id: 'l1', userId: 'alice', applicationId: null, ...identity } as MiHataConcrntSignin);
		const redis = new FakeRedis();
		const concrnt = new HataConcrntSigninService({ url: 'https://hata.example' } as never, { enableConcrntSignin: false } as never, redis as never, {} as never, links as never, {} as never, {} as never);
		const unlink = vi.spyOn(concrnt, 'unlink');
		const error = vi.fn();
		const service = new DeleteAccountService(
			{ rootUserId: 'root' } as never,
			{ findOneByOrFail: async () => user, update: async () => { order.push('deleted'); } } as never,
			{ deliverToKnownSharedInboxes: async () => {} } as never,
			{ isLocalUser: () => host === null, genLocalUserUri: () => 'https://hata.example/users/alice' } as never,
			{ addContext: (v: unknown) => v, renderDelete: () => ({}) } as never,
			{ createDeleteAccountJob: () => {}, deliver: () => {} } as never,
			{ publishInternalEvent: () => { order.push('event'); } } as never,
			{} as never, {} as never,
			{ cleanup: async () => { order.push('hataigo'); } } as never,
			concrnt, { getLogger: () => ({ error }) } as never,
		);
		return { order, links, redis, unlink, error, run: () => service.deleteAccount(user) };
	}

	test('ローカルの人は、削除の印を付けたあとに連携を外す。許可が切でも外す', async () => {
		const f = deleteFixture(null);
		f.unlink.mockImplementationOnce(async userId => { f.order.push(`unlink ${userId}`); f.links.rows.clear(); });
		await f.run();
		expect(f.order).toEqual(['deleted', 'unlink alice', 'hataigo', 'event']);
		expect(f.error).not.toHaveBeenCalled();
	});

	test('リモートの人では呼ばない', async () => {
		const f = deleteFixture('remote.example');
		await f.run();
		expect(f.unlink).not.toHaveBeenCalled();
		expect(f.order).toEqual(['deleted', 'hataigo', 'event']);
	});

	test.each(['Redis', 'DB'])('%s の失敗で連携を外せなくても、削除は続け、値を含めずに記録する', async where => {
		const f = deleteFixture(null);
		const secret = 'private-value con1applicant';
		if (where === 'Redis') vi.spyOn(f.redis, 'set').mockRejectedValue(new Error(secret));
		else vi.spyOn(f.links, 'delete').mockRejectedValue(new QueryFailedError('DELETE', [secret], Object.assign(new Error(secret), { code: '57014' })));
		await f.run();
		expect(f.order).toEqual(['deleted', 'hataigo', 'event']);
		if (where === 'Redis') expect(f.links.rows.size).toBe(0);
		expect(f.error).toHaveBeenCalledOnce();
		const [record] = f.error.mock.calls[0];
		expect(record).toMatchObject({ eventName: 'concrnt-signin.unlink.failed', attributes: where === 'DB' ? { 'error.code': '57014' } : { 'error.type': 'Error' } });
		expect(record.error).toBeUndefined();
		expect(JSON.stringify(record)).not.toContain(secret);
	});
});
