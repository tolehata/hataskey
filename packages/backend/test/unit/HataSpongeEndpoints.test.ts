/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HataSpongeService } from '@/core/HataSpongeService.js';
import { ApiCallService } from '@/server/api/ApiCallService.js';
import type { IEndpoint } from '@/server/api/endpoints.js';
import type { MiLocalUser } from '@/models/User.js';
import * as list from '@/server/api/endpoints/hata/sponge/list.js';
import * as show from '@/server/api/endpoints/hata/sponge/show.js';
import * as play from '@/server/api/endpoints/hata/sponge/play.js';
import * as publish from '@/server/api/endpoints/hata/sponge/publish.js';
import * as withdraw from '@/server/api/endpoints/hata/sponge/withdraw.js';
import * as report from '@/server/api/endpoints/hata/sponge/report.js';
import * as review from '@/server/api/endpoints/hata/sponge/admin/list.js';
import * as inspect from '@/server/api/endpoints/hata/sponge/admin/show.js';
import * as moderate from '@/server/api/endpoints/hata/sponge/admin/moderate.js';

const external = vi.hoisted(() => vi.fn());
vi.mock('@/core/RoleService.js', () => ({ RoleService: class {} }));
vi.mock('@/core/telemetry/TelemetryService.js', () => ({ TelemetryService: class {} }));
vi.mock('@/server/api/AuthenticateService.js', () => ({ AuthenticateService: class {}, AuthenticationError: class extends Error {} }));
vi.mock('@/server/api/RateLimiterService.js', () => ({ RateLimiterService: class {} }));
vi.mock('@/server/api/ApiLoggerService.js', () => ({ ApiLoggerService: class {} }));
vi.mock('@/core/activitypub/ApDeliverManagerService.js', () => ({ ApDeliverManagerService: external }));
vi.mock('@/core/activitypub/ApResolverService.js', () => ({ ApResolverService: external }));
vi.mock('@/core/QueueService.js', () => ({ QueueService: external }));
vi.mock('@/core/NoteCreateService.js', () => ({ NoteCreateService: external }));
vi.mock('@/core/AbuseReportService.js', () => ({ AbuseReportService: external }));

const entries = { list, show, play, publish, withdraw, report, 'admin/list': review, 'admin/show': inspect, 'admin/moderate': moderate };
type Name = keyof typeof entries;
const user = (id: string) => ({ id, host: null, isDeleted: false, isSuspended: false }) as MiLocalUser;
const member = user('member'), staff = user('staff');
const mold = { width: 8, height: 6, data: Buffer.alloc(8 * 6 * 4, 77).toString('base64') };
const image = { width: 8, height: 6, rgba: 'aW1hZ2U=' };
const frame = { ...image, vertices: 'YQ==', indices: 'Yg==' };
const author = { id: 'owner', name: null, username: 'owner' };
const summary = { id: 'one', title: '作品', createdAt: '2026-12-16T00:00:00.000Z', author, access: 'play', isSensitive: true };
const row = {
	...summary, authorId: author.id, name: author.name, username: author.username, thumbnail: image, frame, mold,
	status: 'public', revision: 2, pendingReports: 1, reason: '非公開の理由', original: '秘密',
};
const target = { id: 'one' };
const input = { title: '作品', ...mold };
const decision = { ...target, expectedRevision: 2, action: 'hide', reason: '処理' };
const restricted = [
	['publish', input], ['withdraw', target], ['report', { ...target, reason: '理由' }],
	['admin/list', {}], ['admin/show', target], ['admin/moderate', decision],
] as const;

let api: ApiCallService;
let service: HataSpongeService;
const authenticate = vi.fn();
const limit = vi.fn();
const write = vi.fn();
const captureMessage = vi.fn();
const query = vi.fn();

beforeEach(() => {
	vi.resetAllMocks();
	const roles = {
		getUserPolicies: async () => ({ rateLimitFactor: 1 }),
		getUserRoles: async (id: string) => [{ isModerator: id === staff.id }],
		isModerator: async ({ id }: MiLocalUser) => id === staff.id,
	};
	api = new ApiCallService(
		{} as never, {} as never, {} as never, { authenticate } as never, { limit } as never, roles as never,
		{ logger: { write } } as never, { startSpan: (_: string, run: () => unknown) => run(), captureMessage } as never,
	);
	query.mockImplementation(async (sql: string, [id]: string[]) => {
		if (sql.includes('SELECT id, username, name FROM')) return [{ id, username: id, name: null }];
		if (sql.includes('FROM hata_sponge_event')) return [];
		return [row];
	});
	const transaction = async (run: (manager: { query: typeof query }) => unknown) => run({ query });
	service = new HataSpongeService({ query, transaction } as never, roles as never, { gen: () => 'new' } as never);
});
afterEach(() => {
	api.dispose();
	expect(external).not.toHaveBeenCalled();
});

function endpoint(name: Name) {
	const entry = entries[name];
	return { name: 'hata/sponge/' + name, meta: entry.meta, params: entry.paramDef, exec: new entry.default(service).exec };
}

async function post(ep: IEndpoint & { exec: unknown }, body: object, me: MiLocalUser | null, app: unknown = null, flash: unknown = null) {
	authenticate.mockResolvedValueOnce([me, app, flash]);
	const reply = { code: vi.fn().mockReturnThis(), send: vi.fn(), header: vi.fn() };
	const request = { method: 'POST', body: me ? { ...body, i: 'session' } : { ...body }, ip: '127.0.0.1', headers: {} };
	await api.handleRequest(ep, request as never, reply as never);
	expect(reply.header).not.toHaveBeenCalledWith('Cache-Control', expect.anything());
	return reply.send.mock.calls[0][0];
}

describe('スポンジ工房の API', () => {
	test.each([
		['list', {}, [{ ...summary, thumbnail: image }]],
		['show', target, { ...summary, frame }],
		['play', target, { ...summary, mold }],
	] as const)('%s は未ログインと本人を区別し、公開対象の情報だけを返す', async (name, params, expected) => {
		const ep = endpoint(name);
		for (const viewer of [null, member, staff]) {
			expect(await post(ep, params, viewer)).toEqual(expected);
			expect(query.mock.lastCall?.[1][0]).toBe(viewer?.id ?? null);
		}
	});

	test.each(restricted)('%s は本人セッション必須で、委譲トークンをサービスでも拒否する', async (name, params) => {
		const ep = endpoint(name);
		const { kind } = entries[name].meta;
		const app = { permission: [kind] }, flash = { permissions: [kind] };
		expect(ep.meta).toMatchObject({ secure: true, requireCredential: true });
		for (const [me, token, flashToken] of [[null, null, null], [staff, app, null], [staff, null, flash]] as const) {
			expect(await post(ep, params, me, token, flashToken)).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
			await expect(ep.exec({ ...params }, me as never, token as never, flashToken as never)).rejects.toMatchObject({ code: 'SPONGE_FORBIDDEN' });
		}
		expect(query).not.toHaveBeenCalled();
		if (name.startsWith('admin/')) {
			expect(ep.meta).toMatchObject({ requireModerator: true, kind: 'write:admin:resolve-abuse-user-report' });
			expect(await post(ep, params, member)).toMatchObject({ error: { code: 'ROLE_PERMISSION_DENIED' } });
			expect(query).not.toHaveBeenCalled();
		}
	});

	test('引っ越し後の新作は API で拒み、過去の作品の閲覧・取り下げは保つ', async () => {
		const moved = { ...user('owner'), movedToUri: 'https://example.test/other' };
		expect(await post(endpoint('publish'), input, moved)).toMatchObject({ error: { code: 'YOUR_ACCOUNT_MOVED' } });
		expect(query).not.toHaveBeenCalled();
		expect(await post(endpoint('show'), target, moved)).toEqual({ ...summary, frame });
		expect(await post(endpoint('withdraw'), target, moved)).toBeUndefined();
	});

	test('本人・運営の成功経路と所有者違い、版の衝突を区別する', async () => {
		expect(await post(endpoint('publish'), input, member)).toEqual({
			id: 'new', title: input.title, author: { id: member.id, username: member.id, name: null },
			createdAt: expect.any(String), access: 'view', isSensitive: false, thumbnail: { ...image, rgba: expect.any(String) },
		});
		expect(await post(endpoint('withdraw'), target, member)).toMatchObject({ error: { code: 'SPONGE_FORBIDDEN' } });
		expect(await post(endpoint('withdraw'), target, user('owner'))).toBeUndefined();
		expect(await post(endpoint('report'), { ...target, reason: '通報' }, member)).toBeUndefined();
		const reviewItem = { ...summary, status: row.status, revision: row.revision, pendingReports: row.pendingReports };
		expect(await post(endpoint('admin/list'), {}, staff)).toEqual([reviewItem]);
		expect(await post(endpoint('admin/show'), target, staff)).toEqual({ ...reviewItem, frame, events: [], nextUntilRevision: null });
		expect(await post(endpoint('admin/moderate'), { ...decision, expectedRevision: 1 }, staff)).toMatchObject({ error: { code: 'SPONGE_CONFLICT' } });
		expect(await post(endpoint('admin/moderate'), decision, staff)).toBeUndefined();
	});

	test('全経路で GET と共有キャッシュを無効にし、レート制限を実行する', async () => {
		for (const name of Object.keys(entries) as Name[]) {
			const ep = endpoint(name);
			expect(ep.meta).not.toHaveProperty('allowGet', true);
			expect(ep.meta).not.toHaveProperty('cacheSec');
			expect(ep.meta.limit.max).toBeGreaterThan(0);
			expect(ep.meta.limit.duration).toBeGreaterThan(0);
			limit.mockResolvedValueOnce({ info: { resetMs: Date.now() + 1000 } });
			expect(await post(ep, {}, staff)).toMatchObject({ error: { code: 'RATE_LIMIT_EXCEEDED' } });
		}
		expect(query).not.toHaveBeenCalled();
	});

	test.each([
		['list', { limit: 31 }], ['show', { id: '!' }], ['play', { ...target, viewer: 'owner' }],
		['publish', { ...input, width: 385 }], ['publish', { ...input, data: 'a'.repeat(786433) }],
		['publish', { ...input, visibility: 'public' }], ['publish', { ...input, original: '秘密' }],
		['publish', { ...input, isSensitive: 1 }], ['publish', { ...input, access: 'edit' }],
		['withdraw', { ...target, authorId: 'owner' }], ['report', { ...target, reason: '長'.repeat(401) }],
		['admin/list', { pendingOnly: 'true' }], ['admin/show', { ...target, untilRevision: 0 }],
		['admin/moderate', { ...decision, action: 'withdraw' }], ['admin/moderate', { ...decision, expectedRevision: -1 }],
	] as const)('%s は不正な入力をサービスの手前で止める', async (name, params) => {
		expect(await post(endpoint(name), params, staff)).toMatchObject({ error: { code: 'INVALID_PARAM' } });
		expect(query).not.toHaveBeenCalled();
	});

	test('例外発生時に通報理由や DB 例外を応答・ログ・telemetry に残さない', async () => {
		query.mockRejectedValueOnce(new Error('非公開のSQL'));
		const result = await post(endpoint('report'), { ...target, reason: '非公開の理由' }, member);
		expect(result).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
		expect(write).toHaveBeenCalledOnce();
		expect(captureMessage).toHaveBeenCalledOnce();
		expect(JSON.stringify([result, write.mock.calls, captureMessage.mock.calls])).not.toContain('非公開');
		expect(write.mock.calls[0][0].error.stack).not.toContain('非公開');
	});

	test('通常の API の既存の診断は維持する', async () => {
		const ep = { name: 'other/test', meta: {}, params: {}, exec: vi.fn().mockRejectedValue(new Error('diagnostic')) };
		await post(ep, { foo: 'value' }, member);
		expect(write.mock.calls[0][0].attributes['api.params']).toEqual({ foo: 'value' });
		expect(captureMessage.mock.calls[0][0]).toContain('diagnostic');
	});
});
