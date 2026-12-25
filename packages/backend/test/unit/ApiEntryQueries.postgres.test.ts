/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type { DataSource, Repository, SelectQueryBuilder } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { AchievementService } from '@/core/AchievementService.js';
import { QueryService } from '@/core/QueryService.js';
import { RegistryApiService } from '@/core/RegistryApiService.js';
import { FOLLOWEES_SUBQUERY_THRESHOLD } from '@/misc/home-timeline-authors.js';
import { MiBlocking, MiChannel, MiChannelFollowing, MiFollowing, MiMuting, MiNote, MiNoteThreadMuting, MiRegistryItem, MiRenoteMuting, MiUser, MiUserProfile, MiUtageSession } from '@/models/_.js';
import IEndpoint from '@/server/api/endpoints/i.js';
import LoginRankingEndpoint from '@/server/api/endpoints/hata/login-ranking.js';
import HomeTimelineEndpoint from '@/server/api/endpoints/notes/timeline.js';
import HybridTimelineEndpoint from '@/server/api/endpoints/notes/hybrid-timeline.js';

vi.mock('@/core/RoleService.js', () => ({ RoleService: class {} }));
vi.mock('@/core/entities/NoteEntityService.js', () => ({ NoteEntityService: class {} }));

// 試験用の DB（.config/test.yml）に表を作り直して、実際の SQL と行のロックで確かめる。
let db: DataSource;
beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
}, 60000);
afterAll(async () => {
	await db?.destroy();
});

async function addUsers(ids: string[], host: string | null = null, patch: Partial<MiUser> = {}) {
	await db.getRepository(MiUser).insert(ids.map(id => ({ id, username: id, usernameLower: id, host, ...patch })) as never);
}

/** 呼んだ間に流れた SELECT を集める */
function spySelects(repository: Repository<any>) {
	const queries: SelectQueryBuilder<any>[] = [];
	const createQueryBuilder = repository.createQueryBuilder.bind(repository);
	const spied = Object.create(repository, {
		createQueryBuilder: { value: (alias: string) => {
			const query = createQueryBuilder(alias);
			queries.push(query);
			return query;
		} },
	});
	return { repository: spied, queries };
}

describe('ホーム・ソーシャル TL の DB 読み（DB-16）', () => {
	const viewer = { id: 'tlviewer' };
	const followees = Array.from({ length: FOLLOWEES_SUBQUERY_THRESHOLD - 1 }, (_, i) => `tlf${String(i).padStart(3, '0')}`);
	const notes: Partial<MiNote>[] = [];

	function note(id: string, userId: string, patch: Partial<MiNote> = {}) {
		notes.push({ id, userId, text: id, visibility: 'public', userHost: 'remote.test', ...patch });
	}

	beforeAll(async () => {
		await addUsers([viewer.id]);
		// サーバーのミュートの条件が読むので、本人のプロフィールも要る
		await db.getRepository(MiUserProfile).insert({ userId: viewer.id });
		await addUsers([...followees, 'tlquiet', 'tlstranger', 'tlempty'], 'remote.test');
		await db.getRepository(MiFollowing).insert(followees.map((followeeId, i) => ({ id: `tlfo${i}`, followerId: viewer.id, followeeId })));
		// ほかの人のフォローが混ざらないこと
		await db.getRepository(MiFollowing).insert({ id: 'tlother', followerId: 'tlquiet', followeeId: 'tlstranger' });
		await db.getRepository(MiChannel).insert([{ id: 'tlchin', name: 'in', userId: 'tlquiet' }, { id: 'tlchout', name: 'out', userId: 'tlquiet' }]);
		await db.getRepository(MiMuting).insert({ id: 'tlmute', muterId: viewer.id, muteeId: followees[5] });

		note('tln01', followees[0]);
		note('tln02', followees[1], { visibility: 'followers' });
		note('tln03', 'tlstranger');
		note('tln04', 'tlstranger', { visibility: 'followers' });
		note('tln05', viewer.id, { userHost: null, visibility: 'followers' });
		note('tln06', followees[2], { replyId: 'tln03', replyUserId: 'tlstranger' });
		note('tln07', followees[2], { replyId: 'tln01', replyUserId: followees[2] });
		note('tln08', followees[3], { channelId: 'tlchin' });
		note('tln09', followees[3], { channelId: 'tlchout' });
		note('tln10', 'tlstranger', { channelId: 'tlchin' });
		note('tln11', followees[4], { text: null, renoteId: 'tln03', renoteUserId: 'tlstranger' });
		note('tln12', followees[5]);
		note('tln13', followees[298], { visibility: 'specified', visibleUserIds: [viewer.id] });
		note('tln14', followees[298], { visibility: 'specified' });
		note('tln15', 'tlquiet', { userHost: null });
		note('tln16', viewer.id, { userHost: null, channelId: 'tlchout' });
		for (const row of notes) await db.getRepository(MiNote).insert(row as never);
	});

	async function read(Endpoint: typeof HomeTimelineEndpoint | typeof HybridTimelineEndpoint, params: Record<string, unknown> = {}) {
		const spied = spySelects(db.getRepository(MiNote));
		const roleService = { isModerator: async () => false, getUserPolicies: async () => ({ ltlAvailable: true }) };
		const meta = { enableFanoutTimeline: false, blockedHosts: [] };
		const queryService = new QueryService(
			db.getRepository(MiUserProfile) as never, db.getRepository(MiFollowing) as never, db.getRepository(MiChannelFollowing) as never,
			db.getRepository(MiBlocking) as never, db.getRepository(MiNoteThreadMuting) as never, db.getRepository(MiMuting) as never,
			db.getRepository(MiRenoteMuting) as never, meta as never, db.getRepository(MiChannel) as never, {} as never, roleService as never,
		);
		const userFollowingService = { getFollowees: (followerId: string) => db.getRepository(MiFollowing).findBy({ followerId }) };
		const noteEntityService = { packMany: async (rows: MiNote[]) => rows.map(row => row.id) };
		const chart = { read: () => {} };
		const endpoint = Endpoint === HomeTimelineEndpoint
			? new HomeTimelineEndpoint(meta as never, spied.repository, db.getRepository(MiChannelFollowing) as never, noteEntityService as never, chart as never, {} as never, {} as never, {} as never, userFollowingService as never, queryService)
			: new HybridTimelineEndpoint(meta as never, spied.repository, db.getRepository(MiChannelFollowing) as never, noteEntityService as never, roleService as never, chart as never, {} as never, {} as never, queryService, userFollowingService as never, {} as never);
		const ids = await endpoint.exec({ limit: 100, ...params }, viewer as never, null, null) as unknown as string[];
		return { ids, params: spied.queries[0].getQueryAndParameters()[1] as unknown[] };
	}

	const cases = [
		['ホーム', HomeTimelineEndpoint, {}],
		['ホーム（件数で切る）', HomeTimelineEndpoint, { limit: 3 }],
		['ホーム（リノートなし・自分のリノートなし）', HomeTimelineEndpoint, { withRenotes: false, includeMyRenotes: false }],
		['ソーシャル', HybridTimelineEndpoint, {}],
		['ソーシャル（返信あり）', HybridTimelineEndpoint, { withReplies: true }],
	] as const;

	test('境の前後の 2 つの形で、同じ投稿が同じ順に返り、引数にフォロー先が並ばない', async () => {
		for (const followsChannel of [false, true]) {
			if (followsChannel) await db.getRepository(MiChannelFollowing).insert({ id: 'tlcf', followerId: viewer.id, followeeId: 'tlchin' });

			const before = [];
			for (const [, Endpoint, params] of cases) before.push(await read(Endpoint, params));
			// 投稿の無い人を 1 人足すと境に届き、副問い合わせに替わる。見える投稿は変わらないはず
			await db.getRepository(MiFollowing).insert({ id: 'tlfoempty', followerId: viewer.id, followeeId: 'tlempty' });
			for (const [i, [label, Endpoint, params]] of cases.entries()) {
				const after = await read(Endpoint, params);
				expect(after.ids, label).toEqual(before[i].ids);
				expect(before[i].params, label).toContain(followees[100]);
				expect(after.params, label).not.toContain(followees[100]);
				expect(before[i].params.length - after.params.length, label).toBeGreaterThan(FOLLOWEES_SUBQUERY_THRESHOLD - 10);
			}
			await db.getRepository(MiFollowing).delete('tlfoempty');

			const home = before[0].ids;
			expect(home).toEqual([
				...(followsChannel ? ['tln13', 'tln11', 'tln10', 'tln08'] : ['tln13', 'tln11']),
				'tln07', 'tln05', 'tln02', 'tln01',
			]);
			expect(before[3].ids).toContain('tln15');
			expect(before[4].ids).toContain('tln06');
		}
	});
});

describe('hata/login-ranking（HA-10）', () => {
	const days = (n: number) => Array.from({ length: n }, (_, i) => `2026/1/${i + 1}`);

	test('同じ日数・0 日・リモートの行が混ざっても、前の 2 本の COUNT と同じ順位と人数を、1 本で返す', async () => {
		const profiles = db.getRepository(MiUserProfile);
		const local = { rk0: 0, rk1: 1, rk3a: 3, rk3b: 3, rk5: 5 };
		await addUsers(Object.keys(local));
		await addUsers(['rkremote1', 'rkremote2'], 'remote.test');
		await profiles.insert(Object.entries(local).map(([userId, n]) => ({ userId, loggedInDates: days(n) })));
		await profiles.insert(['rkremote1', 'rkremote2'].map(userId => ({ userId, userHost: 'remote.test' })));

		const spied = spySelects(profiles);
		const findOneBy = vi.fn();
		Object.defineProperty(spied.repository, 'findOneBy', { value: findOneBy });
		const endpoint = new LoginRankingEndpoint(spied.repository);
		const expected = { rk0: 5, rk1: 4, rk3a: 2, rk3b: 2, rk5: 1 };
		for (const [id, rank] of Object.entries(expected)) {
			const [{ above }] = await db.query('SELECT COUNT(*)::int AS above FROM user_profile WHERE array_length("loggedInDates", 1) > $1', [local[id as keyof typeof local]]);
			const [{ total }] = await db.query('SELECT COUNT(*)::int AS total FROM user_profile WHERE array_length("loggedInDates", 1) > 0');
			spied.queries.length = 0;
			const result = await endpoint.exec({}, { id } as never, null, null);
			expect(result).toEqual({ rank, totalUsers: 4 });
			expect(result).toEqual({ rank: above + 1, totalUsers: total });
			expect(spied.queries.filter(query => query.getQuery().includes('COUNT(*)'))).toHaveLength(1);
		}
		// 自分の行を全列では読まない
		expect(findOneBy).not.toHaveBeenCalled();
		// プロフィールの無い人は、記録のある全員の次
		await expect(endpoint.exec({}, { id: 'rknone' } as never, null, null)).resolves.toEqual({ rank: 5, totalUsers: 4 });
	});
});

describe('i/registry/get-all の keys（HA-05）', () => {
	test('頼んだ key だけを読み、無い key は入れない。省けば scope の全部を返す', async () => {
		await addUsers(['rguser', 'rgother']);
		const scope = ['client', 'hatask'];
		const row = (id: string, key: string, value: unknown, patch = {}) => ({ id, userId: 'rguser', scope, domain: null, key, value, updatedAt: new Date(), ...patch });
		await db.getRepository(MiRegistryItem).insert([
			row('rg1', 'meals', [1]), row('rg2', 'moods', null), row('rg3', 'todosBackup', ['big']),
			row('rg4', 'meals', ['app'], { domain: 'app' }), row('rg5', 'flower', {}, { scope: ['client', 'other'] }), row('rg6', 'flower', {}, { userId: 'rgother' }),
		] as never);
		const service = new RegistryApiService({} as never, db.getRepository(MiRegistryItem) as never, {} as never, {} as never);
		const read = async (keys?: string[]) => Object.fromEntries((await service.getAllItemsOfScope('rguser', null, scope, keys)).map(item => [item.key, item.value]));

		expect(await read()).toEqual({ meals: [1], moods: null, todosBackup: ['big'] });
		expect(await read(['meals', 'moods', 'flower'])).toEqual({ meals: [1], moods: null });
		expect(await read(['flower'])).toEqual({});
		expect(await read([])).toEqual({});
	});
});

describe('/api/i の実績の照合（RB-01）', () => {
	test('後ろの照合とログインの実績が並んで走っても、1 つも失われず、二重にも付かない', async () => {
		const userId = 'achuser';
		await addUsers([userId], null, { noteCharm: { fileId: 'file' } as never });
		const dates = Array.from({ length: 29 }, (_, i) => `2020/1/${i + 1}`);
		await db.getRepository(MiUserProfile).insert({ userId, loggedInDates: dates });
		const sessions = Array.from({ length: 20 }, (_, i) => i);
		await db.getRepository(MiNote).insert(sessions.map(i => ({ id: `achn${i}`, userId, text: 'utage', visibility: 'public' as const })));
		await db.getRepository(MiUtageSession).insert(sessions.map(i => ({ id: `achs${i}`, noteId: `achn${i}`, userId, status: 'succeeded', startedAt: new Date(), expiresAt: new Date() })));

		const notificationService = { createNotification: vi.fn() };
		const profiles = db.getRepository(MiUserProfile);
		const service = new AchievementService(profiles as never, db.getRepository(MiUtageSession) as never, notificationService as never);
		const endpoint = new IEndpoint(profiles as never, { pack: async () => ({ id: userId }) } as never, service);
		const names = async () => (await profiles.findOneByOrFail({ userId })).achievements.map(x => x.name).sort();
		const expected = ['login15', 'login3', 'login30', 'login7', 'noteCharmSet', 'utageSuccess10', 'utageSuccess20'];

		await Promise.all(Array.from({ length: 4 }, () => endpoint.exec({}, { id: userId } as never, null, null)));
		await vi.waitFor(async () => expect(await names()).toEqual(expected), { timeout: 10000 });
		await vi.waitFor(() => expect(notificationService.createNotification).toHaveBeenCalledTimes(expected.length));
		// 実績の列だけを書くので、同時に書いたログインの日付も残る
		expect((await profiles.findOneByOrFail({ userId })).loggedInDates).toHaveLength(30);
	});
});
