/* SPDX-License-Identifier: AGPL-3.0-only */
import type { entities } from 'misskey-js';
import type { HatadyHomeWork } from '@/utility/hatady-home.js';
import type { HatadyMediaAdvancedFilters, HatadyMediaKind } from '@/utility/hatady-media.js';
import { collectWorkPages, homeWork } from '@/utility/hatady-home.js';
import { mediaAdvancedFilterPayload } from '@/utility/hatady-media.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type CollectionRow = Record<string, unknown> & { id: string; userId?: string; kind?: HatadyHomeWork['kind'] };
type CollectionScope = 'mine' | 'recent' | 'public' | 'following' | 'all';
type SharedRequest = entities.HataHatadyCollectionRequest;

/** ほかの利用者の記録も入る範囲の条件。絞り込み・並べ替え・検索はサーバーが全件に当てる */
export type HatadySharedCollectionQuery = {
	kind: 'all' | HatadyHomeWork['kind'];
	scope: string;
	status: string;
	favorites: boolean;
	recommended: boolean;
	query: string;
	sort: string;
	asc: boolean;
	lang: string;
	filters: HatadyMediaAdvancedFilters;
};

/** total と statusCounts（状態ごとの件数）は、サーバーが全件を数えた値。最初のページにだけ付く */
export type HatadySharedCollectionPage = { works: HatadyHomeWork[]; nextCursor: string | null; total?: number; statusCounts?: Record<string, number> };

/** ほかの利用者の記録も入る範囲を、cursor の続きから 100 件読む */
export async function loadHatadySharedCollectionPage(query: HatadySharedCollectionQuery, viewerId: string | undefined, cursor?: string): Promise<HatadySharedCollectionPage> {
	const filters = query.kind === 'all' || query.kind === 'book' ? {} : mediaAdvancedFilterPayload(query.kind, query.filters);
	// 記録の中身での絞り込みは自分の記録だけ。当てられない条件を黙って外した一覧は出さない
	if (query.kind !== 'movie' && Object.keys(filters).length > 0) throw new Error('Session filters are limited to own records');
	const search = query.query.trim();
	const page = await misskeyApi('hata/hatady/collection', {
		scope: query.scope as SharedRequest['scope'], kind: query.kind, sort: query.sort as SharedRequest['sort'], order: query.asc ? 'asc' : 'desc', lang: query.lang, limit: 100,
		...(query.status ? { status: query.status as SharedRequest['status'] } : {}),
		...(query.favorites ? { favorites: true } : {}),
		...(query.recommended ? { recommended: true } : {}),
		...(search ? { query: search } : {}),
		...filters,
		...(cursor ? { cursor } : {}),
	});
	return {
		works: (page.items as CollectionRow[]).map(item => homeWork(item, !!viewerId && item.userId === viewerId, item.kind as HatadyHomeWork['kind'])),
		nextCursor: page.nextCursor,
		total: page.total,
		statusCounts: page.statusCounts,
	};
}

/** Load the complete selected collection, leaving scope authorization to the existing APIs. */
export async function loadHatadyCollection(
	kind: 'all' | HatadyHomeWork['kind'],
	scope: string,
	viewerId: string | undefined,
	filters: HatadyMediaAdvancedFilters,
): Promise<HatadyHomeWork[]> {
	const params = { scope: scope as CollectionScope, limit: 100 };
	const isMine = (work: CollectionRow): boolean => !!viewerId && work.userId === viewerId;

	async function loadBooks(): Promise<HatadyHomeWork[]> {
		const rows = await collectWorkPages<CollectionRow>(untilId => misskeyApi<CollectionRow[]>(
			'hata/hatady/books', { ...params, ...(untilId ? { untilId } : {}) },
		));
		return rows.map(work => homeWork(work, isMine(work), 'book'));
	}

	async function loadMedia(mediaKind?: HatadyMediaKind): Promise<HatadyHomeWork[]> {
		const mediaParams = {
			...params,
			...(mediaKind ? {
				kind: mediaKind,
				...mediaAdvancedFilterPayload(mediaKind, {
					...filters,
					since: filters.since ? new Date(`${filters.since}T00:00:00`).toISOString() : undefined,
					until: filters.until ? new Date(`${filters.until}T23:59:59.999`).toISOString() : undefined,
				}),
			} : {}),
		};
		const rows = await collectWorkPages<CollectionRow>(untilId => misskeyApi<CollectionRow[]>(
			'hata/hatady/media/works/list', { ...mediaParams, ...(untilId ? { untilId } : {}) },
		));
		return rows.map(work => {
			const actualKind = mediaKind ?? work.kind;
			if (actualKind !== 'movie' && actualKind !== 'game' && actualKind !== 'work') throw new Error('Invalid Hatady collection kind');
			return homeWork(work, isMine(work), actualKind);
		});
	}

	if (kind === 'book') return loadBooks();
	if (kind !== 'all') return loadMedia(kind);
	// Reject the whole request if either collection fails; never display a partial result as complete.
	const [books, media] = await Promise.all([loadBooks(), loadMedia()]);
	return [...books, ...media];
}
