/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { EventEmitter } from 'node:events';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner.js';
import type { DataSource } from 'typeorm';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { HatadyActivityService } from '@/core/HatadyActivityService.js';
import { HatadyMediaService } from '@/core/HatadyMediaService.js';
import { HatadyService } from '@/core/HatadyService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiBlocking, MiDriveFile, MiMuting, MiUser } from '@/models/_.js';
import { MiHatadyBook } from '@/models/HatadyBook.js';
import { MiHatadyFollowing } from '@/models/HatadyFollowing.js';
import { MiHatadyLog } from '@/models/HatadyLog.js';
import { MiHatadyMediaReaction } from '@/models/HatadyMediaReaction.js';
import { MiHatadyMediaSession } from '@/models/HatadyMediaSession.js';
import { MiHatadyMediaWork } from '@/models/HatadyMediaWork.js';
import { MiHatadyReaction } from '@/models/HatadyReaction.js';
import { HatadyTimelineChannel } from '@/server/api/stream/channels/hatady-timeline.js';

type Sent = { type: string; body: Record<string, any> };
type Visibility = 'public' | 'followers' | 'private';
const VISIBILITIES: Visibility[] = ['public', 'followers', 'private'];

// 実際の DB・判定・pack で、まとめた sync と 1 件ずつの sync を同じデータで比べる。
describe('Hatady のタイムラインの sync（まとめた読みと 1 件ずつの比べ）', () => {
	let app: TestingModule;
	let db: DataSource;
	const users: Record<string, string> = {};
	/** 鍵 → 見えるかを決める元 */
	const records = new Map<string, { owner: string; visibility: Visibility; kind: string }>();
	const missing = ['log:nothing', 'session:nothing'];
	const id = () => genAidx(Date.now());
	const insert = (entity: { new (): object }, row: object) => db.getRepository(entity).insert(row as never);

	async function addLog(owner: string, visibility: Visibility, patch: Partial<MiHatadyLog> = {}) {
		const row = { id: id(), createdAt: new Date(), studiedAt: new Date(), userId: users[owner], title: 'title', subject: 'subject', visibility, isPublic: visibility === 'public', ...patch };
		await insert(MiHatadyLog, row);
		records.set(`log:${row.id}`, { owner, visibility, kind: row.kind ?? 'study' });
		return row.id;
	}

	async function addSession(owner: string, visibility: Visibility, workVisibility: Visibility | null, patch: Partial<MiHatadyMediaSession> = {}) {
		const now = new Date();
		let workId: string | null = null;
		if (workVisibility !== null) {
			workId = id();
			await insert(MiHatadyMediaWork, { id: workId, createdAt: now, updatedAt: now, userId: users[owner], kind: 'movie', title: `work ${workVisibility}`, visibility: workVisibility, synopsis: 'synopsis', synopsisSpoiler: true });
		}
		const row = { id: id(), createdAt: now, updatedAt: now, userId: users[owner], workId, kind: 'movie_viewing' as const, occurredAt: now, visibility, note: 'note', noteSpoiler: true, ...patch };
		await insert(MiHatadyMediaSession, row);
		records.set(`session:${row.id}`, { owner, visibility, kind: row.kind === 'movie_viewing' ? 'movie' : 'game' });
		return row.id;
	}

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
		await app.init();
		db = app.get(DI.db);
		for (const name of ['viewer', 'friend', 'stranger', 'muted', 'blocking', 'blockedBy']) {
			users[name] = id();
			await insert(MiUser, { id: users[name], username: name, usernameLower: name });
		}
		// 凍結した利用者の公開の記録も出ない
		users.suspended = id();
		await insert(MiUser, { id: users.suspended, username: 'suspended', usernameLower: 'suspended', isSuspended: true });
		// ミュート・ブロックの相手も Hatady ではフォロー中にして、フォローだけでは見えないことも確かめる
		for (const name of ['friend', 'muted', 'blocking', 'blockedBy', 'suspended']) await insert(MiHatadyFollowing, { id: id(), createdAt: new Date(), followerId: users.viewer, followeeId: users[name] });
		await insert(MiMuting, { id: id(), muterId: users.viewer, muteeId: users.muted });
		await insert(MiBlocking, { id: id(), blockerId: users.viewer, blockeeId: users.blocking });
		await insert(MiBlocking, { id: id(), blockerId: users.blockedBy, blockeeId: users.viewer });

		for (const owner of Object.keys(users)) {
			const fileId = id();
			await insert(MiDriveFile, { id: fileId, userId: users[owner], md5: 'md5', name: 'image.png', type: 'image/png', size: 1, url: 'https://example.com/image.png', properties: {}, storedInternal: false, isLink: false });
			for (const visibility of VISIBILITIES) {
				const bookId = id();
				await insert(MiHatadyBook, { id: bookId, createdAt: new Date(), updatedAt: new Date(), userId: users[owner], title: `book ${visibility}`, visibility, coverColorIndex: 1 });
				const logId = await addLog(owner, visibility, { bookId, fileIds: [fileId] });
				await insert(MiHatadyReaction, { id: id(), createdAt: new Date(), userId: users.viewer, logId, commentId: null, reaction: ':a:' });
				await insert(MiHatadyReaction, { id: id(), createdAt: new Date(), userId: users.friend, logId, commentId: null, reaction: ':b:' });
				await addLog(owner, visibility, { kind: 'exercise' });
				// 記録と作品の公開範囲が違う組も混ぜる
				for (const workVisibility of VISIBILITIES) {
					const sessionId = await addSession(owner, visibility, workVisibility, { fileIds: [fileId] });
					await insert(MiHatadyMediaReaction, { id: id(), createdAt: new Date(), userId: users.viewer, workId: null, commentId: null, sessionId, reaction: ':a:' });
				}
				await addSession(owner, visibility, null, { kind: 'game_play' });
			}
		}
		// visibility と isPublic がずれた古い行
		await addLog('friend', 'public', { isPublic: false });
		for (const key of [await addLog('friend', 'public').then(x => `log:${x}`), await addSession('friend', 'public', 'public').then(x => `session:${x}`)]) {
			const [source, recordId] = key.split(':');
			await db.getRepository(source === 'log' ? MiHatadyLog : MiHatadyMediaSession).delete(recordId);
			records.delete(key);
			missing.push(key);
		}
	}, 120000);

	afterAll(async () => {
		await app?.close();
	});

	/** 1 回の sync で送られた物と、流れた SQL の数を返す。each は束を使わない 1 件ずつの経路 */
	async function sync(keys: string[], params: { scope: string; kind?: string }, each = false) {
		const sent: Sent[] = [];
		const connection = {
			user: { id: users.viewer }, subscriber: new EventEmitter(),
			sendMessageToWs: (_type: string, data: Sent) => sent.push(JSON.parse(JSON.stringify({ type: data.type, body: data.body }))),
		};
		const channel = new HatadyTimelineChannel(
			app.get(HatadyActivityService), app.get(HatadyService), app.get(HatadyMediaService),
			app.get(DI.hatadyLogsRepository), app.get(DI.hatadyMediaSessionsRepository), app.get(DI.hatadyMediaWorksRepository), 'channel', connection as never,
		);
		if (each) (channel as any).reconcileBatch = async () => false;
		channel.init(params);
		const query = vi.spyOn(PostgresQueryRunner.prototype, 'query');
		try {
			await channel.onMessage('sync', { ids: keys, seenThrough: 0, requestId: 1 });
			return { sent, queries: query.mock.calls.length };
		} finally {
			query.mockRestore();
			channel.dispose();
		}
	}

	/** 鍵を混ぜて、見える物と見えない物を交互にする */
	const mixedKeys = () => {
		const keys = [...records.keys(), ...missing];
		return keys.map((_, i) => keys[(i * 37) % keys.length]);
	};

	test.each([
		{ scope: 'recent' }, { scope: 'following' }, { scope: 'mine' },
		{ scope: 'recent', kind: 'movie' }, { scope: 'following', kind: 'study' }, { scope: 'following', kind: 'game' },
	])('非公開・フォロワー限定・ミュート・ブロック・削除済みを混ぜても、同じ activity / removed が同じ順に出る: %j', async params => {
		const keys = mixedKeys();
		expect(new Set(keys).size).toBe(records.size + missing.length);
		expect(keys.length).toBeGreaterThan(100);
		const batch = await sync(keys, params);
		const each = await sync(keys, params, true);
		expect(batch.sent).toEqual(each.sent);
		expect(batch.sent.map(event => event.body.seq)).toEqual(keys.concat('synced').map((_, i) => i + 1));

		const visible = (key: string) => {
			const record = records.get(key);
			if (!record || (params.kind && record.kind !== params.kind)) return false;
			if (params.scope === 'mine') return record.owner === 'viewer';
			if (params.scope === 'recent') return record.visibility === 'public' && ['viewer', 'friend', 'stranger'].includes(record.owner);
			return record.owner === 'friend' && record.visibility !== 'private';
		};
		const stale = await db.getRepository(MiHatadyLog).findOneByOrFail({ visibility: 'public', isPublic: false });
		expect(batch.sent.slice(0, -1).map(event => [event.type, event.body.key])).toEqual(keys.map(key => (
			[visible(key) && !(params.scope === 'recent' && key === `log:${stale.id}`) ? 'activity' : 'removed', key]
		)));
		expect(batch.sent.at(-1)).toMatchObject({ type: 'synced', body: { requestId: 1 } });
		expect(batch.queries).toBeLessThan(each.queries / 3);
	}, 60000);

	test('見える記録の中の、見えない作品と本は中身を出さない', async () => {
		const { sent } = await sync(mixedKeys(), { scope: 'following' });
		const activities = sent.filter(event => event.type === 'activity').map(event => event.body.activity);
		expect(new Set(activities.flatMap(activity => activity.media?.work?.title ?? []))).toEqual(new Set(['work public', 'work followers']));
		expect(activities.some(activity => activity.type === 'movie_viewing' && activity.media.work === null && activity.media.session.workId === null)).toBe(true);
		expect(activities.filter(activity => activity.media).every(activity => activity.media.session.note === null)).toBe(true);
	});

	test('問い合わせの数は件数に比例しない', async () => {
		const keys: string[] = [];
		for (let i = 0; i < 25; i++) {
			keys.push(`log:${await addLog('friend', 'followers')}`, `session:${await addSession('friend', 'followers', 'followers')}`);
		}
		const params = { scope: 'following' };
		await sync(keys, params); // キャッシュを温める
		const ten = await sync(keys.slice(0, 10), params);
		const fifty = await sync(keys, params);
		const each = await sync(keys, params, true);
		expect(fifty.sent.filter(event => event.type === 'activity')).toHaveLength(50);
		expect(fifty.sent).toEqual(each.sent);
		expect(fifty.queries).toBe(ten.queries);
		expect(fifty.queries).toBeLessThan(25);
		expect(each.queries).toBeGreaterThan(250);
	}, 60000);
});
