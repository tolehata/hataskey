/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { HataConcrntCopyError } from '@/core/HataConcrntCopyService.js';
import type { MiHataConcrntCopy } from '@/models/HataConcrntCopy.js';
import CreateEndpoint, { meta as createMeta } from '@/server/api/endpoints/hata/concrnt/copies/create.js';
import ShowEndpoint, { meta as showMeta } from '@/server/api/endpoints/hata/concrnt/copies/show.js';
import RequestDeleteEndpoint, { meta as requestDeleteMeta } from '@/server/api/endpoints/hata/concrnt/copies/request-delete.js';
import KeepEndpoint, { meta as keepMeta } from '@/server/api/endpoints/hata/concrnt/copies/keep.js';
import PendingEndpoint, { meta as pendingMeta } from '@/server/api/endpoints/hata/concrnt/copies/pending.js';
import DeleteEndpoint, { meta as deleteMeta } from '@/server/api/endpoints/hata/concrnt/copies/delete.js';
import { hataConcrntCopyErrors } from '@/server/api/endpoints/hata/concrnt/copies/_schema.js';
import { ApiCallService } from '@/server/api/ApiCallService.js';
import Logger from '@/logger.js';

const CCID = 'con1' + 'a'.repeat(38);
const KEY = `cckv://${CCID}/concrnt.world/profiles/cc-profile/posts/0123456789abcdefghjkmnpqrs`;
const me = { id: 'alice' } as never;
const at = new Date('2026-12-13T01:02:03.000Z');

const row = (patch: Partial<MiHataConcrntCopy> = {}): MiHataConcrntCopy => ({
	id: 'copy1', userId: 'alice', user: null, noteId: 'n1', ccid: CCID, domain: 'example.test', profile: 'cc-profile',
	messageUri: KEY, mediaUris: ['cckv://con1/cc/media/1'], state: 'sent', noteDeletedAt: null, createdAt: at, updatedAt: at, ...patch,
});

const body = (patch: Record<string, unknown> = {}) => ({ noteId: 'n1', ccid: CCID, domain: 'example.test', profile: 'cc-profile', messageUri: KEY, mediaUris: [], ...patch });

const rejects = async (promise: Promise<unknown>) => { try { await promise; } catch (e) { return e as { code?: string; id?: string }; } return null; };

describe('hata/concrnt/copies endpoints', () => {
	test('meta: every endpoint is hata-tagged, needs credentials, is secure, with the planned kind and limits', () => {
		for (const m of [createMeta, showMeta, requestDeleteMeta, keepMeta, pendingMeta, deleteMeta]) {
			expect(m).toMatchObject({ tags: ['hata'], requireCredential: true, secure: true });
		}
		expect(createMeta).toMatchObject({ kind: 'write:account', limit: { duration: 60000, max: 60 } });
		expect(showMeta).toMatchObject({ kind: 'read:account', limit: { duration: 60000, max: 120 } });
		expect(pendingMeta.kind).toBe('read:account');
		for (const m of [requestDeleteMeta, keepMeta, deleteMeta]) expect(m.kind).toBe('write:account');
	});

	test('error ids are unique UUIDs', () => {
		const ids = Object.values(hataConcrntCopyErrors).map(e => e.id);
		expect(new Set(ids).size).toBe(5);
		for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
	});

	test('create returns the packed shape and passes the input through', async () => {
		const service = { create: vi.fn(async () => row()) };
		const res = await new CreateEndpoint(service as never).exec(body({ mediaUris: ['cckv://con1/cc/media/1'] }), me, null, null);
		expect(service.create).toHaveBeenCalledWith('alice', body({ mediaUris: ['cckv://con1/cc/media/1'] }));
		expect(res).toEqual({
			id: 'copy1', noteId: 'n1', ccid: CCID, domain: 'example.test', profile: 'cc-profile', messageUri: KEY,
			mediaUris: ['cckv://con1/cc/media/1'], state: 'sent', noteDeleted: false, createdAt: at.toISOString(), updatedAt: at.toISOString(),
		});
	});

	test('noteDeleted is true when noteDeletedAt is set', async () => {
		const service = { show: vi.fn(async () => row({ noteDeletedAt: at })) };
		const res = await new ShowEndpoint(service as never).exec({ noteId: 'n1' }, me, null, null);
		expect(res.noteDeleted).toBe(true);
	});

	test.each([
		['noSuchNote'], ['notCrosspostable'], ['conflict'], ['noSuchCopy'], ['invalidMessageUri'],
	] as const)('service error %s becomes the ApiError of the same name', async (reason) => {
		const fail = vi.fn(async () => { throw new HataConcrntCopyError(reason); });
		const service = { create: fail, setState: fail };
		const created = await rejects(new CreateEndpoint(service as never).exec(body(), me, null, null));
		expect(created?.id).toBe(hataConcrntCopyErrors[reason].id);
		const requested = await rejects(new RequestDeleteEndpoint(service as never).exec({ noteId: 'n1' }, me, null, null));
		expect(requested?.id).toBe(hataConcrntCopyErrors[reason].id);
		const kept = await rejects(new KeepEndpoint(service as never).exec({ noteId: 'n1' }, me, null, null));
		expect(kept?.id).toBe(hataConcrntCopyErrors[reason].id);
	});

	test('non-service errors are not swallowed', async () => {
		const service = { create: vi.fn(async () => { throw new Error('boom'); }) };
		await expect(new CreateEndpoint(service as never).exec(body(), me, null, null)).rejects.toThrow('boom');
	});

	test('create params: ccid shape, messageUri post-key shape and mediaUris count are enforced', async () => {
		const service = { create: vi.fn(async () => row()) };
		const endpoint = new CreateEndpoint(service as never);
		const bad = [
			{ ccid: 'con1' + 'A'.repeat(38) }, { ccid: 'con1abc' }, { ccid: 'xon1' + 'a'.repeat(38) },
			{ messageUri: 'https://example.test/1' }, { messageUri: 'cc://' + 'a'.repeat(1030) },
			// 投稿の鍵より広いもの・ほかの形は通さない（端末がそれを消してしまわないように）
			{ messageUri: `cckv://${CCID}/concrnt.world/profiles/main` },
			{ messageUri: `cckv://${CCID}/concrnt.world/profiles/main/lists/abc` },
			{ messageUri: `cckv://${CCID}/concrnt.world/profiles/main/posts/` },
			{ messageUri: `cckv://${CCID}/concrnt.world/profiles/main/posts/abc/def` },
			{ messageUri: `cckv://${CCID}/concrnt.world/profiles/main/posts/*` },
			{ messageUri: `cckv://${CCID}/concrnt.world/emojipacks/abc` },
			{ messageUri: `cc://${CCID}/concrnt.world/profiles/main/posts/abc` },
			{ messageUri: 'cckv://con1/cc/message/1' },
			{ messageUri: `cckv://${CCID}/concrnt.world/profiles/${'p'.repeat(500)}/posts/abc` },
			{ domain: '' }, { profile: '' }, { profile: 'p'.repeat(129) },
			{ mediaUris: Array.from({ length: 17 }, (_, i) => `cckv://con1/cc/media/${i}`) },
		];
		for (const patch of bad) expect((await rejects(endpoint.exec(body(patch), me, null, null)))?.code, JSON.stringify(patch).slice(0, 60)).toBe('INVALID_PARAM');
		expect(service.create).not.toHaveBeenCalled();
		for (const patch of [{ messageUri: KEY }, { mediaUris: Array.from({ length: 16 }, (_, i) => `cckv://con1/cc/media/${i}`) }]) {
			await expect(endpoint.exec(body(patch), me, null, null)).resolves.toBeDefined();
		}
	});

	test('show returns null without a row, the packed row with one', async () => {
		const service = { show: vi.fn(async () => null) };
		await expect(new ShowEndpoint(service as never).exec({ noteId: 'n1' }, me, null, null)).resolves.toBeNull();
		service.show.mockResolvedValueOnce(row() as never);
		const res = await new ShowEndpoint(service as never).exec({ noteId: 'n1' }, me, null, null);
		expect(res).toMatchObject({ id: 'copy1', state: 'sent' });
	});

	test('request-delete and keep set the matching state', async () => {
		const service = { setState: vi.fn(async (_me: string, _n: string, state: string) => row({ state: state as never })) };
		const a = await new RequestDeleteEndpoint(service as never).exec({ noteId: 'n1' }, me, null, null);
		const b = await new KeepEndpoint(service as never).exec({ noteId: 'n1' }, me, null, null);
		expect(service.setState).toHaveBeenNthCalledWith(1, 'alice', 'n1', 'delete-requested');
		expect(service.setState).toHaveBeenNthCalledWith(2, 'alice', 'n1', 'kept');
		expect([a.state, b.state]).toEqual(['delete-requested', 'kept']);
	});

	test('pending: include is required and non-empty, limit defaults to 30 and is bounded', async () => {
		const service = { pending: vi.fn(async () => [row()]) };
		const endpoint = new PendingEndpoint(service as never);
		for (const ps of [{}, { include: [] }, { include: ['sent'] }, { include: ['kept'], limit: 0 }, { include: ['kept'], limit: 101 }, { include: ['kept'], sinceId: '' }]) {
			expect((await rejects(endpoint.exec(ps, me, null, null)))?.code, JSON.stringify(ps)).toBe('INVALID_PARAM');
		}
		const res = await endpoint.exec({ include: ['delete-requested', 'note-deleted', 'kept'] }, me, null, null);
		expect(service.pending).toHaveBeenCalledWith('alice', ['delete-requested', 'note-deleted', 'kept'], 30, undefined);
		expect(res).toHaveLength(1);
		await endpoint.exec({ include: ['kept'], limit: 100 }, me, null, null);
		expect(service.pending).toHaveBeenLastCalledWith('alice', ['kept'], 100, undefined);
		await endpoint.exec({ include: ['delete-requested'], limit: 100, sinceId: 'aaaaaaaaaa' }, me, null, null);
		expect(service.pending).toHaveBeenLastCalledWith('alice', ['delete-requested'], 100, 'aaaaaaaaaa');
	});

	test('delete removes by copyId and returns nothing', async () => {
		const service = { remove: vi.fn(async () => undefined) };
		const endpoint = new DeleteEndpoint(service as never);
		expect((await rejects(endpoint.exec({}, me, null, null)))?.code).toBe('INVALID_PARAM');
		await expect(endpoint.exec({ copyId: 'copy1' }, me, null, null)).resolves.toBeUndefined();
		expect(service.remove).toHaveBeenCalledWith('alice', 'copy1');
	});
});

// 外のアプリのトークン（write:account を持っていても）や Play のトークンでは呼べない。本体の画面（トークンなしのセッション）だけ。
describe('hata/concrnt/copies endpoints are secure', () => {
	const endpoints = [
		['hata/concrnt/copies/create', createMeta], ['hata/concrnt/copies/show', showMeta], ['hata/concrnt/copies/request-delete', requestDeleteMeta],
		['hata/concrnt/copies/keep', keepMeta], ['hata/concrnt/copies/pending', pendingMeta], ['hata/concrnt/copies/delete', deleteMeta],
	] as const;

	function createService() {
		const authenticateService = { authenticate: vi.fn().mockResolvedValue([null, null]) };
		const service = new ApiCallService(
			{ rootUserId: 'root', enableIpLogging: false } as never,
			{} as never,
			{} as never,
			authenticateService as never,
			{ limit: vi.fn().mockResolvedValue(null) } as never,
			{ getUserRoles: vi.fn().mockResolvedValue([]), getUserPolicies: vi.fn().mockResolvedValue({ rateLimitFactor: 1 }) } as never,
			{ logger: new Logger('api') } as never,
			{ startSpan: vi.fn((_name: string, callback: () => unknown) => callback()), captureMessage: vi.fn() } as never,
		);
		return { service, authenticateService };
	}

	test.each(endpoints.flatMap(([name, meta]) => (['native', 'app', 'flash'] as const).map(actor => ({ name, meta, actor }))))('$name: $actor', async ({ name, meta, actor }) => {
		const { service, authenticateService } = createService();
		try {
			authenticateService.authenticate.mockResolvedValue([{ id: 'alice', isSuspended: false },
				actor === 'app' ? { permission: ['read:account', 'write:account'] } : null,
				actor === 'flash' ? { permissions: ['read:account', 'write:account'] } : null,
			]);
			const endpoint = { name, meta, params: {}, exec: vi.fn().mockResolvedValue(null) };
			const reply = { code: vi.fn(), header: vi.fn(), send: vi.fn() };
			await service.handleRequest(endpoint as never, { method: 'POST', body: { i: 'credential' }, query: {}, headers: {}, ip: '127.0.0.1' } as never, reply as never);
			if (actor === 'native') {
				expect(endpoint.exec).toHaveBeenCalledOnce();
			} else {
				expect(endpoint.exec).not.toHaveBeenCalled();
				expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code: 'ACCESS_DENIED' }) }));
			}
		} finally { service.dispose(); }
	});
});
