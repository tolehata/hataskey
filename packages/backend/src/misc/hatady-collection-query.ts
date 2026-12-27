/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';

/** Hatady の本と作品をまとめて並べる一覧（ほかの利用者の記録も入る範囲）の条件・並び順・続きの印。 */

export const HATADY_COLLECTION_KINDS = ['all', 'book', 'movie', 'game', 'work'] as const;
export const HATADY_COLLECTION_SCOPES = ['recent', 'following', 'all'] as const;
export const HATADY_COLLECTION_SORTS = ['updatedAt', 'title', 'finishedAt', 'releaseDate', 'recommendationRating', 'status'] as const;

export type HatadyCollectionSort = typeof HATADY_COLLECTION_SORTS[number];
export type HatadyCollectionOptions = {
	scope: typeof HATADY_COLLECTION_SCOPES[number];
	kind: typeof HATADY_COLLECTION_KINDS[number];
	sort: HatadyCollectionSort;
	order: 'asc' | 'desc';
	status?: string;
	favorites?: boolean;
	recommended?: boolean;
	query?: string;
	/** 題名の並べ方に使う画面の言語（BCP 47） */
	lang?: string;
	/** ここから下は映画の詳細な絞り込み。本には当てない */
	origin?: string;
	viewingMode?: string;
	isRecommended?: boolean;
	minRecommendation?: number;
};

/** 並びの中の位置。key は並べ替えの値の文字（値が無い行は null） */
export type HatadyCollectionPosition = { favorite: boolean; key: string | null; id: string; kind: string };

/** 数で比べる並び順。日時はマイクロ秒の整数にして、文字の書式や丸めに左右されないようにする */
const NUMERIC_SORTS: readonly HatadyCollectionSort[] = ['updatedAt', 'finishedAt', 'recommendationRating'];
const micros = (column: string) => `(EXTRACT(EPOCH FROM ${column}) * 1000000)::bigint`;
const SORT_KEYS: Record<HatadyCollectionSort, { book: string; media: string }> = {
	updatedAt: { book: micros('b."updatedAt"'), media: micros('w."updatedAt"') },
	title: { book: 'NULLIF(b.title, \'\')', media: 'NULLIF(w.title, \'\')' },
	finishedAt: { book: micros('b."finishedAt"'), media: 'NULL::bigint' },
	releaseDate: { book: 'NULL::text', media: 'to_char(w."releaseDate", \'YYYY-MM-DD\')' },
	recommendationRating: { book: 'NULL::bigint', media: 'w."recommendationRating"::bigint' },
	status: { book: 'b.status::text', media: 'w.status::text' },
};

/** 画面の言語に合う PostgreSQL の照合順序の名前 */
export function hatadyTitleCollation(lang: string | undefined): string {
	const value = (lang ?? '').toLowerCase();
	if (value.startsWith('ja')) return 'ja-x-icu';
	if (/^zh-(?:tw|hk|mo|hant)/.test(value)) return 'zh-Hant-x-icu';
	if (value.startsWith('zh')) return 'zh-Hans-x-icu';
	return 'und-x-icu';
}

function fingerprint(options: HatadyCollectionOptions): string {
	return createHash('sha256').update(JSON.stringify([
		options.scope, options.kind, options.sort, options.order, options.status ?? null, options.favorites === true, options.recommended === true,
		options.query?.trim() || null, hatadyTitleCollation(options.lang), options.origin ?? null, options.viewingMode ?? null, options.isRecommended ?? null, options.minRecommendation ?? null,
	])).digest('base64url').slice(0, 24);
}

export function encodeHatadyCollectionCursor(position: HatadyCollectionPosition, options: HatadyCollectionOptions): string {
	return Buffer.from(JSON.stringify([1, fingerprint(options), position.favorite, position.key, position.id, position.kind]), 'utf8').toString('base64url');
}

/** ほかの条件で作った印・壊れた印は受け付けない（位置だけが流用されて、行が抜けるのを防ぐ） */
export function decodeHatadyCollectionCursor(cursor: string, options: HatadyCollectionOptions): HatadyCollectionPosition {
	try {
		const [version, conditions, favorite, key, id, kind] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown[];
		if (version !== 1 || conditions !== fingerprint(options) || typeof favorite !== 'boolean') throw new Error();
		if (typeof id !== 'string' || !/^[a-zA-Z0-9]{1,64}$/.test(id) || typeof kind !== 'string' || !['book', 'movie', 'game', 'work'].includes(kind)) throw new Error();
		if (key !== null && (typeof key !== 'string' || !(NUMERIC_SORTS.includes(options.sort) ? /^-?[0-9]{1,18}$/.test(key) : key.length <= 1024 && !key.includes('\u0000')))) throw new Error();
		return { favorite, key: key as string | null, id, kind };
	} catch {
		throw new Error('invalid cursor');
	}
}

/**
 * 一覧の SQL を組み立てる。だれの記録まで見てよいか（access）は、呼ぶ側（HatadyMediaService）が決める。
 * 並びは お気に入り → 値（無い行は向きに関係なく後ろ）→ id → 種類。どの 2 行も順が決まるので、続きに抜けも重なりも出ない。
 */
export function buildHatadyCollectionQuery(options: HatadyCollectionOptions, access: {
	viewerId: string;
	staff: boolean;
	excludedUserIds: string[];
	/** 持ち主が凍結・削除されていないことの条件 */
	activeOwner: (ownerColumn: string) => string;
	/** 題名の照合順序。null は DB の既定 */
	collation: string | null;
}) {
	const parameters: unknown[] = [];
	const bind = (value: unknown) => `$${parameters.push(value)}`;
	// 使わない引数を渡すと PostgreSQL が型を決められずに断るので、要るときにだけ足す
	let viewerParameter: string | undefined;
	const viewer = () => viewerParameter ??= bind(access.viewerId);
	const follows = (ownerColumn: string) => `EXISTS (SELECT 1 FROM "hatady_following" f WHERE f."followerId" = ${viewer()} AND f."followeeId" = ${ownerColumn})`;
	const excluded = !access.staff && access.excludedUserIds.length > 0 ? bind(access.excludedUserIds) : null;
	const visible = (alias: string) => {
		if (access.staff) return ['TRUE'];
		const owner = `${alias}."userId"`;
		return [
			options.scope === 'following' ? `${alias}.visibility IN ('public', 'followers') AND ${follows(owner)}` : `${alias}.visibility = 'public'`,
			access.activeOwner(owner),
			...(excluded ? [`${owner} <> ALL(${excluded}::text[])`] : []),
		];
	};
	const query = options.query?.trim();
	const key = SORT_KEYS[options.sort];
	const sources: string[] = [];
	if (options.kind === 'all' || options.kind === 'book') {
		sources.push(`SELECT b.id::text AS id, 'book'::text AS kind, b.status::text AS status, b."isFavorite" AS favorite, b."isRecommended" AS recommended, ${key.book} AS key,
			${query ? 'ARRAY[b.title, b.author, b.details ->> \'genre\']::text[]' : 'NULL::text[]'} AS words
			FROM "hatady_book" b WHERE ${visible('b').join(' AND ')}`);
	}
	if (options.kind !== 'book') {
		const conditions = visible('w');
		if (options.kind !== 'all') conditions.push(`w.kind = ${bind(options.kind)}`);
		if (options.origin != null) conditions.push(`w.origin = ${bind(options.origin)}`);
		if (options.viewingMode != null) conditions.push(`w."viewingMode" = ${bind(options.viewingMode)}`);
		if (options.isRecommended != null) conditions.push(`w."isRecommended" = ${bind(options.isRecommended)}`);
		if (options.minRecommendation != null) conditions.push(`w."recommendationRating" >= ${bind(options.minRecommendation)}`);
		// 「全部終わった」の記録がある作業は、画面と同じく完了として扱う。見えない記録は材料にしない
		const logVisible = access.staff ? '' : ` AND (l."userId" = ${viewer()} OR l.visibility = 'public' OR (l.visibility = 'followers' AND ${follows('l."userId"')}))`;
		sources.push(`SELECT w.id::text AS id, w.kind::text AS kind,
			CASE WHEN w.kind = 'work' AND EXISTS (SELECT 1 FROM "hatady_log" l WHERE l."mediaWorkId" = w.id AND l."userId" = w."userId" AND l.kind = 'work' AND l.tags @> '["doneAll"]'::jsonb${logVisible}) THEN 'completed' ELSE w.status::text END AS status,
			w."isFavorite" AS favorite, w."isRecommended" AS recommended, ${key.media} AS key,
			${query ? 'ARRAY[w.title, COALESCE(NULLIF(w.creator, \'\'), w.developer), COALESCE(NULLIF(w.details ->> \'genre\', \'\'), w.genres ->> 0)]::text[]' : 'NULL::text[]'} AS words
			FROM "hatady_media_work" w WHERE ${conditions.join(' AND ')}`);
	}
	const base = `(${sources.join('\nUNION ALL\n')}) r`;

	const matches = ['TRUE'];
	if (options.status != null) matches.push(`r.status = ${bind(options.status)}`);
	if (options.favorites) matches.push('r.favorite');
	if (options.recommended) matches.push('r.recommended');
	if (query) matches.push(`EXISTS (SELECT 1 FROM unnest(r.words) word WHERE position(lower(normalize(${bind(query)}::text, NFKC)) IN lower(normalize(word, NFKC))) > 0)`);
	const match = matches.join(' AND ');

	return {
		/** 状態ごとの件数（count は状態・お気に入り・検索などで絞る前、matched は絞ったあと） */
		counts: () => ({
			sql: `SELECT r.status, count(*)::int AS count, (count(*) FILTER (WHERE ${match}))::int AS matched FROM ${base} GROUP BY r.status`,
			parameters: [...parameters],
		}),
		page: (limit: number, after: HatadyCollectionPosition | null) => {
			const values = [...parameters];
			const add = (value: unknown) => `$${values.push(value)}`;
			const numeric = NUMERIC_SORTS.includes(options.sort);
			const collation = options.sort === 'title' ? access.collation : 'C';
			const value = numeric || collation == null ? 'r.key' : `r.key COLLATE "${collation}"`;
			const conditions = [match];
			if (after) {
				const id = add(after.id), kind = add(after.kind);
				const later = `(r.id COLLATE "C" > ${id} OR (r.id = ${id} AND r.kind COLLATE "C" > ${kind}))`;
				let rest = `(r.key IS NULL AND ${later})`;
				if (after.key !== null) {
					const last = `${add(after.key)}::${numeric ? 'bigint' : 'text'}`;
					rest = `(r.key IS NULL OR ${value} ${options.order === 'asc' ? '>' : '<'} ${last} OR (r.key = ${last} AND ${later}))`;
				}
				conditions.push(after.favorite ? `(NOT r.favorite OR ${rest})` : `(NOT r.favorite AND ${rest})`);
			}
			return {
				sql: `SELECT r.id, r.kind, r.favorite, r.key::text AS key FROM ${base} WHERE ${conditions.join(' AND ')}
					ORDER BY r.favorite DESC, (r.key IS NULL) ASC, ${value} ${options.order === 'asc' ? 'ASC' : 'DESC'}, r.id COLLATE "C" ASC, r.kind COLLATE "C" ASC LIMIT ${add(limit)}`,
				parameters: values,
			};
		},
	};
}
