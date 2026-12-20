/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { MiAbuseUserReport } from '@/models/AbuseUserReport.js';
import { MiHataSpongeWork } from '@/models/HataSponge.js';
import { MiNote } from '@/models/Note.js';
import { api, createAppToken, initTestDb, role, signup, successfulApiCall } from '../utils.js';
import type { entities } from 'cherrypick-js';
import type { DataSource } from 'typeorm';

// 工房の packMold と同じ RGB + 高さ。縁と中央を抜き、左右の厚みを 1 倍と 1.5 倍にする。
function sample() {
	const width = 160, height = 96;
	const pixels = Buffer.alloc(4 * width * height);
	for (let y = 8; y < height - 8; y++) {
		for (let x = 8; x < width - 8; x++) {
			if (x >= 64 && x < 96 && y >= 32 && y < 64) continue;
			pixels.set([65, 152, 219, x < 80 ? 77 : 127], 4 * (y * width + x));
		}
	}
	return { width, height, data: pixels.toString('base64') };
}

const mold = sample();
const publish = (user: entities.SignupResponse, title: string, options: { access?: 'play'; isSensitive?: boolean } = {}) =>
	successfulApiCall({ endpoint: 'hata/sponge/publish', parameters: { ...mold, title, ...options }, user });
const list = (user?: entities.SignupResponse) =>
	successfulApiCall({ endpoint: 'hata/sponge/list', parameters: {}, user });
const inspect = (id: string, user: entities.SignupResponse) =>
	successfulApiCall({ endpoint: 'hata/sponge/admin/show', parameters: { id }, user });

async function unavailable(id: string, user?: entities.SignupResponse) {
	expect((await list(user)).some(work => work.id === id)).toBe(false);
	for (const endpoint of ['hata/sponge/show', 'hata/sponge/play'] as const) {
		expect(await api(endpoint, { id }, user)).toMatchObject({ status: 404, body: { error: { code: 'SPONGE_NOT_FOUND' } } });
	}
}

describe('スポンジ工房', () => {
	let db: DataSource;
	let admin: entities.SignupResponse;
	let moderator: entities.SignupResponse;
	let author: entities.SignupResponse;
	let reader: entities.SignupResponse;
	let other: entities.SignupResponse;
	let roleId: string;

	beforeAll(async () => {
		db = await initTestDb(true);
		admin = await signup();
		moderator = await signup();
		author = await signup();
		reader = await signup();
		other = await signup();
		roleId = (await role(admin, { isModerator: true })).id;
		await successfulApiCall({ endpoint: 'admin/roles/assign', parameters: { userId: moderator.id, roleId }, user: admin }, { status: 204 });
		await vi.waitFor(async () => expect((await api('i', {}, moderator)).body).toMatchObject({ isModerator: true, isAdmin: false }));
	}, 120000);

	afterAll(async () => {
		await db?.destroy();
	});

	// E2E はファイル単位で直列、配送ワーカーなし。共有の Redis を空にせず、BullMQ の全状態を操作前後で比べる。
	async function counts() {
		const { deliver } = await successfulApiCall({ endpoint: 'admin/queue/stats', parameters: {}, user: admin });
		expect(deliver.waiting).toEqual(expect.any(Number));
		return { deliver, notes: await db.getRepository(MiNote).count(), reports: await db.getRepository(MiAbuseUserReport).count() };
	}

	beforeEach(async () => {
		const before = await counts();
		return async () => {
			expect(await counts()).toEqual(before);
		};
	});

	function stored(id: string) {
		// 消去後に選択列がすべて NULL だと TypeORM は結果を組み立てないため、主キーも取得する。
		return db.getRepository(MiHataSpongeWork).findOneOrFail({
			where: { id }, select: { id: true, thumbnail: true, frame: true, mold: true },
		});
	}

	test('鑑賞のみの作品は縮小画像と立体だけを公開し、型を保存しない', async () => {
		const work = await publish(author, '額縁');
		const { id, createdAt, thumbnail } = work;
		const summary = { id, createdAt, title: '額縁', author: { id: author.id, username: author.username, name: null }, access: 'view', isSensitive: false };
		expect(work).toEqual({ ...summary, thumbnail: { width: 80, height: 48, rgba: expect.any(String) } });
		expect(await list()).toContainEqual(work);
		const small = Buffer.from(thumbnail.rgba, 'base64');
		expect(small.length).toBe(4 * 80 * 48);
		expect(small.readUInt32BE(4 * (24 * 80 + 40))).toBe(0);
		expect(small.readUInt32BE(4 * (24 * 80 + 20))).toBe(0x4198dbff);

		const detail = await successfulApiCall({ endpoint: 'hata/sponge/show', parameters: { id }, user: undefined });
		const { vertices, indices } = detail.frame;
		const rgba = Buffer.from(mold.data, 'base64');
		for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) rgba[i] = 255;
		expect(detail).toEqual({ ...summary, frame: { width: mold.width, height: mold.height, rgba: rgba.toString('base64'), vertices, indices } });
		// stillFrame の頂点は 8 バイト、三角形はリトルエンディアンの頂点番号 3 個。
		const vertexCount = Buffer.from(vertices, 'base64').length / 8;
		const triangles = Buffer.from(indices, 'base64');
		expect(Number.isInteger(vertexCount) && vertexCount > 0 && vertexCount <= 65535).toBe(true);
		expect(triangles.length).toBeGreaterThan(0);
		expect(triangles.length).toBeLessThanOrEqual(12 * 65535);
		expect(triangles.length % 6).toBe(0);
		for (let i = 0; i < triangles.length; i += 2) {
			if (triangles.readUInt16LE(i) >= vertexCount) throw new Error('Invalid vertex index');
		}
		expect(await stored(id)).toEqual({ id, thumbnail, frame: detail.frame, mold: null });
		for (const user of [undefined, reader, author, moderator]) {
			expect(await api('hata/sponge/play', { id }, user)).toMatchObject({ status: 403, body: { error: { code: 'SPONGE_VIEW_ONLY' } } });
		}
	});

	test('公開・取り下げは本人の操作に限り、取り下げで型も消す', async () => {
		const input = { ...mold, title: '輪' };
		const denied = { status: 400, body: { error: { code: 'ACCESS_DENIED' } } };
		expect(await api('hata/sponge/publish', input)).toMatchObject(denied);
		const token = await createAppToken(author, ['write:gallery']);
		expect(await api('hata/sponge/publish', input, { token })).toMatchObject(denied);
		const masked = Buffer.from(mold.data, 'base64');
		masked[0] = 255;
		const invalid = await api('hata/sponge/publish', { ...input, data: masked.toString('base64') }, reader);
		expect(invalid).toMatchObject({ status: 400, body: { error: { code: 'SPONGE_INVALID_MOLD' } } });
		const { id } = await publish(author, input.title, { access: 'play' });
		const forbidden = { status: 403, body: { error: { code: 'SPONGE_FORBIDDEN' } } };
		expect(await api('hata/sponge/withdraw', { id }, reader)).toMatchObject(forbidden);
		expect(await api('hata/sponge/report', { id, reason: '自作' }, author)).toMatchObject(forbidden);
		expect(await api('hata/sponge/withdraw', { id }, { token })).toMatchObject(denied);
		expect((await stored(id)).mold).toEqual(mold);
		expect((await api('hata/sponge/withdraw', { id }, author)).status).toBe(204);
		await unavailable(id);
		await unavailable(id, author);
		expect(await stored(id)).toEqual({ id, thumbnail: null, frame: null, mold: null });
		expect(await inspect(id, moderator)).toMatchObject({
			status: 'withdrawn', revision: 1, frame: null,
			events: [{ action: 'withdraw', actor: { id: author.id }, reason: null }],
		});
	});

	test('ブロック・ミュートを一覧・鑑賞・試遊と通報に反映する', async () => {
		const { id } = await publish(author, '水色', { access: 'play' });
		expect((await api('blocking/create', { userId: reader.id }, author)).status).toBe(200);
		try {
			expect((await api('mute/create', { userId: author.id }, other)).status).toBe(204);
			try {
				for (const user of [reader, other]) {
					await unavailable(id, user);
					expect((await api('hata/sponge/report', { id, reason: '非表示' }, user)).status).toBe(404);
				}
				expect((await api('hata/sponge/play', { id })).body.mold).toEqual(mold);
			} finally {
				expect((await api('mute/delete', { userId: author.id }, other)).status).toBe(204);
			}
		} finally {
			expect((await api('blocking/delete', { userId: reader.id }, author)).status).toBe(200);
		}
		for (const user of [reader, other]) expect((await api('hata/sponge/play', { id }, user)).body.mold).toEqual(mold);
	});

	test('通報の内容を運営に限り、担当を外れた人の再取得・対処を拒否する', async () => {
		const work = await publish(author, 'あお', { access: 'play', isSensitive: true });
		const { id, createdAt } = work;
		const summary = { id, createdAt, title: 'あお', author: { id: author.id, username: author.username, name: null }, access: 'play', isSensitive: true };
		const report = { id, reason: '通報者の記録' };
		expect((await api('hata/sponge/report', report)).status).toBe(400);
		expect((await api('hata/sponge/report', report, reader)).status).toBe(204);
		expect((await api('hata/sponge/admin/list', {})).status).toBe(400);
		expect((await api('hata/sponge/admin/show', { id }, author)).status).toBe(403);
		const assignment = { userId: other.id, roleId };
		expect((await api('admin/roles/assign', assignment, admin)).status).toBe(204);
		let frame: Awaited<ReturnType<typeof inspect>>['frame'];
		try {
			await vi.waitFor(async () => expect((await api('i', {}, other)).body.isModerator).toBe(true));
			const review = await inspect(id, other);
			expect(review.events).toMatchObject([{ action: 'report', actor: { id: reader.id }, reason: report.reason, pending: true }]);
			frame = review.frame;
		} finally {
			expect((await api('admin/roles/unassign', assignment, admin)).status).toBe(204);
			await vi.waitFor(async () => expect((await api('i', {}, other)).body.isModerator).toBe(false));
		}
		expect(work).toEqual({ ...summary, thumbnail: { width: 80, height: 48, rgba: expect.any(String) } });

		async function checkPublic() {
			for (const user of [undefined, author, moderator]) {
				expect(await list(user)).toContainEqual(work);
				expect((await api('hata/sponge/show', { id }, user)).body).toEqual({ ...summary, frame });
				expect((await api('hata/sponge/play', { id }, user)).body).toEqual({ ...summary, mold });
			}
		}

		await checkPublic();
		const decision = { id, expectedRevision: 1, action: 'dismiss', reason: '対処不要' } as const;
		for (const user of [reader, other]) {
			expect((await api('hata/sponge/admin/list', {}, user)).status).toBe(403);
			expect((await api('hata/sponge/admin/show', { id }, user)).status).toBe(403);
			expect((await api('hata/sponge/admin/moderate', decision, user)).status).toBe(403);
		}
		expect((await api('hata/sponge/admin/moderate', decision, moderator)).status).toBe(204);
		expect(await inspect(id, admin)).toMatchObject({ status: 'public', revision: 2, pendingReports: 0 });
		await checkPublic();
	});

	test('同時通報を両方記録し、同じ版への対処は一件だけ確定する。非表示、復元、削除を履歴に残す', async () => {
		const work = await publish(author, '青い窓', { access: 'play' });
		const { id } = work;
		const reports = await Promise.all([reader, other].map(user => api('hata/sponge/report', { id, reason: user.username }, user)));
		expect(reports.map(r => r.status)).toEqual([204, 204]);
		const pending = await successfulApiCall({ endpoint: 'hata/sponge/admin/list', parameters: { pendingOnly: true }, user: moderator });
		expect(pending.find(item => item.id === id)).toMatchObject({ revision: 2, pendingReports: 2 });
		const review = await inspect(id, admin);
		expect(review.events.map(e => e.actor?.id).sort()).toEqual([reader.id, other.id].sort());
		expect(review.events.map(e => e.pending)).toEqual([true, true]);
		const hide = { id, expectedRevision: 2, action: 'hide', reason: '再確認' } as const;
		const conflict = { status: 409, body: { error: { code: 'SPONGE_CONFLICT' } } };
		expect(await api('hata/sponge/admin/moderate', { ...hide, expectedRevision: 1 }, moderator)).toMatchObject(conflict);
		const staff = [admin, moderator];
		const attempts = await Promise.all(staff.map(user => api('hata/sponge/admin/moderate', { ...hide, reason: user.username }, user)));
		expect(attempts.map(r => r.status).sort()).toEqual([204, 409]);
		const winner = staff[attempts.findIndex(r => r.status === 204)];
		expect(attempts.find(r => r.status === 409)).toMatchObject(conflict);
		for (const user of [undefined, author, moderator]) await unavailable(id, user);
		expect(await inspect(id, moderator)).toMatchObject({
			status: 'hidden', pendingReports: 0, revision: 3, frame: review.frame,
			events: [
				{ revision: 3, action: 'hide', actor: { id: winner.id }, reason: winner.username },
				{ revision: 2, action: 'report', pending: false },
				{ revision: 1, action: 'report', pending: false },
			],
		});
		expect((await api('hata/sponge/admin/moderate', { id, expectedRevision: 3, action: 'restore', reason: '確認済み' }, moderator)).status).toBe(204);
		expect(await list()).toContainEqual(work);
		expect((await api('hata/sponge/play', { id })).body.mold).toEqual(mold);
		expect((await api('hata/sponge/admin/moderate', { id, expectedRevision: 4, action: 'delete', reason: '削除' }, admin)).status).toBe(204);
		await unavailable(id);
		expect(await stored(id)).toEqual({ id, thumbnail: null, frame: null, mold: null });
		const archived = await inspect(id, moderator);
		expect(archived).toMatchObject({ status: 'deleted', revision: 5, frame: null, nextUntilRevision: null });
		expect(archived.events.map(e => e.action)).toEqual(['delete', 'restore', 'hide', 'report', 'report']);
	});
});
