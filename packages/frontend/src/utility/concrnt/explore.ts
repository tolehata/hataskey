/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: コンカレの「探す」。検索サービス（crawler）への問い合わせは、この新しい送り先だけ。
//   同意が無い間は何も送らない。資格情報・リファラーは付けない。送るのは検索語・並び・件数・位置だけで、
//   「フォロー中が活発」のときに限り自分の CCID（viewer）も送る（world-app の SearchExplorer と同じ）。

import { hasConcrntConsent } from './consent.js';
import { safeConcrntMediaUrl } from './content.js';
import { safeConcrntHost } from './service.js';
import { CONCRNT_MAX_RESPONSE_BYTES } from './protocol.js';
import type { ConcrntService } from './service.js';

export const CONCRNT_CRAWLER_URL = 'https://crawler.concrnt.net';

export type ConcrntSearchTab = 'posts' | 'users' | 'communities';
export type ConcrntSearchSort = 'relevance' | 'createdAt:desc' | 'activityScore:desc' | 'followee';
export type ConcrntSearchFilter = { kind: 'author' | 'in'; value: string };

export interface ConcrntCommunityHit {
	cckv: string;
	name: string;
	description?: string;
	banner?: string;
	icon?: string;
	sourceServer?: string;
	owner?: string;
	postCount30d?: number;
	activityHistory?: { posts: number[] };
	topAuthors?: string[];
}

export interface ConcrntUserHit {
	ccid: string;
	username: string;
	avatar?: string;
	banner?: string;
	description?: string;
	sourceServer?: string;
	activityHistory?: { posts: number[] };
}

export interface ConcrntPostHit {
	cckv: string;
	author: string;
	sourceServer?: string;
	schema: string;
	createdAt: string;
}

const TIMEOUT_MS = 10000;
const MAX_LIMIT = 50;
const MAX_QUERY_LENGTH = 300;
const MAX_HISTORY = 400;
const MAX_TOP_AUTHORS = 20;
const MAX_TOTAL_HITS = 10000;
const MAX_DESCRIPTION = 500;
const MAX_NAME = 100;

/** 空白で切り、最初の `:` で分ける。鍵は大小を無視。author・in 以外と空の値は本文に残す。同じ札は先のものだけ。 */
export function parseConcrntSearchQuery(input: string): { filters: ConcrntSearchFilter[]; text: string } {
	const filters: ConcrntSearchFilter[] = [];
	const rest: string[] = [];
	for (const token of input.split(/\s+/)) {
		if (!token) continue;
		const at = token.indexOf(':');
		const key = at > 0 ? token.slice(0, at).toLowerCase() : '';
		const value = at > 0 ? token.slice(at + 1) : '';
		if ((key === 'author' || key === 'in') && value) {
			if (!filters.some(filter => filter.kind === key && filter.value === value)) filters.push({ kind: key, value });
		} else rest.push(token);
	}
	return { filters, text: rest.join(' ') };
}

/** 札、本文の順。投稿でなければ `in:` は送らない（公式アプリと同じ）。 */
export function composeConcrntSearchQuery(filters: ConcrntSearchFilter[], text: string, tab: ConcrntSearchTab): string {
	return [...filters.filter(filter => tab === 'posts' || filter.kind !== 'in').map(filter => `${filter.kind}:${filter.value}`), text.trim()].filter(Boolean).join(' ');
}

function record(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function str(value: unknown, max = 2000): string | undefined {
	return typeof value === 'string' && value ? value.slice(0, max) : undefined;
}

function image(value: unknown): string | undefined {
	return typeof value === 'string' ? safeConcrntMediaUrl(value) ?? undefined : undefined;
}

function count(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function cckv(value: unknown): string | undefined {
	const uri = str(value);
	if (!uri) return undefined;
	try {
		const parsed = new URL(uri);
		return parsed.protocol === 'cckv:' && parsed.hostname && !parsed.username && !parsed.password && !parsed.port && !parsed.search && !parsed.hash ? uri : undefined;
	} catch { return undefined; }
}

function history(value: unknown): { posts: number[] } | undefined {
	const posts = record(value).posts;
	return Array.isArray(posts) ? { posts: posts.filter((item): item is number => typeof item === 'number' && Number.isFinite(item)).slice(0, MAX_HISTORY) } : undefined;
}

function sourceServer(value: unknown): string | undefined {
	return safeConcrntHost(typeof value === 'string' ? value.toLowerCase() : value);
}

function omitUndefined<T extends object>(value: T): T {
	return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
}

function communityHit(raw: unknown): ConcrntCommunityHit | undefined {
	const hit = record(raw);
	const uri = cckv(hit.cckv);
	const name = str(hit.name, MAX_NAME);
	if (!uri || !name) return undefined;
	const authors = Array.isArray(hit.topAuthors) ? hit.topAuthors.filter((item): item is string => typeof item === 'string' && /^[a-zA-Z0-9]{1,100}$/.test(item)).slice(0, MAX_TOP_AUTHORS) : undefined;
	return omitUndefined({
		cckv: uri, name, description: str(hit.description, MAX_DESCRIPTION), banner: image(hit.banner), icon: image(hit.icon), sourceServer: sourceServer(hit.sourceServer),
		owner: str(hit.owner), postCount30d: count(hit.postCount30d), activityHistory: history(hit.activityHistory), topAuthors: authors,
	});
}

function userHit(raw: unknown): ConcrntUserHit | undefined {
	const hit = record(raw);
	const ccid = str(hit.ccid);
	if (!ccid || !/^[a-zA-Z0-9]{1,100}$/.test(ccid)) return undefined;
	return omitUndefined({
		ccid, username: typeof hit.username === 'string' ? hit.username.slice(0, MAX_NAME) : '', avatar: image(hit.avatar), banner: image(hit.banner),
		description: str(hit.description, MAX_DESCRIPTION), sourceServer: sourceServer(hit.sourceServer), activityHistory: history(hit.activityHistory),
	});
}

function postHit(raw: unknown): ConcrntPostHit | undefined {
	const hit = record(raw);
	const uri = cckv(hit.cckv);
	const author = str(hit.author);
	if (author && !/^[a-zA-Z0-9]{1,100}$/.test(author)) return undefined;
	const schema = str(hit.schema);
	const createdAt = str(hit.createdAt);
	if (!uri || !author || !schema || !createdAt) return undefined;
	return omitUndefined({ cckv: uri, author, sourceServer: sourceServer(hit.sourceServer), schema, createdAt });
}

/**
 * 検索サービスに聞く。同意が無い・通信が落ちた・2xx 以外・形が違うときは null。
 * 画像の URL は safeConcrntMediaUrl を通し、通らなければ外す（描くときの proxy は部品の側）。壊れた hit は落とす。
 * `followee`（コミュニティだけ）のときに限り `viewer=<ccid>` を付け、q・sort は送らない。
 */
export async function searchConcrnt<T = ConcrntCommunityHit | ConcrntUserHit | ConcrntPostHit>(
	tab: ConcrntSearchTab,
	opts: { q: string; sort: ConcrntSearchSort; limit: number; offset: number; ccid?: string; signal?: AbortSignal },
): Promise<{ hits: T[]; estimatedTotalHits: number } | null> {
	if (!hasConcrntConsent()) return null;
	const limit = Number.isFinite(opts.limit) ? Math.min(MAX_LIMIT, Math.max(1, Math.floor(opts.limit))) : 20;
	const offset = Number.isFinite(opts.offset) ? Math.max(0, Math.floor(opts.offset)) : 0;
	const params = new URLSearchParams();
	if (opts.sort === 'followee') {
		if (tab !== 'communities' || !opts.ccid || !/^[a-zA-Z0-9]{1,100}$/.test(opts.ccid)) return null;
		params.set('viewer', opts.ccid);
	} else {
		// in: は投稿にだけ効く。呼び出し側に任せず、ここでも落とす。
		const parsed = parseConcrntSearchQuery(opts.q);
		params.set('q', composeConcrntSearchQuery(parsed.filters, parsed.text, tab).slice(0, MAX_QUERY_LENGTH));
		if (opts.sort !== 'relevance') params.set('sort', opts.sort);
	}
	params.set('limit', String(limit));
	params.set('offset', String(offset));
	try {
		const signals = [AbortSignal.timeout(TIMEOUT_MS), ...(opts.signal ? [opts.signal] : [])];
		const response = await globalThis.fetch(`${CONCRNT_CRAWLER_URL}/api/v1/search/${tab}?${params}`, {
			credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal: AbortSignal.any(signals),
		});
		if (!response.ok) return null;
		const json = await readLimitedJson(response);
		if (json === undefined) return null;
		const body = record(json);
		if (!Array.isArray(body.hits)) return null;
		const parse = tab === 'communities' ? communityHit : tab === 'users' ? userHit : postHit;
		const hits = body.hits.slice(0, limit).flatMap(item => parse(item) ?? []) as T[];
		return { hits, estimatedTotalHits: Math.min(count(body.estimatedTotalHits) ?? hits.length, MAX_TOTAL_HITS) };
	} catch {
		return null;
	}
}

/** 答えを上限（CONCRNT_MAX_RESPONSE_BYTES）まで読んで JSON にする。超えたら読むのをやめて undefined。 */
async function readLimitedJson(response: Response): Promise<unknown> {
	const declared = Number(response.headers.get('content-length'));
	if (Number.isFinite(declared) && declared > CONCRNT_MAX_RESPONSE_BYTES) return undefined;
	if (!response.body) return undefined;
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let bytes = 0;
	try {
		while (true) {
			const part = await reader.read();
			if (part.done) break;
			bytes += part.value.byteLength;
			if (bytes > CONCRNT_MAX_RESPONSE_BYTES) return undefined;
			chunks.push(part.value);
		}
	} finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
	const buffer = new Uint8Array(bytes);
	let offset = 0;
	for (const chunk of chunks) {
		buffer.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return JSON.parse(new TextDecoder().decode(buffer));
}

/**
 * つないでいるコンカレのサーバーが mainnet か（world-app の `client.server.layer === 'concrnt-mainnet'` と同じ）。
 * クライアントは layer を非同期の getServer（接続時のキャッシュ）で返すので、答えも非同期。
 * cache-only なので、キャッシュに無い（読めない）ときは false になり、画面はサーバーごとの一覧へ進む。
 */
export async function isConcrntMainnet(service: ConcrntService): Promise<boolean> {
	try {
		return (await service.api.getServer(service.domain, { cache: 'cache-only' })).layer === 'concrnt-mainnet';
	} catch {
		return false;
	}
}
