/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import type { DataSource } from 'typeorm';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { HatadyMediaService } from '@/core/HatadyMediaService.js';
import { HatadyService } from '@/core/HatadyService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import type { HatadyCollectionOptions } from '@/misc/hatady-collection-query.js';
import { MiBlocking, MiMuting, MiUser } from '@/models/_.js';
import { MiHatadyBook } from '@/models/HatadyBook.js';
import { MiHatadyFollowing } from '@/models/HatadyFollowing.js';
import { MiHatadyLog } from '@/models/HatadyLog.js';
import { MiHatadyMediaWork } from '@/models/HatadyMediaWork.js';
import CollectionEndpoint from '@/server/api/endpoints/hata/hatady/collection.js';

type Row = {
	id: string; kind: string; owner: string; userId: string; visibility: string; title: string; creator: string; genre: string;
	status: string; rawStatus: string; isFavorite: boolean; isRecommended: boolean;
	updatedAt: Date; finishedAt: Date | null; releaseDate: string | null; recommendationRating: number | null;
};

const OWNERS = ['viewer', 'friend', 'stranger', 'muted', 'blocking', 'blockedBy', 'suspended', 'deleted'];
const HIDDEN = ['muted', 'blocking', 'blockedBy', 'suspended', 'deleted'];
const VISIBILITIES = ['public', 'followers', 'private'] as const;
const TITLES = ['さくら', 'アサガオ', 'apple', 'Banana', '夜の駅', 'さくら', '100% の本', 'ＡＢＣ入門', 'zebra', 'いちご'];
const BOOK_STATUSES = ['reading', 'finished', 'want', 'tsundoku'];
const MEDIA_STATUSES = ['planned', 'in_progress', 'completed'];

describe('Hatady のコレクション（本と作品をまとめた一覧）', () => {
	let app: TestingModule;
	let db: DataSource;
	let service: HatadyMediaService;
	let endpoint: CollectionEndpoint;
	const users: Record<string, string> = {};
	const rows: Row[] = [];
	const id = () => genAidx(Date.now());
	const insert = (entity: { new (): object }, row: object) => db.getRepository(entity).insert(row as never);
	const viewer = () => ({ id: users.viewer }) as never;

	async function addBook(owner: string, visibility: string, patch: Partial<MiHatadyBook> = {}) {
		const n = rows.length;
		const row = {
			id: id(), createdAt: new Date(), updatedAt: new Date(Date.UTC(2026, 0, 1 + n % 7)), userId: users[owner], title: TITLES[n % TITLES.length], author: n % 3 ? `author ${n % 5}` : null, visibility,
			status: BOOK_STATUSES[n % 4], isFavorite: n % 11 === 0, isRecommended: n % 4 === 0, finishedAt: n % 2 ? new Date(Date.UTC(2025, n % 5, 1)) : null, coverColorIndex: 1,
			details: n % 6 === 0 ? { genre: '統計', memo: 'private memo' } : {}, ...patch,
		};
		await insert(MiHatadyBook, row);
		rows.push({ id: row.id, kind: 'book', owner, userId: row.userId, visibility, title: row.title, creator: row.author ?? '', genre: String(row.details.genre ?? ''), status: row.status, rawStatus: row.status, isFavorite: row.isFavorite, isRecommended: row.isRecommended, updatedAt: row.updatedAt, finishedAt: row.finishedAt, releaseDate: null, recommendationRating: null });
		return row.id;
	}

	async function addWork(owner: string, visibility: string, kind: 'movie' | 'game' | 'work', patch: Partial<MiHatadyMediaWork> = {}, status?: string) {
		const n = rows.length;
		const row = {
			id: id(), createdAt: new Date(), updatedAt: new Date(Date.UTC(2026, 0, 1 + n % 7)), userId: users[owner], kind, title: TITLES[(n * 3) % TITLES.length], creator: n % 2 ? `creator ${n % 5}` : null, developer: 'Studio', visibility: visibility as never,
			status: MEDIA_STATUSES[n % 3] as never, isFavorite: n % 13 === 0, isRecommended: n % 5 === 0, releaseDate: n % 3 ? `20${10 + n % 4}-0${1 + n % 9}-10` : null, recommendationRating: n % 4 ? n % 11 : null,
			genres: ['ドラマ', '統計'], origin: n % 2 ? 'domestic' as const : null, details: {}, ...patch,
		};
		await insert(MiHatadyMediaWork, row);
		rows.push({ id: row.id, kind, owner, userId: row.userId, visibility, title: row.title, creator: row.creator || row.developer, genre: String((row.details as Record<string, unknown>).genre ?? row.genres[0]), status: status ?? row.status, rawStatus: row.status, isFavorite: row.isFavorite, isRecommended: row.isRecommended, updatedAt: row.updatedAt, finishedAt: null, releaseDate: row.releaseDate, recommendationRating: row.recommendationRating });
		return row.id;
	}

	const addWorkLog = (owner: string, workId: string, visibility: string, tags: string[]) => insert(MiHatadyLog, { id: id(), createdAt: new Date(), studiedAt: new Date(), userId: users[owner], title: 't', subject: 's', kind: 'work', mediaWorkId: workId, visibility, isPublic: visibility === 'public', tags });

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
		await app.init();
		db = app.get(DI.db);
		service = app.get(HatadyMediaService);
		endpoint = new CollectionEndpoint(service);
		for (const name of OWNERS) {
			users[name] = id();
			await insert(MiUser, { id: users[name], username: name, usernameLower: name, isSuspended: name === 'suspended', isDeleted: name === 'deleted' });
		}
		// 見えない相手もフォロー中にして、フォローだけでは見えないことも確かめる
		for (const name of ['friend', ...HIDDEN]) await insert(MiHatadyFollowing, { id: id(), createdAt: new Date(), followerId: users.viewer, followeeId: users[name] });
		await insert(MiMuting, { id: id(), muterId: users.viewer, muteeId: users.muted });
		await insert(MiBlocking, { id: id(), blockerId: users.viewer, blockeeId: users.blocking });
		await insert(MiBlocking, { id: id(), blockerId: users.blockedBy, blockeeId: users.viewer });
		for (let i = 0; i < 4; i++) {
			for (const owner of OWNERS) {
				for (const visibility of VISIBILITIES) {
					await addBook(owner, visibility);
					for (const kind of ['movie', 'game', 'work'] as const) await addWork(owner, visibility, kind);
				}
			}
		}
		// 「全部終わった」の記録がある作業は完了。見えない記録だけのときは、もとの状態のまま
		for (const [visibility, status] of [['public', 'completed'], ['followers', 'completed'], ['private', 'in_progress']] as const) {
			await addWorkLog('friend', await addWork('friend', 'public', 'work', { status: 'in_progress' }, status), visibility, ['doneAll']);
		}
		// ミリ秒より細かい日時（SQL で書かれた行）でも、続きに抜けや重なりが出ない
		const same = [await addBook('friend', 'public', { status: 'want' }), await addBook('friend', 'public', { status: 'want' })];
		for (const [index, bookId] of same.entries()) await db.query('UPDATE hatady_book SET "updatedAt" = $1::timestamptz WHERE id = $2', [`2026-01-20 00:00:00.12345${index}+00`, bookId]);
		rows.at(-2)!.updatedAt = new Date(Date.UTC(2026, 0, 20));
		rows.at(-1)!.updatedAt = new Date(Date.UTC(2026, 0, 20, 1));
	}, 120000);

	afterEach(() => { vi.restoreAllMocks(); });
	afterAll(async () => { await app?.close(); });

	const canSee = (scope: string) => (row: Row) => scope === 'all'
		|| !HIDDEN.includes(row.owner) && (scope === 'following' ? row.owner === 'friend' && row.visibility !== 'private' : row.visibility === 'public');

	/** 画面が手元で並べ替えていたときと同じ順 */
	function expected(options: HatadyCollectionOptions) {
		const collator = new Intl.Collator('ja', { usage: 'sort', sensitivity: 'base' });
		const query = options.query?.trim().normalize('NFKC').toLowerCase();
		const base = rows.filter(canSee(options.scope)).filter(row => options.kind === 'all' || row.kind === options.kind);
		const items = base.filter(row => (!options.status || row.status === options.status) && (!options.favorites || row.isFavorite) && (!options.recommended || row.isRecommended)
			&& (!query || [row.title, row.creator, row.genre].some(value => value.normalize('NFKC').toLowerCase().includes(query))));
		const valueOf = (row: Row) => {
			const value = options.sort === 'status' ? row.rawStatus : row[options.sort];
			return value instanceof Date ? value.getTime() : value;
		};
		const direction = options.order === 'asc' ? 1 : -1;
		items.sort((a, b) => {
			if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
			const [av, bv] = [valueOf(a), valueOf(b)];
			if (av == null || bv == null) return av == null ? (bv == null ? a.id < b.id ? -1 : 1 : 1) : -1;
			return direction * (typeof av === 'number' && typeof bv === 'number' ? av - bv : collator.compare(String(av), String(bv))) || (a.id < b.id ? -1 : 1);
		});
		return { base, items };
	}

	async function readAll(options: Partial<HatadyCollectionOptions> & Pick<HatadyCollectionOptions, 'scope'>, limit = 7, full = true) {
		const items: Record<string, any>[] = [];
		const first = await endpoint.exec({ lang: 'ja-JP', ...options, limit }, viewer(), null, null);
		let page = first;
		for (;;) {
			items.push(...page.items);
			if (page.nextCursor == null) return { first, items };
			if (full) expect(page.items).toHaveLength(limit);
			page = await endpoint.exec({ lang: 'ja-JP', ...options, limit, cursor: page.nextCursor }, viewer(), null, null);
			expect(page.total).toBeUndefined();
		}
	}

	const cases: HatadyCollectionOptions[] = [
		...(['recent', 'following'] as const).flatMap(scope => (['asc', 'desc'] as const).flatMap(order => [
			...(['updatedAt', 'title', 'status'] as const).map(sort => ({ scope, kind: 'all' as const, sort, order })),
			{ scope, kind: 'book' as const, sort: 'finishedAt' as const, order },
			{ scope, kind: 'movie' as const, sort: 'releaseDate' as const, order },
			{ scope, kind: 'movie' as const, sort: 'recommendationRating' as const, order },
			{ scope, kind: 'game' as const, sort: 'releaseDate' as const, order },
		])),
		{ scope: 'recent', kind: 'work', sort: 'updatedAt', order: 'desc', status: 'completed' },
		{ scope: 'following', kind: 'work', sort: 'title', order: 'asc', status: 'in_progress' },
		{ scope: 'recent', kind: 'book', sort: 'title', order: 'asc', status: 'want', recommended: true },
		{ scope: 'following', kind: 'all', sort: 'updatedAt', order: 'desc', favorites: true },
		...['abc', 'ＡＰＰＬＥ', '統計', 'studio', 'AUTHOR 2', '%', '_', ' さくら ', 'private memo', '該当なし'].map(query => ({ scope: 'recent' as const, kind: 'all' as const, sort: 'updatedAt' as const, order: 'desc' as const, query })),
	];

	test.each(cases)('全件を対象に並べて絞り、続きを読んでも抜けも重なりも出ない: %j', async options => {
		const { base, items } = expected(options);
		const result = await readAll(options);
		expect(result.items.map(item => item.id)).toEqual(items.map(row => row.id));
		expect(result.items.map(item => item.kind)).toEqual(items.map(row => row.kind));
		expect(result.first.total).toBe(items.length);
		const counts: Record<string, number> = {};
		for (const row of base) counts[row.status] = (counts[row.status] ?? 0) + 1;
		expect(result.first.statusCounts).toEqual(counts);
	});

	test('非公開・ミュート・ブロック・凍結・削除の物は出ず、非公開の項目も付かない', async () => {
		for (const scope of ['recent', 'following'] as const) {
			const { items } = await readAll({ scope }, 100);
			expect(items.length).toBeGreaterThan(20);
			expect(new Set(items.map(item => item.userId))).toEqual(new Set(scope === 'recent' ? [users.viewer, users.friend, users.stranger] : [users.friend]));
			expect(items.some(item => item.visibility === 'private')).toBe(false);
			expect(items.some(item => item.visibility === 'followers')).toBe(scope === 'following');
			for (const item of items) {
				expect(item.user).toMatchObject({ id: item.userId });
				if (item.userId !== users.viewer) expect(item.details).not.toHaveProperty('memo');
			}
		}
	});

	test('SQL の条件をすり抜けた行も、中央の認可で落とす', async () => {
		vi.spyOn(app.get(HatadyService), 'getTimelineExcludedUserIds').mockResolvedValue(new Set());
		// 落とした分だけページは短くなるが、続きは最後まで読める
		const { items } = await readAll({ scope: 'following' }, 100, false);
		expect(new Set(items.map(item => item.userId))).toEqual(new Set([users.friend, users.muted]));
	});

	test('スタッフの確認（all）は、スタッフ本人のログインだけが全件を読める', async () => {
		await expect(endpoint.exec({ scope: 'all' }, viewer(), null, null)).rejects.toMatchObject({ code: 'NO_SUCH_HATADY_MEDIA' });
		vi.spyOn(app.get(HatadyService), 'canModerate').mockResolvedValue(true);
		const { first, items } = await readAll({ scope: 'all' }, 100);
		expect(new Set(items.map(item => item.id))).toEqual(new Set(rows.map(row => row.id)));
		expect(first.total).toBe(rows.length);
		await expect(endpoint.exec({ scope: 'all' }, viewer(), { permission: [] } as never, null)).rejects.toMatchObject({ code: 'NO_SUCH_HATADY_MEDIA' });
		await expect(endpoint.exec({ scope: 'all' }, viewer(), null, { permissions: [] } as never)).rejects.toMatchObject({ code: 'NO_SUCH_HATADY_MEDIA' });
	});

	test('続きの途中で境目の行が消えても続きを読め、ほかの条件の印と壊れた印は断る', async () => {
		const target = await addBook('stranger', 'public', { title: '消える本', updatedAt: new Date(Date.UTC(2030, 0, 1)), isFavorite: true });
		const first = await endpoint.exec({ scope: 'recent', limit: 1 }, viewer(), null, null);
		expect(first.items.map(item => item.id)).toEqual([target]);
		await db.getRepository(MiHatadyBook).delete(target);
		rows.pop();
		const rest = await endpoint.exec({ scope: 'recent', limit: 5, cursor: first.nextCursor! }, viewer(), null, null);
		expect(rest.items.map(item => item.id)).toEqual(expected({ scope: 'recent', kind: 'all', sort: 'updatedAt', order: 'desc' }).items.slice(0, 5).map(row => row.id));
		for (const params of [{ scope: 'following' }, { scope: 'recent', sort: 'title' }, { scope: 'recent', status: 'want' }, { scope: 'recent', query: 'a' }]) {
			await expect(endpoint.exec({ ...params, cursor: first.nextCursor! } as never, viewer(), null, null)).rejects.toMatchObject({ code: 'INVALID_HATADY_MEDIA' });
		}
		await expect(endpoint.exec({ scope: 'recent', cursor: 'broken' }, viewer(), null, null)).rejects.toMatchObject({ code: 'INVALID_HATADY_MEDIA' });
	});

	test('言語ごとの照合順序が DB にあり、無い言語でも並べられる', async () => {
		for (const lang of ['ja-JP', 'en-US', 'zh-CN', 'zh-TW', 'xx', undefined]) {
			const { items } = await readAll({ scope: 'recent', kind: 'book', sort: 'title', order: 'asc', lang });
			expect(new Set(items.map(item => item.id)).size).toBe(expected({ scope: 'recent', kind: 'book', sort: 'title', order: 'asc' }).items.length);
		}
	});
});
