/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { CDID, ServerOfflineError, ValidateSignature } from '@concrnt/client';
import { concrntOwnPostProfile } from './post-key.js';
import { normalizeConcrntServerInfo } from './server-info.js';
import { ConcrntProtocolError, isConcrntNotFound as isNotFound } from './protocol.js';
import type { ConcrntServerInfo } from './server-info.js';
import type { Api, Document, SignedDocument } from '@concrnt/client';
import type {
	ConcrntCommunity, ConcrntEmoji, ConcrntEmojiPackage, ConcrntKnownServer, ConcrntList, ConcrntListEntry, ConcrntMedia, ConcrntMessage, ConcrntNotification,
	ConcrntOperation, ConcrntPage, ConcrntPinnedList, ConcrntPostInput, ConcrntProfile, ConcrntProfileDetail, ConcrntPublishResult,
	ConcrntReactionEntry, ConcrntReactionUsers, ConcrntSignedDocument, ConcrntTimelineInfo, ConcrntUploadOptions, ConcrntUserProfile, ConcrntVisibility, ConcrntWriteStep,
} from './types.js';
import { i18n } from '@/i18n.js';
const serviceCopy = i18n.ts._hata._concrnt._service;
const serviceCopyX = i18n.tsx._hata._concrnt._service;

/**
 * world-app subscribes new accounts to this package (utils/emojiPackages.ts TWEMOJI_URL).
 * Hataskey の絵文字パックの板では外せない（公式アプリで外してあれば出さない）。
 */
export const CONCRNT_TWEMOJI_URL = 'https://gist.githubusercontent.com/totegamma/6e1a047f54960f6bb7b946064664d793/raw/twemoji.json';

// Wire schemas/paths follow world-app dcec14d7 and world-schemas dec286f6.
// The worldlib Client is deliberately not initialized: its list refresh can write records.
export const CONCRNT_SCHEMAS = {
	markdown: 'https://schema.concrnt.world/m/markdown.json',
	plain: 'https://schema.concrnt.world/m/plaintext.json',
	media: 'https://schema.concrnt.world/m/media.json',
	reply: 'https://schema.concrnt.world/m/reply.json',
	reroute: 'https://schema.concrnt.world/m/reroute.json',
	mfm: 'https://schema.concrnt.world/m/mfm.json',
	apNote: 'https://schema.concrnt.world/ap/note.json',
	atprotoRecord: 'https://schema.concrnt.world/atproto/record.json',
	pinnedLists: 'https://schema.concrnt.world/utils/pinnedLists.json',
	emojiPackage: 'https://schema.concrnt.world/s/emoji-package.json',
	reaction: 'https://schema.concrnt.world/a/reaction.json',
	like: 'https://schema.concrnt.world/a/like.json',
	replyAssociation: 'https://schema.concrnt.world/a/reply.json',
	rerouteAssociation: 'https://schema.concrnt.world/a/reroute.json',
	mention: 'https://schema.concrnt.world/a/mention.json',
	follow: 'https://schema.concrnt.world/ack/follow.json',
	profile: 'https://schema.concrnt.world/p/main.json',
	list: 'https://schema.concrnt.world/s/list.json',
	communityTimeline: 'https://schema.concrnt.world/t/community.json',
	apInboxTimeline: 'https://schema.concrnt.world/ap/inbox.json',
	reference: 'https://schema.concrnt.net/reference.json',
	delete: 'https://schema.concrnt.net/delete.json',
} as const;

/** 直そうとしたリストの文書が無い（ほかの端末や公式アプリで消えた）。何も書いていない。 */
export class ConcrntListGoneError extends Error {
	constructor() {
		super('List not found');
		this.name = 'ConcrntListGoneError';
	}
}

/** リストの文書（list.json）に書く欄。null はその欄を外す（直すときだけ）。 */
export interface ConcrntListChange {
	name?: string;
	iconURL?: string | null;
	description?: string | null;
}

type Value = Record<string, unknown>;
type WireDocument = Document<unknown>;
interface ConcrntTarget {
	key: string;
	document: WireDocument;
	domain: string;
	profile: string;
}

export interface ConcrntTimelineReadOptions {
	/** 読み終えた投稿を、TL の並びのまま、読めた分ずつ渡す。最後に返す items と同じものを同じ順で渡す。 */
	onItems?: (items: ConcrntMessage[]) => void;
}

export interface ConcrntServiceOptions {
	/** Must have separate transport, cache and in-flight requests, with no credentials. */
	anonymousApi?: Api;
	signal?: AbortSignal;
	/** Awaited before each write. Throwing prevents that write. */
	/** reopenSteps：送る前に断られた段・消す対象が残っていた段を prepared に戻す（storage の saveOperation と同じ）。 */
	onOperation?: (operation: ConcrntOperation, options?: { create?: boolean; claimStep?: ConcrntWriteStep['id']; reopenSteps?: ConcrntWriteStep['id'][] }) => Promise<void> | void;
	uploadFetch?: typeof fetch;
	publicFetch?: typeof fetch;
}

export interface ConcrntUploadTicket {
	uploadUrl: string;
	fileUrl: string;
	contentType: string;
	sha256: string;
	size: number;
}

function valueOf(value: unknown): Value {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Value : {};
}

function stringOf(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined;
}

function stringsOf(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function profileName(name: string): string {
	if (!name || name.length > 200 || /[/?#\\\s]/.test(name) || name === '.' || name === '..') {
		throw new Error(serviceCopy.invalidProfileId);
	}
	return name;
}

export function concrntProfileUri(ccid: string, profile: string): string {
	return `cckv://${ccid}/concrnt.world/profiles/${profileName(profile)}`;
}

/**
 * 同時投稿を待たせる前に決めておく投稿の鍵（ConcrntService.newPostKey と同じ作り方）。
 * コンカレのサーバーが落ちていてつなぎ（ConcrntService）が無い間も、待ちを記録するときに作れるよう関数にも置く。
 */
export function newConcrntPostKey(ccid: string, profile: string): string {
	return `${concrntProfileUri(ccid, profile)}/posts/${CDID.newFromString(`${crypto.randomUUID()}:`, new Date()).toString()}`;
}

export function concrntTimelineUri(ccid: string, profile: string, kind: 'home' | 'activity' | 'notify'): string {
	return `${concrntProfileUri(ccid, profile)}/${kind}-timeline`;
}

export function concrntWebUrl(uri: string): string {
	return `https://concrnt.world/post/${encodeURIComponent(uri)}`;
}

/** 公式アプリ（concrnt.world）のプロフィールの URL（world-app の webpath.ts の profilePath と同じ形。別名は使わない）。 */
export function concrntProfileWebUrl(ccid: string, profile = 'main'): string {
	return `https://concrnt.world/${encodeURIComponent(ccid)}${profile !== 'main' ? `/profile/${encodeURIComponent(profileName(profile))}` : ''}`;
}

function resourceUri(uri: string): URL {
	const parsed = new URL(uri);
	if (!['cckv:', 'ccfs:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) {
		throw new Error(serviceCopy.invalidResourceUri);
	}
	return parsed;
}

function publicHttps(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	try {
		const url = new URL(value);
		const host = url.hostname.toLowerCase();
		if (url.protocol !== 'https:' || url.username || url.password || !host.includes('.') || host.endsWith('.local') || host.endsWith('.localhost') || host.endsWith('.internal') || /^[\d.]+$/.test(host) || host.includes(':')) return undefined;
		return url.href;
	} catch {
		return undefined;
	}
}

/**
 * よそから来たサーバーの名前（entity の domain など）を、聞きに行く先にしてよいホスト名か確かめる。
 * パス・ユーザー・ポート・空白・IP・ドットの無い名前・内向きの名前ははじく。
 */
export function safeConcrntHost(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const host = value.toLowerCase();
	if (host.length > 253 || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host)) return undefined;
	if (/^[\d.]+$/.test(host) || host.endsWith('.local') || host.endsWith('.localhost') || host.endsWith('.internal')) return undefined;
	return host;
}

function parseSigned(sd: SignedDocument): WireDocument {
	const parsed: unknown = JSON.parse(sd.document);
	const document = valueOf(parsed);
	if (typeof document.author !== 'string' || typeof document.schema !== 'string' || typeof document.kind !== 'string') throw new Error(serviceCopy.invalidDocument);
	return parsed as WireDocument;
}

function restricted(document: WireDocument): boolean {
	return document.policy?.entries?.some(entry => /(?:restrict|private|readers)/i.test(entry.url)) ?? false;
}

/** Known document policy shapes only; this does not evaluate server globals or future changes. */
function permitsPublicObservation(document: WireDocument): boolean {
	if (document.policy === undefined) return true;
	const policy = valueOf(document.policy);
	if (!Array.isArray(policy.entries) || Object.keys(policy).some(key => key !== 'entries')) return false;
	// world-policies e8b662f8: write-public/allow-writers emit only record:create.
	return policy.entries.every(raw => {
		const entry = valueOf(raw);
		if (Object.keys(entry).some(key => !['url', 'params', 'defaults'].includes(key))) return false;
		if (Object.keys(valueOf(entry.defaults)).some(action => action !== 'record:create')) return false;
		if (entry.url === 'https://policy.concrnt.world/t/write-public.json' || entry.url === 'https://policy.concrnt.world/t/allow-writers.json') return true;
		return entry.url === 'https://policy.concrnt.world/t/inline-read-write.json' && valueOf(entry.params).isReadPublic === true;
	});
}

function visibilityOf(document: WireDocument): ConcrntVisibility {
	return restricted(document) ? 'restricted' : 'unknown';
}

function profileOf(author: string, document: WireDocument): string {
	const prefix = `cckv://${author}/concrnt.world/profiles/`;
	const key = document.key;
	if (key?.startsWith(prefix)) return key.slice(prefix.length).split('/')[0] || 'main';
	const uri = stringOf(valueOf(document.value).profileURI);
	if (uri?.startsWith(prefix) && !uri.slice(prefix.length).includes('/')) return uri.slice(prefix.length) || 'main';
	return 'main';
}

function stable(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
	if (value !== null && typeof value === 'object') {
		return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(',')}}`;
	}
	return JSON.stringify(value) ?? 'null';
}

function sameDocument(actual: WireDocument, expected: string): boolean {
	return stable(JSON.parse(JSON.stringify(actual))) === stable(JSON.parse(expected));
}

function errorMessage(error: unknown): string {
	// Transport errors may include response bodies or URLs. Do not persist them in the journal.
	return error instanceof DOMException && error.name === 'AbortError'
		? serviceCopy.interrupted
		: serviceCopy.incomplete;
}

function iso(value: unknown): string {
	const date = new Date(value as string);
	if (!Number.isFinite(date.getTime())) throw new Error(serviceCopy.invalidDate);
	return date.toISOString();
}

const PROFILE_TTL = 5 * 60_000;
const READ_CONCURRENCY = 6;

/** Rate limits, gateway errors and dropped connections, never 4xx answers about a specific resource. */
function transient(error: unknown): boolean {
	const detail = error as { code?: unknown; status?: unknown; name?: unknown };
	if (detail?.name === 'AbortError') return false;
	if (detail?.code !== 'network') return false;
	return typeof detail.status !== 'number' || detail.status === 429 || detail.status >= 500;
}

/** プロフィールのページの TL を 1 度に読む件数。 */
const USER_TIMELINE_LIMIT = 20;
/** 「フォローされています」を探すために、自分あての ack をたどるページの上限（100 件ずつ）。 */
const FOLLOWERS_PAGE_LIMIT = 20;
/** 「フォローされています」を読む全体の上限と、覚えておく長さ。 */
const FOLLOWS_YOU_TIMEOUT_MS = 15_000;
const FOLLOWS_YOU_CACHE_MS = 5 * 60_000;

/** 投稿の詳細のタブ（返信・リルート・リアクション）を 1 度に読む件数。 */
const ASSOCIATION_PAGE_LIMIT = 20;
/** サブキーの文書の schema（protocol.ts の SUBKEY_SCHEMA と同じ）。 */
const SUBKEY_SCHEMA = 'https://schema.concrnt.net/subkey.json';

/** 署名の形（r・s・v の 130 桁の 16 進）。ValidateSignature に渡す前に確かめる（形の違う字で例外にしない）。 */
function signatureOk(document: string, signature: unknown, keyId: string): boolean {
	if (typeof signature !== 'string' || !/^[0-9a-f]{130}$/i.test(signature)) return false;
	try { return ValidateSignature(document, signature, keyId); } catch { return false; }
}

/** The realtime fallback reads the same head size as the first CTL page. */
const RECENT_TIMELINE_LIMIT = 40;
/** 旗鯖fork: リストを消す前に範囲を読む 1 頁の件数と、読む頁の上限（50 頁 = 5000 件。超えたら消さない）。 */
const LIST_SCAN_PAGE_SIZE = 100;
const LIST_SCAN_PAGES = 50;

/** Reads only: one delayed retry for a transient failure. Writes are never retried here. */
/**
 * 書かれずに断られたか。ConcrntApi（protocol.ts）が送る前の検査で投げる invalid-input・auth と、サーバーの 401・403（auth）・400。
 * 401・403 は届いても効いていないので、送り直して害は無い（裁定 32）。400 は、コンカレのサーバーの commit が文書を読めない・
 * 検証の誤り（createdAt が 7 日より古いなど）のときに、何も書かずに返す答え（裁定 P18）。ほかの 4xx は、書いたか分からないので含めない。
 */
function refusedBeforeSending(error: unknown): boolean {
	if (!(error instanceof ConcrntProtocolError)) return false;
	return error.code === 'invalid-input' || error.code === 'auth' || (error.code === 'network' && error.status === 400);
}

/**
 * コンカレのサーバーにつながらなかった失敗か（同時投稿・写しの削除を待たせて送り直す印）。
 * ServerOfflineError（@concrnt/client 2.0.6 にある）・fetch の失敗（ConcrntProtocolError の cause が unreachable。素の TypeError は書く側の誤りかもしれないので含めない）・5xx。時間切れ（cause が timeout）や結果不明は含めない（送ったか分からないので）。
 */
export function isConcrntOffline(error: unknown): boolean {
	if (error instanceof ServerOfflineError) return true;
	// 答えが来る前の fetch の失敗は unreachable、こちらの時間切れは timeout（送ったか分からないので待たせない）。
	if (error instanceof ConcrntProtocolError) return error.cause === 'unreachable' || (error.status !== undefined && error.status >= 500 && error.status < 600);
	const status = (error as { status?: unknown } | null)?.status;
	return typeof status === 'number' && status >= 500 && status < 600;
}

async function readWithRetry<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (!transient(error)) throw error;
		await new Promise(resolve => globalThis.setTimeout(resolve, 400));
		return work();
	}
}

/**
 * 読めなかった投稿の数（「N 件の投稿を取得できませんでした」）。消えた投稿（resolve の 404。isConcrntNotFound）は数えずに黙って飛ばす。
 * それ以外の失敗（権限・通信など）は数える（V1）。
 */
function countUnavailable(results: PromiseSettledResult<unknown>[]): number {
	return results.filter(result => result.status === 'rejected' && !isNotFound(result.reason)).length;
}

/** Bounded parallelism so one timeline page does not open hundreds of requests at once. */
async function settleLimited<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>, onSettled?: (results: (PromiseSettledResult<R> | undefined)[]) => void): Promise<PromiseSettledResult<R>[]> {
	const results: PromiseSettledResult<R>[] = new Array(items.length);
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const index = next++;
			try { results[index] = { status: 'fulfilled', value: await work(items[index]) }; } catch (reason) { results[index] = { status: 'rejected', reason }; }
			onSettled?.(results);
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
	return results;
}

/**
 * 読んだ文書の本当の uri。TL の項目（参照の record）の鍵を読むと、サーバーは本当の投稿への転送で答え、投稿の文書が返る。
 * 頼んだ cckv と違う鍵の文書が返ったら、その鍵を投稿の uri にする（返信・リアクション・リルート・詳細が参照の項目に付かないように。裁定 38）。
 * 鍵の無い文書・ccfs で頼んだときは、頼んだ uri のまま（ConcrntApi.getDocument は cckv を落とすので、鍵が無ければ見分けられない）。
 */
function actualMessageUri(requested: string, document: WireDocument): string {
	if (!requested.startsWith('cckv://') || typeof document.key !== 'string' || document.key === requested) return requested;
	resourceUri(document.key);
	return document.key;
}

/** Pure conversion. Unsupported schemas stay unsupported; they are never rewritten as public posts. */
export function normalizeConcrntMessage(uri: string, document: WireDocument): ConcrntMessage {
	resourceUri(uri);
	const value = valueOf(document.value);
	const kinds: Record<string, ConcrntMessage['kind']> = {
		[CONCRNT_SCHEMAS.plain]: 'plain', [CONCRNT_SCHEMAS.markdown]: 'markdown',
		[CONCRNT_SCHEMAS.media]: 'media', [CONCRNT_SCHEMAS.reply]: 'reply', [CONCRNT_SCHEMAS.reroute]: 'reroute',
		[CONCRNT_SCHEMAS.mfm]: 'mfm', [CONCRNT_SCHEMAS.apNote]: 'ap', [CONCRNT_SCHEMAS.atprotoRecord]: 'atproto',
	};
	let kind = kinds[document.schema] ?? 'unsupported';
	// 外の投稿は、指す先がそろっているときだけ読む。足りなければ未対応のまま。
	let external: ConcrntMessage['external'];
	if (kind === 'ap') {
		const noteUrl = publicHttps(value.noteURL);
		if (noteUrl) external = { origin: 'ap', noteUrl, actorUrl: publicHttps(value.actorURL) };
		else kind = 'unsupported';
	} else if (kind === 'atproto') {
		const did = stringOf(value.did);
		const atUri = stringOf(value.atUri);
		if (did && atUri?.startsWith('at://')) external = { origin: 'bluesky', did, atUri, cid: stringOf(value.cid) };
		else kind = 'unsupported';
	}
	const flag = kind === 'mfm' && typeof value.flag === 'string' && value.flag.trim() !== '' ? value.flag : undefined;
	const media = Array.isArray(value.medias) ? value.medias.flatMap(item => {
		const file = valueOf(item);
		const url = publicHttps(file.mediaURL);
		const type = stringOf(file.mediaType);
		return url && type ? [{ url, type, thumbnailUrl: publicHttps(file.thumbnailURL), alt: stringOf(file.altText), flag: stringOf(file.flag), blurhash: stringOf(file.blurhash) }] : [];
	}) : [];
	const emojis: ConcrntMessage['emojis'] = {};
	for (const [name, definition] of Object.entries(valueOf(value.emojis))) {
		if (!/^[a-zA-Z0-9_]+$/.test(name)) continue;
		const emoji = valueOf(definition);
		emojis[name] = { imageURL: publicHttps(emoji.imageURL), animURL: publicHttps(emoji.animURL) };
	}
	return {
		uri, key: document.key, schema: document.schema, kind, author: document.author,
		// The CCID is an identifier, not a name. The UI supplies a fallback label.
		authorName: '', authorProfile: profileOf(document.author, document), createdAt: iso(document.createdAt),
		body: kind === 'unsupported' || kind === 'reroute' || kind === 'ap' || kind === 'atproto' ? '' : stringOf(value.body) ?? '', emojis, media, flag, external,
		targetUri: stringOf(value.targetURI), distributes: stringsOf(document.distributes), visibility: visibilityOf(document),
		reactions: [], associationCounts: {}, webUrl: concrntWebUrl(document.key ?? uri),
	};
}

const KNOWN_SERVERS_LIMIT = 50;
const KNOWN_SERVERS_CONCURRENCY = 4;
const KNOWN_SERVER_PROBE_MS = 5000;

export class ConcrntService {
	private readonly uploadTickets = new WeakMap<ConcrntUploadTicket, { file: File; snapshot: string }>();
	private readonly executing = new Set<string>();
	private readonly profileCache = new Map<string, { at: number; promise: Promise<ConcrntProfile> }>();
	private readonly timelineCache = new Map<string, Promise<ConcrntTimelineInfo>>();
	/** 「フォローされています」の答え。この接続（ConcrntService）の間だけ、FOLLOWS_YOU_CACHE_MS 覚える。 */
	private readonly followsYouCache = new Map<string, { at: number; promise: Promise<boolean> }>();

	constructor(readonly api: Api, readonly ccid: string, readonly domain: string, private readonly options: ConcrntServiceOptions = {}) {
		if (options.anonymousApi === api || (options.anonymousApi && options.anonymousApi.cache === api.cache)) {
			throw new Error(serviceCopy.anonymousNeedsClient);
		}
	}

	private check(signal?: AbortSignal): void {
		this.options.signal?.throwIfAborted();
		signal?.throwIfAborted();
	}

	/** Display metadata uses only the descriptor already verified during connection. */
	async getServerInfo(): Promise<ConcrntServerInfo> {
		this.check();
		let info = normalizeConcrntServerInfo(this.domain, undefined);
		try {
			const server = await this.api.getServer(this.domain, { cache: 'cache-only' });
			if (server.domain === this.domain) info = normalizeConcrntServerInfo(this.domain, server.meta);
		} catch { /* Optional display data must not make a working connection fail. */ }
		this.check();
		return info;
	}

	/**
	 * Display profiles are shared by every post of the same author. They are cached briefly per connection
	 * (this service is discarded on reconnect) so a timeline page does not refetch the same profile dozens of times.
	 * `hint` is the server where the author was seen; the home server may not know remote reactors yet.
	 */
	private profile(author: string, name: string, hint?: string): Promise<ConcrntProfile> {
		const key = `${author}/${name}`;
		const cached = this.profileCache.get(key);
		if (cached && Date.now() - cached.at < PROFILE_TTL) return cached.promise;
		const uri = concrntProfileUri(author, name);
		const promise = (async () => {
			this.check();
			let document: WireDocument;
			// world-app resolves users without a hint first; the hint only helps when the home server does not know them.
			try {
				document = await this.readDocument(uri);
			} catch (error) {
				if (!hint || hint === this.domain) throw error;
				document = await this.readDocument(uri, hint);
			}
			this.check();
			const value = valueOf(document.value);
			return { id: name, uri, name: stringOf(value.username) ?? '', avatarUrl: publicHttps(value.avatar), bannerUrl: publicHttps(value.banner), description: stringOf(value.description), visibility: visibilityOf(document) };
		})();
		this.profileCache.set(key, { at: Date.now(), promise });
		promise.catch(() => { if (this.profileCache.get(key)?.promise === promise) this.profileCache.delete(key); });
		return promise;
	}

	/**
	 * Display reads. Another server may refuse this connection's token (401/403) for data that is public anyway;
	 * like world-app, which drops the auth header when it cannot use it, retry once without credentials.
	 * Only the separate anonymous client is used for that, so no authenticated cache is shared.
	 */
	private async readDocument(uri: string, hint?: string): Promise<WireDocument> {
		try {
			return await readWithRetry(() => this.api.getDocument<unknown>(uri, hint, { cache: 'no-cache' }));
		} catch (error) {
			const anonymous = this.options.anonymousApi;
			if (!anonymous || (error as { name?: unknown })?.name === 'AbortError') throw error;
			this.check();
			try {
				return await readWithRetry(() => anonymous.getDocument<unknown>(uri, hint, { cache: 'no-cache', auth: 'no-auth' }));
			} catch {
				throw error;
			}
		}
	}

	/** Same fallback as readDocument for other public reads (counts, reaction lists). */
	private async publicRead<T>(work: (api: Api) => Promise<T>): Promise<T> {
		try {
			return await readWithRetry(() => work(this.api));
		} catch (error) {
			const anonymous = this.options.anonymousApi;
			if (!anonymous || (error as { name?: unknown })?.name === 'AbortError') throw error;
			this.check();
			try { return await readWithRetry(() => work(anonymous)); } catch { throw error; }
		}
	}

	private async domainOf(uri: string): Promise<string | undefined> {
		try { return await this.api.resolveDomain(resourceUri(uri).hostname); } catch { return undefined; }
	}

	/** Read-only display data for another user's subprofile. */
	async getUserProfile(ccid: string, profile = 'main'): Promise<ConcrntUserProfile> {
		if (!/^[a-zA-Z0-9]{1,100}$/.test(ccid)) throw new Error(serviceCopy.invalidUserId);
		return { ...await this.profile(ccid, profileName(profile)), ccid };
	}

	/**
	 * プロフィールのページの中身。プロフィールの文書が読めなければ投げる。
	 * ほかの欄（リンク・数・プロフィールの一覧）は読めなくてもページを止めない。数だけは、読めないとき null にする。
	 * 置き場は world-app と同じ：数は相手のサーバーの acknowledge-counts（from・to を別々に）。何も書かない。
	 * 「フォローされています」は遅いことがあるので、ここでは読まない（getFollowsYou）。
	 */
	async getProfileDetail(ccid: string, profile = 'main'): Promise<ConcrntProfileDetail> {
		const base = await this.getUserProfile(ccid, profile);
		const entity = await this.api.getEntity(ccid).catch(() => null);
		this.check();
		const entityValue = valueOf(entity?.value);
		// 数とプロフィールの一覧はこのサーバーへ聞きに行くので、ホスト名として確かめてから使う。はじいたら数は null。
		const domain = safeConcrntHost(entityValue.domain);
		const alias = stringOf(entityValue.alias)?.slice(0, 253) || undefined;
		let startedAt: string | undefined;
		try { startedAt = entity ? iso(entity.createdAt) : undefined; } catch { startedAt = undefined; }
		const [links, followingCount, followersCount, profiles] = await Promise.all([
			this.profileLinks(ccid, base.id),
			domain ? this.followAckCount(domain, { from: ccid }) : null,
			domain ? this.followAckCount(domain, { to: ccid }) : null,
			this.userProfiles(ccid, domain).catch(() => [] as { id: string; name: string }[]),
		]);
		this.check();
		return {
			...base, links, followingCount, followersCount,
			...(startedAt ? { startedAt } : {}), ...(alias ? { alias } : {}), ...(domain ? { domain } : {}),
			profiles: profiles.some(item => item.id === base.id) ? profiles : [...profiles, { id: base.id, name: base.name }],
			webUrl: concrntProfileWebUrl(ccid, base.id),
		};
	}

	/** p/links.json の links。https の URL だけを残す。読めないときは空。 */
	private async profileLinks(ccid: string, profile: string): Promise<{ title: string; url: string }[]> {
		try {
			const document = await this.readDocument(`${concrntProfileUri(ccid, profile)}/links`);
			const links = valueOf(document.value).links;
			if (!Array.isArray(links)) return [];
			return links.slice(0, 50).flatMap(raw => {
				const link = valueOf(raw);
				const url = publicHttps(link.url);
				if (!url) return [];
				const parsed = new URL(url);
				const fallback = `${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
				return [{ title: stringOf(link.title)?.trim().slice(0, 100) || fallback, url }];
			}).slice(0, 20);
		} catch {
			return [];
		}
	}

	/** follow の ack の数。答えが読めない・形が違うときは null。読めて欄が無いときは 0（world-app と同じ）。 */
	private async followAckCount(domain: string, args: { from: string } | { to: string }): Promise<number | null> {
		try {
			const counts: unknown = await readWithRetry(() => this.api.requestConcrntApi<unknown>(domain, 'net.concrnt.core.acknowledge-counts', args));
			if (counts === null || typeof counts !== 'object' || Array.isArray(counts)) return null;
			const count = (counts as Value)[CONCRNT_SCHEMAS.follow];
			if (count === undefined) return 0;
			return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null;
		} catch {
			return null;
		}
	}

	/**
	 * 「フォローされています」の札を出すか。自分のサーバーの自分あての follow の ack を順にたどるので遅いことがあり、
	 * プロフィールの詳細とは別に読む（ページは詳細を先に出し、これが来たら札を足す）。
	 * 全体で FOLLOWS_YOU_TIMEOUT_MS を超えた・2,000 件（100 件×FOLLOWERS_PAGE_LIMIT）で尽きた・読めなかったときは false（札を出さない）。
	 * 答えはこの接続の間だけ 5 分覚える。上限を超えた・読めなかったときは、次に開いたときに読み直せるよう覚えない。
	 */
	getFollowsYou(ccid: string): Promise<boolean> {
		if (!/^[a-zA-Z0-9]{1,100}$/.test(ccid) || ccid === this.ccid) return Promise.resolve(false);
		const cached = this.followsYouCache.get(ccid);
		if (cached && Date.now() - cached.at < FOLLOWS_YOU_CACHE_MS) return cached.promise;
		const deadline = Date.now() + FOLLOWS_YOU_TIMEOUT_MS;
		let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
		const timeout = new Promise<'unknown'>(resolve => { timer = globalThis.setTimeout(() => resolve('unknown'), FOLLOWS_YOU_TIMEOUT_MS); });
		const entry = { at: Date.now(), promise: Promise.resolve(false) };
		entry.promise = Promise.race([this.followsMe(ccid, deadline), timeout]).then(result => {
			globalThis.clearTimeout(timer);
			if (result !== 'unknown') return result;
			if (this.followsYouCache.get(ccid) === entry) this.followsYouCache.delete(ccid);
			return false;
		});
		this.followsYouCache.set(ccid, entry);
		return entry.promise;
	}

	/** 自分あての follow の ack に、相手が書いたものがあるか。読めない・時間切れは 'unknown'。2,000 件で尽きたら false。 */
	private async followsMe(ccid: string, deadline: number): Promise<boolean | 'unknown'> {
		let cursor: string | undefined;
		try {
			for (let count = 0; count < FOLLOWERS_PAGE_LIMIT; count++) {
				this.check();
				if (Date.now() >= deadline) return 'unknown';
				const page = valueOf(await readWithRetry(() => this.api.requestConcrntApi<unknown>(this.domain, 'net.concrnt.core.acknowledges', {
					to: this.ccid, schema: CONCRNT_SCHEMAS.follow, limit: '100', ...(cursor ? { until: cursor } : {}),
				})));
				const items = Array.isArray(page.items) ? page.items as SignedDocument[] : [];
				for (const sd of items) {
					let document: WireDocument;
					try { document = parseSigned(sd); } catch { continue; }
					if (document.author === ccid && document.schema === CONCRNT_SCHEMAS.follow) return true;
				}
				const next = stringOf(page.next);
				if (!next || next === cursor) return false;
				cursor = next;
			}
		} catch {
			// 飾りだけなので、読めなければ出さない。
			return 'unknown';
		}
		return false;
	}

	/** その人のプロフィールの一覧（main を先に）。 */
	private async userProfiles(ccid: string, domain?: string): Promise<{ id: string; name: string }[]> {
		const parent = `cckv://${ccid}/concrnt.world/profiles`;
		const docs = await this.publicRead(api => api.queryAll({ parent, schema: CONCRNT_SCHEMAS.profile }, domain, { cache: 'no-cache' }));
		this.check();
		const prefix = `${parent}/`;
		return docs.flatMap(sd => {
			let doc: WireDocument;
			try { doc = parseSigned(sd); } catch { return []; }
			const key = doc.key ?? sd.cckv;
			if (!key?.startsWith(prefix) || key.slice(prefix.length).includes('/') || doc.author !== ccid) return [];
			return [{ id: key.slice(prefix.length), name: (stringOf(valueOf(doc.value).username) ?? '').slice(0, 100) }];
		}).sort((a, b) => a.id === 'main' ? -1 : b.id === 'main' ? 1 : a.id.localeCompare(b.id)).slice(0, 50);
	}

	/**
	 * その人の TL（world-app の Profile と同じ置き場）。投稿・メディアは home-timeline、アクティビティは activity-timeline の下を新しい順に読む。
	 * メディアは画像の型で絞り、画像の無いものは出さない。アクティビティの返信・リルートの関連は、その投稿を出す（ほかの関連は飛ばす）。
	 */
	async getUserTimeline(ccid: string, profile: string, kind: 'posts' | 'media' | 'activity', cursor?: string): Promise<ConcrntPage<ConcrntMessage>> {
		this.check();
		if (!/^[a-zA-Z0-9]{1,100}$/.test(ccid)) throw new Error(serviceCopy.invalidUserId);
		const prefix = `${concrntTimelineUri(ccid, profileName(profile), kind === 'activity' ? 'activity' : 'home')}/`;
		const page = await this.publicRead(api => api.query({
			prefix, limit: USER_TIMELINE_LIMIT, ...(kind === 'media' ? { schema: CONCRNT_SCHEMAS.media } : {}), ...(cursor ? { until: cursor } : {}),
		}));
		this.check();
		const hrefs = (Array.isArray(page.items) ? page.items : []).flatMap(sd => {
			let document: WireDocument;
			try { document = parseSigned(sd); } catch { return []; }
			if (document.schema === CONCRNT_SCHEMAS.reference) {
				const href = stringOf(valueOf(document.value).href);
				return href ? [href] : [];
			}
			if (document.associate) {
				const target = stringOf(valueOf(document.value).targetURI);
				return (document.schema === CONCRNT_SCHEMAS.replyAssociation || document.schema === CONCRNT_SCHEMAS.rerouteAssociation) && target ? [target] : [];
			}
			const uri = document.key ?? sd.cckv ?? sd.ccfs;
			return uri ? [uri] : [];
		});
		const resolved = await settleLimited([...new Set(hrefs)], READ_CONCURRENCY, uri => this.getMessage(uri));
		this.check();
		const items = resolved.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
			.filter(message => kind !== 'media' || message.media.length > 0);
		return {
			items,
			unavailable: countUnavailable(resolved),
			next: page.next && page.next !== cursor ? page.next : null,
		};
	}

	/** Up to `limit` reactors for one emoji image, newest first. */
	async getReactionUsers(message: string, imageUrl: string, limit = 10): Promise<ConcrntReactionUsers> {
		this.check();
		resourceUri(message);
		if (!publicHttps(imageUrl)) throw new Error(serviceCopy.invalidReactionImage);
		const hint = await this.domainOf(message);
		const page = await this.publicRead(api => api.getAssociations(message, { schema: CONCRNT_SCHEMAS.reaction, variant: imageUrl, limit: Math.max(1, Math.min(50, limit)) }, hint));
		this.check();
		let shortcode = '';
		const authors = new Map<string, { profile: string; override: Value }>();
		for (const sd of page.items ?? []) {
			let doc: WireDocument;
			try { doc = parseSigned(sd); } catch { continue; }
			const value = valueOf(doc.value);
			if (doc.schema !== CONCRNT_SCHEMAS.reaction || doc.associate !== message || value.imageUrl !== imageUrl) continue;
			shortcode ||= stringOf(value.shortcode) ?? '';
			if (!authors.has(doc.author)) authors.set(doc.author, { profile: profileOf(doc.author, doc), override: valueOf(value.profileOverride) });
		}
		// As world-app's Association.loadAuthorProfile: the reactor's profile, then any profileOverride on the reaction.
		const users = await Promise.all([...authors].map(async ([ccid, { profile, override }]) => {
			const found = await this.profile(ccid, profile, hint).catch(() => null);
			return { ccid, profile, name: stringOf(override.username) || (found?.name ?? ''), avatarUrl: publicHttps(override.avatar) ?? found?.avatarUrl };
		}));
		this.check();
		return { shortcode, users };
	}

	private async excerpt(uri: string | undefined): Promise<string | undefined> {
		if (!uri) return undefined;
		try {
			resourceUri(uri);
			const document = await this.readDocument(uri);
			// 畳んである投稿は通知にも本文を出さない。投稿のカード（content.ts の concrntCwOf）と同じ決まりで flag を見る。
			const { flag } = normalizeConcrntMessage(uri, document);
			if (flag) return flag === 'sensitive' ? i18n.ts.sensitive : flag.replace(/\s+/g, ' ').trim().slice(0, 140);
			const body = stringOf(valueOf(document.value).body);
			return body ? body.replace(/!\[[^\]\n]*\]\([^)\s]+\)/g, '').replace(/\s+/g, ' ').trim().slice(0, 140) || undefined : undefined;
		} catch { return undefined; }
	}

	/**
	 * 投稿の関連の一覧（設計書 6.5 のタブ）。@concrnt/client の Api.getAssociations（net.concrnt.core.associations）を新しい順に読む。
	 * 返信・リルートは関連の targetURI が指す投稿を読んで返す。リアクションは、だれがどの絵文字で反応したかを返す。
	 * uri は関連の associate（投稿の cckv の鍵）。何も書かない。
	 */
	async getAssociations(uri: string, kind: 'reply' | 'reroute', cursor?: string): Promise<ConcrntPage<ConcrntMessage>>;
	async getAssociations(uri: string, kind: 'reaction', cursor?: string): Promise<ConcrntPage<ConcrntReactionEntry>>;
	async getAssociations(uri: string, kind: 'reply' | 'reroute' | 'reaction', cursor?: string): Promise<ConcrntPage<ConcrntMessage> | ConcrntPage<ConcrntReactionEntry>> {
		this.check();
		resourceUri(uri);
		const schema = kind === 'reply' ? CONCRNT_SCHEMAS.replyAssociation : kind === 'reroute' ? CONCRNT_SCHEMAS.rerouteAssociation : CONCRNT_SCHEMAS.reaction;
		const hint = await this.domainOf(uri);
		const page = await this.publicRead(api => api.getAssociations(uri, { schema, limit: ASSOCIATION_PAGE_LIMIT, ...(cursor ? { until: cursor } : {}) }, hint));
		this.check();
		const next = page.next && page.next !== cursor ? page.next : null;
		const documents = (Array.isArray(page.items) ? page.items : []).flatMap(sd => {
			let document: WireDocument;
			try { document = parseSigned(sd); } catch { return []; }
			return document.schema === schema && document.associate === uri ? [{ sd, document }] : [];
		});
		if (kind === 'reaction') {
			const items = await Promise.all(documents.flatMap(({ sd, document }) => {
				const value = valueOf(document.value);
				const imageUrl = publicHttps(value.imageUrl);
				if (!imageUrl) return [];
				let createdAt: string;
				try { createdAt = iso(document.createdAt); } catch { return []; }
				const profile = profileOf(document.author, document);
				const override = valueOf(value.profileOverride);
				return [(async (): Promise<ConcrntReactionEntry> => {
					const found = await this.profile(document.author, profile, hint).catch(() => null);
					return {
						uri: sd.ccfs || sd.cckv, ccid: document.author, profile, imageUrl, shortcode: stringOf(value.shortcode) ?? '',
						name: stringOf(override.username) || (found?.name ?? ''), avatarUrl: publicHttps(override.avatar) ?? found?.avatarUrl,
						createdAt,
					};
				})()];
			}));
			this.check();
			return { items, next, unavailable: 0 };
		}
		const targets = [...new Set(documents.flatMap(({ document }) => {
			const target = stringOf(valueOf(document.value).targetURI);
			return target ? [target] : [];
		}))];
		const resolved = await settleLimited(targets, READ_CONCURRENCY, target => this.getMessage(target));
		this.check();
		return {
			items: resolved.flatMap(result => result.status === 'fulfilled' ? [result.value] : []),
			unavailable: countUnavailable(resolved),
			next,
		};
	}

	/** 署名つきの文書をそのまま読む（getDocument は署名を落とすので、getResource を使う）。読めないときは同じく名無しで読み直す。 */
	private async readSigned(uri: string, hint?: string): Promise<SignedDocument> {
		const read = async (api: Api, auth?: 'no-auth'): Promise<SignedDocument> => {
			const sd = await readWithRetry(() => api.getResource<SignedDocument>(uri, hint, { cache: 'no-cache', ...(auth ? { auth } : {}) }));
			if (!sd || typeof sd.document !== 'string' || !sd.proof) throw new Error(serviceCopy.invalidDocument);
			return sd;
		};
		try {
			return await read(this.api);
		} catch (error) {
			const anonymous = this.options.anonymousApi;
			if (!anonymous || (error as { name?: unknown })?.name === 'AbortError') throw error;
			this.check();
			try { return await read(anonymous, 'no-auth'); } catch { throw error; }
		}
	}

	/**
	 * 元の文書と署名を確かめた結果（設計書 6.5 の「詳細」の窓）。署名は @concrnt/client の ValidateSignature で確かめる。
	 * - 主鍵（concrnt-ecrecover-direct）：書き手の CCID の鍵で署名されているか。
	 * - サブキー（concrnt-ecrecover-subkey）：proof.key（cckv://<書き手>/keys/<ckid>）の鍵で署名されているかに加え、
	 *   その鍵の文書が書き手の主鍵で署名され、同じ ckid を持つか（本人の鍵としてひも付いているか）。鍵の文書を読めなければ unverifiable。
	 * - それ以外の形は unknown（正しいとはみなさない）。
	 * 文書が読めない・形が違うときは投げる。何も書かない。
	 */
	async getSignedDocument(uri: string): Promise<ConcrntSignedDocument> {
		this.check();
		const parsedUri = resourceUri(uri);
		const sd = await this.readSigned(uri);
		this.check();
		const document = parseSigned(sd);
		const parsed: unknown = JSON.parse(sd.document);
		const json = JSON.stringify({ cckv: sd.cckv, ccfs: sd.ccfs, document: parsed, proof: sd.proof }, null, 2);
		// URI と文書が合うか。持ち主（ホスト）は書き手の CCID で、cckv なら文書の key が URI と同じこと。
		// 相手のサーバーが別の人・同じ人の別の文書を返しても、署名が正しいだけで「正しい」とは出さない。
		// ccfs の cdid が中身の hash に合うかは見ない（cdid の作り方がサーバーの側にあり、@concrnt/client からは確かめられない）。
		const uriMatches = parsedUri.hostname === document.author.toLowerCase() && (parsedUri.protocol !== 'cckv:' || document.key === uri);
		const base = { json, author: document.author, schema: document.schema, ...(uriMatches ? {} : { uriMismatch: true as const }) };
		const proof = valueOf(sd.proof);
		if (proof.type === 'concrnt-ecrecover-direct') {
			const valid = uriMatches && signatureOk(sd.document, proof.signature, document.author);
			return { ...base, signer: 'master', valid, status: valid ? 'valid' : 'invalid' };
		}
		if (proof.type === 'concrnt-ecrecover-subkey') {
			const key = stringOf(proof.key) ?? '';
			const match = /^cckv:\/\/([a-z0-9]{1,100})\/keys\/(cck[a-z0-9]{1,100})$/.exec(key);
			const keyId = match?.[2];
			if (!match || !keyId || match[1] !== document.author || !uriMatches || !signatureOk(sd.document, proof.signature, keyId)) {
				return { ...base, signer: 'subkey', ...(keyId ? { keyId } : {}), valid: false, status: 'invalid' };
			}
			let keySigned: SignedDocument;
			try {
				keySigned = await this.readSigned(key, await this.domainOf(uri));
			} catch (error) {
				if ((error as { name?: unknown })?.name === 'AbortError') throw error;
				return { ...base, signer: 'subkey', keyId, valid: false, status: 'unverifiable' };
			}
			this.check();
			let linked = false;
			try {
				const keyDocument = parseSigned(keySigned);
				const keyProof = valueOf(keySigned.proof);
				linked = keyDocument.author === document.author && keyDocument.kind === 'record' && keyDocument.schema === SUBKEY_SCHEMA
					&& (keyDocument.key === undefined || keyDocument.key === key) && valueOf(keyDocument.value).ckid === keyId
					&& keyProof.type === 'concrnt-ecrecover-direct' && signatureOk(keySigned.document, keyProof.signature, document.author);
			} catch { linked = false; }
			return { ...base, signer: 'subkey', keyId, valid: linked, status: linked ? 'valid' : 'invalid' };
		}
		return { ...base, signer: 'unknown', valid: false, status: 'invalid' };
	}

	async getProfiles(): Promise<ConcrntProfile[]> {
		this.check();
		const docs = await this.api.queryAll({ parent: `cckv://${this.ccid}/concrnt.world/profiles`, schema: CONCRNT_SCHEMAS.profile }, this.domain, { cache: 'no-cache' });
		this.check();
		const prefix = `cckv://${this.ccid}/concrnt.world/profiles/`;
		return docs.flatMap(sd => {
			const doc = parseSigned(sd);
			const key = doc.key ?? sd.cckv;
			if (!key.startsWith(prefix) || key.slice(prefix.length).includes('/') || doc.author !== this.ccid) return [];
			const value = valueOf(doc.value);
			return [{ id: key.slice(prefix.length), uri: key, name: stringOf(value.username) ?? '', avatarUrl: publicHttps(value.avatar), description: stringOf(value.description), visibility: visibilityOf(doc) }];
		}).sort((a, b) => a.id === 'main' ? -1 : b.id === 'main' ? 1 : a.id.localeCompare(b.id));
	}

	/**
	 * Subscribed emoji packages, as world-app lists them: reference records under
	 * `cckv://<ccid>/concrnt.world/emojipacks/`, each pointing to `{ name, iconURL, emojis[] }`.
	 * Account-wide, not per subprofile. No list is created or modified here.
	 */
	async getEmojiPackages(): Promise<ConcrntEmojiPackage[]> {
		this.check();
		const selected = (await this.getEmojiPackageUrls()).slice(0, 20);
		// 一覧はあるが空（公式アプリで Twemoji まで外した）なら、絵文字のパックは無い。
		if (!selected.length) return [];
		const packages = await Promise.allSettled(selected.map(url => this.emojiPackage(url)));
		this.check();
		const loaded = packages.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
		if (!loaded.length) throw new Error(serviceCopy.emojiListFailed);
		return loaded;
	}

	/** One package file. Public, anonymous and size-bounded; redirects may only land on another public HTTPS URL. */
	private async emojiPackage(url: string): Promise<ConcrntEmojiPackage> {
		this.check();
		const signals = [this.options.signal, AbortSignal.timeout(10000)].filter((signal): signal is AbortSignal => Boolean(signal));
		// Package hosts such as GitHub raw/gist answer through redirects; world-app follows them too.
		const response = await (this.options.publicFetch ?? globalThis.fetch)(url, { credentials: 'omit', redirect: 'follow', cache: 'no-cache', referrerPolicy: 'no-referrer', signal: AbortSignal.any(signals) });
		if (response.url && !publicHttps(response.url)) throw new Error(serviceCopy.emojiPackInsecure);
		if (!response.ok || Number(response.headers.get('content-length') ?? 0) > 2 * 1024 * 1024) throw new Error(serviceCopy.emojiPackUnreadable);
		let text = '';
		if (response.body) {
			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let bytes = 0;
			try {
				while (true) {
					const chunk = await reader.read();
					if (chunk.done) break;
					bytes += chunk.value.byteLength;
					if (bytes > 2 * 1024 * 1024) throw new Error(serviceCopy.emojiPackTooLarge);
					text += decoder.decode(chunk.value, { stream: true });
				}
				text += decoder.decode();
			} finally { await reader.cancel(); }
		} else {
			text = await response.text();
			if (text.length > 2 * 1024 * 1024) throw new Error(serviceCopy.emojiPackTooLarge);
		}
		this.check();
		const pack = valueOf(JSON.parse(text));
		if (!Array.isArray(pack.emojis)) throw new Error(serviceCopy.emojiPackFormat);
		const emojis = new Map<string, ConcrntEmoji>();
		for (const raw of pack.emojis.slice(0, 10000)) {
			const emoji = valueOf(raw);
			const shortcode = stringOf(emoji.shortcode);
			const imageUrl = publicHttps(emoji.imageURL);
			if (shortcode && imageUrl) emojis.set(`${shortcode}\0${imageUrl}`, { shortcode, imageUrl });
		}
		return { url, name: stringOf(pack.name)?.slice(0, 100) || serviceCopy.emojiPack, iconUrl: publicHttps(pack.iconURL), emojis: [...emojis.values()] };
	}

	private emojiListUri(): string {
		return `cckv://${this.ccid}/concrnt.world/emojipacks`;
	}

	/** 一覧の項目（reference.json）の鍵と href。読めない・自分のでない・https でない項目は飛ばす。 */
	private async emojiPackageItems(): Promise<{ key: string; href: string }[]> {
		const prefix = `${this.emojiListUri()}/`;
		const references = await readWithRetry(() => this.api.queryAll({ prefix }, this.domain, { cache: 'no-cache' }));
		this.check();
		return references.flatMap(sd => {
			let document: WireDocument;
			try { document = parseSigned(sd); } catch { return []; }
			const key = document.key ?? sd.cckv;
			const href = publicHttps(valueOf(document.value).href);
			return document.schema === CONCRNT_SCHEMAS.reference && href && key?.startsWith(prefix) && document.author === this.ccid ? [{ key, href }] : [];
		});
	}

	/** 一覧の文書があるか。404 だけを「無い」とし、ほかの失敗は投げる（分からないまま作らない）。 */
	private async emojiListExists(): Promise<boolean> {
		try {
			await readWithRetry(() => this.api.getDocument<unknown>(this.emojiListUri(), this.domain, { cache: 'no-cache' }));
			this.check();
			return true;
		} catch (error) {
			this.check();
			if (isNotFound(error)) return false;
			throw error;
		}
	}

	/**
	 * 板と絵文字の選びに出すパックの URL（一覧の順）。項目が無く一覧の文書も無い（まだ作っていない）ときは、
	 * 公式アプリと同じく Twemoji だけを出す。一覧はあるが空なら空（公式アプリで外したものは出さない）。
	 * 一覧があるか分からないときは、表示だけ Twemoji にする。ここでは何も書かない。
	 */
	async getEmojiPackageUrls(): Promise<string[]> {
		this.check();
		const items = await this.emojiPackageItems();
		if (items.length) return [...new Set(items.map(item => item.href))];
		const exists = await this.emojiListExists().catch(() => false);
		this.check();
		return exists ? [] : [CONCRNT_TWEMOJI_URL];
	}

	private emojiEntry(url: string, createdAt: Date): WireDocument {
		return {
			kind: 'record', key: `${this.emojiListUri()}/${CDID.newFromStringX(url).toString()}`, schema: CONCRNT_SCHEMAS.reference,
			value: { href: url, schema: CONCRNT_SCHEMAS.emojiPackage }, author: this.ccid, createdAt,
		};
	}

	/** world-app の ensureEmojiPackageList と同じく、一覧の文書と Twemoji の項目を 1 つの送った記録で書く。 */
	private createEmojiList(): Promise<ConcrntPublishResult> {
		const operation = this.operation('emoji-packs', 'main');
		const createdAt = new Date(operation.createdAt);
		operation.steps.push(this.step('record', { kind: 'record', key: this.emojiListUri(), schema: CONCRNT_SCHEMAS.list, value: { name: 'emoji packages' }, author: this.ccid, createdAt }));
		operation.steps.push(this.step('entry', this.emojiEntry(CONCRNT_TWEMOJI_URL, createdAt)));
		return this.execute(operation, true);
	}

	/**
	 * 絵文字パックの一覧（`cckv://<ccid>/concrnt.world/emojipacks`）が無ければ、一覧の文書と Twemoji の項目を書く。
	 * あれば何も書かず、項目の href を返す。一覧があるか分からないとき・書けなかったときは投げる。
	 */
	async ensureEmojiPackageList(): Promise<string[]> {
		this.check();
		const items = await this.emojiPackageItems();
		if (items.length) return [...new Set(items.map(item => item.href))];
		if (await this.emojiListExists()) return [];
		const created = await this.createEmojiList();
		if (created.status !== 'complete') throw new Error(created.error ?? serviceCopy.incomplete);
		return [CONCRNT_TWEMOJI_URL];
	}

	/** 足す前に見るパック。https の URL だけを、認証なし・大きさの上限つきで取る（何も書かない）。 */
	async previewEmojiPackage(url: string): Promise<ConcrntEmojiPackage> {
		this.check();
		const href = publicHttps(url);
		if (!href) throw new Error(serviceCopy.emojiPackHttpsOnly);
		return this.emojiPackage(href);
	}

	/**
	 * 一覧に項目を 1 つ足す（鍵は一覧の下の CDID.newFromStringX(url)）。一覧がまだ無ければ ensureEmojiPackageList で先に作る（Twemoji も入る）。
	 * すでにある URL は書かずに alreadyAdded の結果を返す。
	 */
	async addEmojiPackage(url: string): Promise<ConcrntPublishResult> {
		this.check();
		const href = publicHttps(url);
		if (!href) throw new Error(serviceCopy.emojiPackHttpsOnly);
		const items = await this.emojiPackageItems();
		const operation = this.operation('emoji-packs', 'main');
		if (items.some(item => item.href === href)) return { ...this.result(operation), status: 'complete', alreadyAdded: true };
		if (!items.length) {
			// 一覧がまだ無ければ、一覧を作るときに Twemoji の項目も書き込む（設計書 6.3）。作れなかったら投げる（足さない）。
			const present = await this.ensureEmojiPackageList();
			if (present.includes(href)) return { ...this.result(operation), status: 'complete' };
		}
		operation.steps.push(this.step('entry', this.emojiEntry(href, new Date(operation.createdAt))));
		return this.execute(operation, true);
	}

	/** 一覧の項目を消す（delete の文書）。Twemoji は外せない。もう無ければ書かない。 */
	async removeEmojiPackage(url: string): Promise<ConcrntPublishResult> {
		this.check();
		const href = publicHttps(url) ?? url;
		if (url === CONCRNT_TWEMOJI_URL || href === CONCRNT_TWEMOJI_URL) throw new Error('twemoji is required');
		const item = (await this.emojiPackageItems()).find(entry => entry.href === href);
		const operation = this.operation('emoji-packs', 'main');
		if (!item) return { ...this.result(operation), status: 'complete' };
		operation.steps.push(this.step('delete', { kind: 'delete', schema: CONCRNT_SCHEMAS.delete, author: this.ccid, value: item.key, createdAt: new Date(operation.createdAt) }));
		return this.execute(operation, true);
	}

	/** All subscribed emoji in one list (packages keep their own order). */
	async getEmojis(profile: string): Promise<ConcrntEmoji[]> {
		profileName(profile);
		const emojis = new Map<string, ConcrntEmoji>();
		for (const pack of await this.getEmojiPackages()) for (const emoji of pack.emojis) emojis.set(`${emoji.shortcode}\0${emoji.imageUrl}`, emoji);
		return [...emojis.values()];
	}

	/** Display name for a destination timeline. Users' home timelines show the owner's profile name. */
	getTimelineInfo(uri: string): Promise<ConcrntTimelineInfo> {
		const cached = this.timelineCache.get(uri);
		if (cached) return cached;
		const promise = (async () => {
			const parsed = resourceUri(uri);
			const document = await this.readDocument(uri);
			this.check();
			const value = valueOf(document.value);
			const home = /\/concrnt\.world\/profiles\/([^/]+)\/home-timeline$/.exec(parsed.pathname);
			const owner = home ? await this.profile(parsed.hostname, home[1]).catch(() => null) : null;
			const name = stringOf(value.name) ?? (owner ? serviceCopyX.homeOf({ p: owner.name || owner.id }) : stringOf(value.shortname)) ?? serviceCopy.timeline;
			const description = stringOf(value.description)?.slice(0, 500);
			const banner = publicHttps(value.banner);
			return {
				uri, name: name.slice(0, 100), iconUrl: publicHttps(value.icon) ?? owner?.avatarUrl, restricted: restricted(document) || owner?.visibility === 'restricted', schema: document.schema,
				...(description ? { description } : {}), ...(banner ? { banner } : {}),
			};
		})();
		this.timelineCache.set(uri, promise);
		promise.catch(() => { if (this.timelineCache.get(uri) === promise) this.timelineCache.delete(uri); });
		return promise;
	}

	async getLists(profile: string): Promise<ConcrntList[]> {
		this.check();
		const parent = `${concrntProfileUri(this.ccid, profile)}/lists`;
		const [pinsResult, docs] = await Promise.all([
			this.api.getDocument<unknown>(parent, this.domain, { cache: 'no-cache' }).catch(error => {
				// Only this optional pins record may be absent; list queries must still succeed.
				if (isNotFound(error)) return null;
				throw error;
			}),
			// 旗鯖fork: schema で絞らず parent だけで読む。サーバーの schema の絞り込みは、公式アプリで作った古いリストを落とす（V6・裁定 34）。
			this.api.queryAll({ parent }, this.domain, { cache: 'no-cache' }),
		]);
		this.check();
		const pins = Array.isArray(pinsResult?.value) ? pinsResult.value.map(valueOf) : [];
		// 直下の文書を、文書の schema（list.json）で手元で絞る（読めない行・ほかの schema の行は飛ばす）。
		const found = docs.flatMap(sd => {
			let doc: WireDocument;
			try { doc = parseSigned(sd); } catch { return []; }
			return doc.schema === CONCRNT_SCHEMAS.list ? [{ doc, uri: doc.key ?? sd.cckv }] : [];
		});
		// ピンにあって一覧に無い自分のリストは、その URI を 1 件ずつ読んで足す（world-app のサイドバーと同じ。読めない・404・list でないものは黙って飛ばす）。
		const seen = new Set(found.map(item => item.uri));
		const pinOnly = [...new Set(pins.flatMap(pin => stringOf(pin.uri) ?? []))].filter(uri => !seen.has(uri) && this.isOwnListOf(uri, profile));
		const extra = await Promise.all(pinOnly.map(async uri => {
			const doc = await this.api.getDocument<unknown>(uri, this.domain, { cache: 'no-cache' }).catch(() => null);
			return doc && doc.schema === CONCRNT_SCHEMAS.list ? [{ doc: doc as WireDocument, uri: doc.key ?? uri }] : [];
		}));
		this.check();
		const lists = await Promise.all([...found, ...extra.flat()].map(async ({ doc, uri }) => {
			if (!uri.startsWith(`${parent}/`) || doc.author !== this.ccid) throw new Error(serviceCopy.listOwnerUnknown);
			const entries = await this.api.queryAll({ prefix: `${uri}/` }, this.domain, { cache: 'no-cache' });
			this.check();
			const references = entries.flatMap(entry => {
				const reference = parseSigned(entry);
				const value = valueOf(reference.value);
				const href = stringOf(value.href);
				return reference.schema === CONCRNT_SCHEMAS.reference && href ? [{ href: resourceUri(href).href, schema: stringOf(value.schema) }] : [];
			});
			const timelines = references.map(reference => reference.href);
			// Lists mix followed users' home timelines with communities. Like world-app's knownCommunities,
			// only references recorded as community or ActivityPub inbox timelines are offered as post destinations.
			const communities = references.flatMap(reference => reference.schema === CONCRNT_SCHEMAS.communityTimeline || reference.schema === CONCRNT_SCHEMAS.apInboxTimeline ? [reference.href] : []);
			const pin = pins.find(item => item.uri === uri);
			const defaultProfile = stringOf(pin?.defaultProfile);
			const iconUrl = stringOf(valueOf(doc.value).iconURL);
			const description = stringOf(valueOf(doc.value).description);
			return { ...(iconUrl ? { iconUrl } : {}), ...(description ? { description } : {}), uri, name: stringOf(valueOf(doc.value).name) ?? uri, timelines: [...new Set(timelines)], communities: [...new Set(communities)], pinned: Boolean(pin), excludeSelf: pin?.excludeSelf === true, defaultPostHome: pin?.defaultPostHome === true, defaultPostTimelines: stringsOf(pin?.defaultPostTimelines), ...(defaultProfile ? { defaultProfile } : {}) };
		}));
		return lists.sort((a, b) => {
			const aIndex = pins.findIndex(pin => pin.uri === a.uri);
			const bIndex = pins.findIndex(pin => pin.uri === b.uri);
			return (aIndex < 0 ? Infinity : aIndex) - (bIndex < 0 ? Infinity : bIndex) || a.name.localeCompare(b.name);
		});
	}

	/** uri が、そのプロフィールの自分のリストの形（exactOwnListUri）か。ピンにだけある URI を読む前に確かめる。 */
	private isOwnListOf(uri: string, profile: string): boolean {
		try {
			return this.exactOwnListUri(uri).profile === profileName(profile);
		} catch {
			return false;
		}
	}

	/** ピンの文書を読む。文書が無いときだけ空とみなし、配列でない中身は null で返す（書き込みは拒む）。 */
	private async readPins(profile: string): Promise<unknown[] | null> {
		const key = `${concrntProfileUri(this.ccid, profile)}/lists`;
		const document = await this.api.getDocument<unknown>(key, this.domain, { cache: 'no-cache' }).catch(error => {
			if (isNotFound(error)) return null;
			throw error;
		});
		this.check();
		if (!document || document.value === undefined || document.value === null) return [];
		return Array.isArray(document.value) ? document.value : null;
	}

	private static pinOf(raw: unknown): ConcrntPinnedList | undefined {
		const item = valueOf(raw);
		const uri = stringOf(item.uri);
		if (!uri) return undefined;
		const defaultProfile = stringOf(item.defaultProfile);
		return {
			...item, uri, defaultPostHome: item.defaultPostHome === true, defaultPostTimelines: stringsOf(item.defaultPostTimelines),
			...(defaultProfile ? { defaultProfile } : {}),
		};
	}

	/** 公式アプリと共用のピン。文書が無い・配列でないときは空。 */
	async getPinnedLists(profile: string): Promise<ConcrntPinnedList[]> {
		this.check();
		const raw = await this.readPins(profile);
		return (raw ?? []).flatMap(item => ConcrntService.pinOf(item) ?? []);
	}

	/**
	 * 書く直前に読み直して change に通し、配列を丸ごと書く（知らない欄・形の違う項目は残す）。
	 * 文書が配列でないときは、壊さないよう書かずに例外にする。
	 */
	async savePinnedLists(profile: string, change: (current: ConcrntPinnedList[]) => ConcrntPinnedList[]): Promise<ConcrntPublishResult> {
		this.check();
		const key = `${concrntProfileUri(this.ccid, profile)}/lists`;
		const raw = await this.readPins(profile);
		if (!raw) throw new Error('Pinned lists have an unexpected shape');
		const current = raw.flatMap(item => ConcrntService.pinOf(item) ?? []);
		// uri を読めなかった項目は change の対象外で、末尾にそのまま残す。
		const opaque = raw.filter(item => !ConcrntService.pinOf(item));
		const next = [...change(structuredClone(current)), ...opaque];
		const operation = this.operation('pinned-lists', profile);
		// 変わらないなら書かない（空振りの書き込みをしない）。
		if (stable(next) === stable(raw)) return { ...this.result(operation), status: 'complete' };
		operation.steps.push({ ...this.step('record', { kind: 'record', key, schema: CONCRNT_SCHEMAS.pinnedLists, value: next, author: this.ccid, createdAt: new Date(operation.createdAt) }), base: JSON.stringify(raw) });
		return this.execute(operation, true);
	}

	async getMessage(uri: string): Promise<ConcrntMessage> {
		this.check();
		resourceUri(uri);
		const document = await this.readDocument(uri);
		this.check();
		const actual = actualMessageUri(uri, document);
		const message = normalizeConcrntMessage(actual, document);
		const [profile, counts, reactionCounts, own] = await Promise.all([
			this.profile(message.author, message.authorProfile).catch(() => null),
			this.publicRead(api => api.getAssociationCounts(actual)).catch(() => ({} as Record<string, number>)),
			this.publicRead(api => api.getAssociationCounts(actual, CONCRNT_SCHEMAS.reaction)).catch(() => ({} as Record<string, number>)),
			this.api.getAssociationsAll(actual, { author: this.ccid, schema: CONCRNT_SCHEMAS.reaction }).catch(() => [] as SignedDocument[]),
		]);
		this.check();
		if (profile) {
			message.authorName = profile.name;
			message.authorAvatarUrl = profile.avatarUrl;
		}
		message.associationCounts = counts;
		const ownByUrl = new Map<string, { shortcode: string; uris: string[] }>();
		for (const sd of own) {
			const doc = parseSigned(sd);
			if (doc.author !== this.ccid || doc.schema !== CONCRNT_SCHEMAS.reaction || doc.associate !== actual) continue;
			const value = valueOf(doc.value);
			const imageUrl = publicHttps(value.imageUrl);
			if (!imageUrl) continue;
			const current = ownByUrl.get(imageUrl) ?? { shortcode: stringOf(value.shortcode) ?? '', uris: [] };
			current.uris.push(sd.ccfs);
			ownByUrl.set(imageUrl, current);
		}
		message.reactions = [...new Set([...Object.keys(reactionCounts), ...ownByUrl.keys()])].flatMap(imageUrl => {
			if (!publicHttps(imageUrl)) return [];
			const ownReaction = ownByUrl.get(imageUrl);
			return [{ imageUrl, shortcode: ownReaction?.shortcode ?? '', count: reactionCounts[imageUrl] ?? ownReaction?.uris.length ?? 0, ownAssociationUris: ownReaction?.uris ?? [] }];
		});
		return message;
	}

	/** Newest post URIs of these timelines, newest first. Only the CTL realtime fallback uses it; nothing is resolved. */
	async getRecentTimelineUris(timelines: string[]): Promise<string[]> {
		this.check();
		if (!timelines.length) return [];
		const rows = await readWithRetry(() => this.api.getTimelineRanged(timelines, { limit: RECENT_TIMELINE_LIMIT }, this.domain));
		this.check();
		return [...new Set(rows.flatMap(row => row.href ? [row.href] : []))];
	}

	/**
	 * `timelines` is what was read, so the realtime stream listens to exactly the same set.
	 * options.list は、呼ぶ側が getLists で読み終えている listUri のリスト。渡せば、リストを読み直さない。
	 */
	async getTimeline(profile: string, listUri?: string, cursor?: string, options: ConcrntTimelineReadOptions & { list?: ConcrntList } = {}): Promise<ConcrntPage<ConcrntMessage> & { timelines: string[] }> {
		this.check();
		// 旗鯖fork: リストを選んでいないときは自分のホームの TL だけを読む（2 段目の「ホーム」。設計書 6.2）。
		const list = !listUri ? undefined : options.list?.uri === listUri ? options.list : (await this.getLists(profile)).find(item => item.uri === listUri);
		if (listUri && !list) throw new Error(serviceCopy.listNotFound);
		const timelines = [...new Set([...(list?.excludeSelf ? [] : [concrntTimelineUri(this.ccid, profile, 'home')]), ...(list?.timelines ?? [])])];
		return this.readTimelines(timelines, cursor, options);
	}

	/** 旗鯖fork: 探すから開いたコミュニティの TL（設計書 6.10）。リストも自分のホームも混ぜず、その TL だけを読む。 */
	async getCommunityTimeline(uri: string, cursor?: string, options: ConcrntTimelineReadOptions = {}): Promise<ConcrntPage<ConcrntMessage> & { timelines: string[] }> {
		this.check();
		resourceUri(uri);
		return this.readTimelines([uri], cursor, options);
	}

	private async readTimelines(timelines: string[], cursor?: string, { onItems }: ConcrntTimelineReadOptions = {}): Promise<ConcrntPage<ConcrntMessage> & { timelines: string[] }> {
		if (!timelines.length) return { items: [], next: null, unavailable: 0, timelines };
		const before = cursor ? valueOf(JSON.parse(cursor)) : {};
		const seen = new Set(stringsOf(before.seen));
		const limit = Math.min(500, 40 + seen.size);
		const rows = await readWithRetry(() => this.api.getTimelineRanged(timelines, { limit, ...(before.until ? { until: new Date(iso(before.until)) } : {}) }, this.domain));
		this.check();
		const fresh = rows.filter(row => row.href && !seen.has(row.href));
		if (rows.length >= limit && fresh.length === 0) throw new Error(serviceCopy.tooManySameTime);
		// 別の項目が同じ投稿を指すことがある（項目の鍵は投稿の本当の uri に読み替わる）。本当の uri で重ねを除き、先に出たほうを残す（裁定 38）。
		const shown = new Set<string>();
		const items: ConcrntMessage[] = [];
		let settled = 0;
		const resolved = await settleLimited([...new Set(fresh.map(row => row.href!))], READ_CONCURRENCY, uri => this.getMessage(uri), results => {
			// 頭から途切れずに読み終えた所までを足す。あとから間に挟まる投稿が無いので、出したものの並びは動かない。
			const added: ConcrntMessage[] = [];
			for (let result = results[settled]; result; result = results[++settled]) {
				if (result.status === 'fulfilled' && !shown.has(result.value.uri) && shown.add(result.value.uri)) added.push(result.value);
			}
			items.push(...added);
			if (added.length) onItems?.(added);
		});
		this.check();
		const unavailable = countUnavailable(resolved);
		const oldest = rows.length ? Math.min(...rows.map(row => new Date(row.timestamp).getTime())) : NaN;
		const boundary = rows.filter(row => new Date(row.timestamp).getTime() === oldest).flatMap(row => row.href ? [row.href] : []);
		const previous = before.until === new Date(oldest || 0).toISOString() ? [...seen] : [];
		return { items, unavailable, timelines, next: rows.length >= limit && Number.isFinite(oldest) ? JSON.stringify({ until: new Date(oldest).toISOString(), seen: [...new Set([...previous, ...boundary])] }) : null };
	}

	async getNotifications(profile: string, cursor?: string): Promise<ConcrntPage<ConcrntNotification>> {
		this.check();
		const prefix = `${concrntTimelineUri(this.ccid, profile, 'notify')}/`;
		const page = await readWithRetry(() => this.api.query({ prefix, limit: 30, ...(cursor ? { until: cursor } : {}) }, this.domain, { cache: 'no-cache' }));
		const resolved = await settleLimited(page.items, READ_CONCURRENCY, async sd => {
			this.check();
			let document = parseSigned(sd);
			let uri = sd.cckv || sd.ccfs;
			if (document.schema === CONCRNT_SCHEMAS.reference) {
				uri = stringOf(valueOf(document.value).href) ?? '';
				resourceUri(uri);
				document = await this.readDocument(uri);
			}
			const value = valueOf(document.value);
			const name = profileOf(document.author, document);
			// The home server received this notification; it can resolve a remote sender the client has not seen.
			const authorProfile = await this.profile(document.author, name, this.domain).catch(() => null);
			const types: Record<string, ConcrntNotification['type']> = {
				[CONCRNT_SCHEMAS.reaction]: 'reaction', [CONCRNT_SCHEMAS.like]: 'like', [CONCRNT_SCHEMAS.replyAssociation]: 'reply',
				[CONCRNT_SCHEMAS.rerouteAssociation]: 'reroute', [CONCRNT_SCHEMAS.mention]: 'mention', [CONCRNT_SCHEMAS.follow]: 'follow',
			};
			const imageUrl = publicHttps(value.imageUrl);
			const type = types[document.schema] ?? 'other';
			const messageUri = stringOf(value.targetURI);
			// Replies and mentions show what was written; reactions show which post was reacted to.
			const preview = await this.excerpt(type === 'reply' || type === 'mention' ? messageUri ?? document.associate : document.associate);
			return {
				uri, schema: document.schema, type, author: document.author,
				authorName: authorProfile?.name ?? '', authorAvatarUrl: authorProfile?.avatarUrl, authorProfile: name,
				createdAt: iso(document.createdAt), targetUri: document.associate, messageUri,
				emoji: imageUrl ? { imageUrl, shortcode: stringOf(value.shortcode) ?? '' } : undefined,
				...(preview ? { preview } : {}),
			} satisfies ConcrntNotification;
		});
		this.check();
		return { items: resolved.flatMap(item => item.status === 'fulfilled' ? [item.value] : []), next: page.next === cursor ? null : page.next, unavailable: countUnavailable(resolved) };
	}

	/** This is an observation at request time, not a complete policy evaluator. */
	private async requireAnonymous(uri: string): Promise<WireDocument> {
		this.check();
		if (!this.options.anonymousApi) throw new Error(serviceCopy.visibilityUncheckable);
		resourceUri(uri);
		const document = await this.options.anonymousApi.getDocument<unknown>(uri, undefined, { cache: 'no-cache', auth: 'no-auth' });
		this.check();
		if (!permitsPublicObservation(document)) throw new Error(serviceCopy.visibilityBlocked);
		return document;
	}

	private async publicDestinations(input: Pick<ConcrntPostInput, 'profile' | 'postHome' | 'destinations' | 'visibility' | 'replyTo'>, replyTarget?: ConcrntTarget): Promise<string[]> {
		if (input.visibility === 'inherit') return this.chosenDestinations(input);
		if (input.visibility !== 'public') throw new Error(serviceCopy.publicOnly);
		const profile = concrntProfileUri(this.ccid, input.profile);
		const source = input.replyTo ? replyTarget ?? await this.target(input.replyTo) : undefined;
		const destinations = [...new Set(source ? source.document.distributes ?? [] : [...(input.postHome === false ? [] : [concrntTimelineUri(this.ccid, input.profile, 'home')]), ...(input.destinations ?? [])])];
		if (source && !destinations.length) throw new Error(serviceCopy.replyDestinationUnknown);
		if (!destinations.length) throw new Error(serviceCopy.chooseDestination);
		for (const uri of [profile, ...destinations]) await this.requireAnonymous(uri);
		return destinations;
	}

	/**
	 * world-app semantics: the chosen subprofile's home (optional) plus any chosen timelines, replies included.
	 * Who can read the post is decided by those timelines' and the profile's own policies, so nothing here
	 * claims the post is public; the composer says so explicitly.
	 */
	private chosenDestinations(input: Pick<ConcrntPostInput, 'profile' | 'postHome' | 'destinations'>): string[] {
		profileName(input.profile);
		const destinations = [...new Set([...(input.postHome === false ? [] : [concrntTimelineUri(this.ccid, input.profile, 'home')]), ...(input.destinations ?? [])])];
		if (!destinations.length) throw new Error(serviceCopy.chooseDestination);
		for (const uri of destinations) resourceUri(uri);
		return destinations;
	}

	private async target(uri: string, visibility: ConcrntPostInput['visibility'] = 'public'): Promise<ConcrntTarget> {
		// A restricted post can be answered by those who can read it; only the strict public mode re-reads anonymously.
		const document = visibility === 'inherit' ? await this.readDocument(uri) : await this.requireAnonymous(uri);
		const key = document.key ?? (uri.startsWith('cckv://') ? uri : undefined);
		if (!key || document.kind !== 'record' || !key.startsWith(`cckv://${document.author}/concrnt.world/profiles/`) || !key.includes('/posts/')) throw new Error(serviceCopy.sourceIdUnknown);
		if (visibility !== 'inherit') {
			await this.requireAnonymous(concrntProfileUri(document.author, profileOf(document.author, document)));
			for (const timeline of document.distributes ?? []) await this.requireAnonymous(timeline);
		}
		const domain = await this.api.resolveDomain(resourceUri(key).hostname);
		this.check();
		return { key, document, domain, profile: profileOf(document.author, document) };
	}

	/** 自分のリストの URI（cckv://<自分の CCID>/…。末尾の / は落とす）と、その送った記録に付けるプロフィール名。ほかの人のリストは断る。 */
	private ownListUri(listUri: string): { uri: string; profile: string } {
		let parsed: URL;
		try { parsed = resourceUri(listUri); } catch { throw new Error('Invalid list uri'); }
		const path = parsed.pathname.replace(/\/+$/, '');
		// URL はホスト名を小文字にするので、CCID も小文字で比べる。
		if (parsed.protocol !== 'cckv:' || parsed.hostname !== this.ccid.toLowerCase() || !path) throw new Error('Not an own list');
		// リストの文書の形（…/profiles/<名前>/lists/<id>）だけ。絵文字パックの一覧やプロフィールの直下には書かせない。
		const profile = /^\/concrnt\.world\/profiles\/([^/]+)\/lists\/[^/]+$/.exec(path)?.[1];
		if (!profile || /[%?#\\\s]/.test(profile)) throw new Error('Not an own list');
		return { uri: `cckv://${this.ccid}${path}`, profile };
	}

	/**
	 * リストの中身（reference.json の項目）。自分のリストだけ。自分が書いたものでない・参照の形でない・
	 * cckv/ccfs の URI でない href の項目は飛ばす（getLists と同じく、読める形のものだけを扱う）。
	 */
	async getListEntries(listUri: string): Promise<ConcrntListEntry[]> {
		this.check();
		const { uri } = this.ownListUri(listUri);
		const prefix = `${uri}/`;
		const entries = await readWithRetry(() => this.api.queryAll({ prefix }, this.domain, { cache: 'no-cache' }));
		this.check();
		return entries.flatMap(sd => {
			let document: WireDocument;
			try { document = parseSigned(sd); } catch { return []; }
			const key = document.key ?? sd.cckv;
			const value = valueOf(document.value);
			const href = stringOf(value.href);
			if (document.schema !== CONCRNT_SCHEMAS.reference || document.author !== this.ccid || !key?.startsWith(prefix) || !href) return [];
			try { resourceUri(href); } catch { return []; }
			const schema = stringOf(value.schema);
			return [{ key, href, ...(schema ? { schema } : {}) }];
		});
	}

	/** 項目の鍵は一覧の下の CDID.newFromStringX(href)（world-app の list.ts の addItem と同じ）。 */
	private listItemKey(uri: string, item: string): string {
		return `${uri}/${CDID.newFromStringX(item).toString()}`;
	}

	private listItemHref(item: string): string {
		try { resourceUri(item); } catch { throw new Error('Invalid list item'); }
		return item;
	}

	/** リストに項目（コミュニティ・ユーザーの timeline の cckv/ccfs の URI）を足す。もう入っていれば書かずに alreadyAdded で返す。 */
	async addListItem(listUri: string, item: string, schema: string): Promise<ConcrntPublishResult> {
		this.check();
		const { uri, profile } = this.ownListUri(listUri);
		const href = this.listItemHref(item);
		if (!publicHttps(schema)) throw new Error('Invalid list item schema');
		const key = this.listItemKey(uri, href);
		const operation = this.operation('list-item', profile);
		if ((await this.getListEntries(uri)).some(entry => entry.key === key || resourceUri(entry.href).href === resourceUri(href).href)) return { ...this.result(operation), status: 'complete', alreadyAdded: true };
		operation.steps.push(this.step('entry', {
			kind: 'record', key, schema: CONCRNT_SCHEMAS.reference, value: { href, schema }, author: this.ccid, createdAt: new Date(operation.createdAt),
		}));
		return this.execute(operation, true);
	}

	/** リストから項目を消す（delete の文書）。同じ鍵と、同じ href で入っているほかの鍵の項目をまとめて消す。 */
	async removeListItem(listUri: string, item: string): Promise<ConcrntPublishResult> {
		this.check();
		const { uri, profile } = this.ownListUri(listUri);
		const href = this.listItemHref(item);
		// 入っている項目だけを消す（同じ href が別の鍵で入っていれば、それもまとめて）。無ければ何も書かない。
		const wanted = resourceUri(href).href;
		const computed = this.listItemKey(uri, href);
		const keys = [...new Set((await this.getListEntries(uri)).filter(entry => entry.key === computed || resourceUri(entry.href).href === wanted).map(entry => entry.key))];
		const operation = this.operation('list-item', profile);
		if (!keys.length) return { ...this.result(operation), status: 'complete' };
		for (const key of keys) operation.steps.push(this.step(`delete:${key}`, { kind: 'delete', schema: CONCRNT_SCHEMAS.delete, author: this.ccid, value: key, createdAt: new Date(operation.createdAt) }));
		return this.execute(operation, true);
	}

	/**
	 * 消すリストの URI。範囲の消し（uri + '*'）が、自分のそのリストと子の項目より広がらない形だけを通す：
	 * 自分の CCID の …/profiles/<名前>/lists/<id> そのままの字で、末尾の / も * も無く、id は英数と . _ ~ - だけ（. と .. は除く）。
	 */
	private exactOwnListUri(listUri: string): { uri: string; profile: string } {
		if (typeof listUri !== 'string' || listUri.includes('*') || listUri.endsWith('/')) throw new Error('Not an own list');
		const own = this.ownListUri(listUri);
		const id = own.uri.slice(own.uri.lastIndexOf('/') + 1);
		if (own.uri !== listUri || !/^[A-Za-z0-9._~-]+$/.test(id) || id === '.' || id === '..') throw new Error('Not an own list');
		return own;
	}

	/** リストの文書を読む（書く直前の読み直し）。無ければ null。自分の list.json でなければ投げる。 */
	private async readList(uri: string): Promise<WireDocument | null> {
		const document = await this.api.getDocument<unknown>(uri, this.domain, { cache: 'no-cache' }).catch(error => {
			if (isNotFound(error)) return null;
			throw error;
		});
		this.check();
		if (!document) return null;
		if (document.author !== this.ccid || document.schema !== CONCRNT_SCHEMAS.list) throw new Error('Unexpected list document');
		return document;
	}

	/** リストが消えているか（文書が 404 で、子の鍵も 1 つも残っていない。範囲を読み切れなければ消えたとはみない）。読めないときは投げる。 */
	private async listGone(uri: string): Promise<boolean> {
		if (await this.readList(uri)) return false;
		const scan = await this.scanRange(`${uri}/`);
		return scan.complete && !scan.keys.length;
	}

	/**
	 * prefix で始まる鍵を、自分のサーバーへ api.query で頁ごとに no-cache で読む（queryAll は 2 頁目からの失敗を黙って捨てるので使わない）。
	 * どの頁でも読めなければ投げ、LIST_SCAN_PAGES 頁を超えても投げる（どちらも消さない側に倒す）。
	 * complete は、読めない行も prefix で始まらない行も 1 つも無く、最後の頁まで進めたこと。keys は読めて prefix で始まる鍵だけ。pages は読んだ頁の数。
	 */
	private async scanRange(prefix: string): Promise<{ keys: string[]; complete: boolean; pages: number }> {
		const keys = new Set<string>();
		let complete = true;
		let cursor: string | undefined;
		let pageCount = 0;
		for (; ; pageCount++) {
			if (pageCount >= LIST_SCAN_PAGES) throw new Error('List range too large');
			const until = cursor;
			const page = await readWithRetry(() => this.api.query({ prefix, limit: LIST_SCAN_PAGE_SIZE, ...(until ? { until } : {}) }, this.domain, { cache: 'no-cache' }));
			this.check();
			if (!page || !Array.isArray(page.items)) throw new Error('Unexpected query page');
			for (const sd of page.items) {
				let key: unknown;
				try { key = parseSigned(sd).key ?? sd.cckv; } catch { key = undefined; }
				if (typeof key !== 'string') { complete = false; continue; }
				if (!key.startsWith(prefix)) { complete = false; continue; }
				keys.add(key);
			}
			if (!page.next) break;
			// 次の位置が前と同じで進めないときは、残りを読めていない。
			if (page.next === cursor) { complete = false; break; }
			cursor = page.next;
		}
		return { keys: [...keys], complete, pages: pageCount + 1 };
	}

	/**
	 * リストを消す段。送る直前に範囲（prefix が uri）の鍵を全部読み、読めた子（`uri/…`）を 1 つずつ消してから本体を消す（段の id は鍵ごとに別）。
	 * 範囲の消し（`uri*`）は作らない：protocol.ts の ConcrntApi.commit は `*` を含む消しを送る前に断る（前からの安全の決まり。裁定 31）。
	 * id の頭が同じ兄弟（`uri` で始まり `/` で続かない鍵）は消さない。本体が見つからない・範囲を読めないときは投げる（何も消さない）。
	 */
	private async listDeleteSteps(uri: string, createdAt: Date): Promise<ConcrntWriteStep[]> {
		const { keys } = await this.scanRange(uri);
		if (!keys.includes(uri)) throw new Error('List not found in range');
		const removal = (value: string) => ({ kind: 'delete' as const, schema: CONCRNT_SCHEMAS.delete, author: this.ccid, value, createdAt });
		const children = keys.filter(key => key.startsWith(`${uri}/`));
		return [...children.map(key => this.step(`delete:${key}`, removal(key))), this.step(`delete:${uri}`, removal(uri))];
	}

	/** 送った記録の消す段から、消すリストの URI（範囲の段は末尾の * を落とす。1 つずつの段は本体の段＝いちばん短い鍵）。 */
	private static deletedListUri(operation: ConcrntOperation): string | undefined {
		const values = operation.steps.flatMap(step => {
			const value = (JSON.parse(step.document) as WireDocument).value;
			return (step.id === 'delete' || step.id.startsWith('delete:')) && typeof value === 'string' ? [{ range: step.id === 'delete', value }] : [];
		});
		const range = values.find(item => item.range);
		if (range) return range.value.endsWith('*') ? range.value.slice(0, -1) : undefined;
		return values.map(item => item.value).sort((a, b) => a.length - b.length)[0];
	}

	/**
	 * 送ったか分からない消す段の確かめ。gone は無くなった、present はまだ在る、unknown は読み切れず分からない。
	 * 範囲の段（裁定 31 より前の古い記録）は、リストと子が無くなったか（listGone）。在るのは本体か子の鍵が読めたとき。
	 * 1 つずつの段は、本体なら readList で文書が 404 か、子なら範囲を読んでその鍵が在るか（無いと言えるのは読み切れたときだけ）。消すリストと合わない値は投げる。
	 */
	private async listDeleteState(operation: ConcrntOperation, value: string): Promise<'gone' | 'present' | 'unknown'> {
		const uri = this.deletingList(operation);
		if (value === `${uri}*`) {
			if (await this.readList(uri)) return 'present';
			const scan = await this.scanRange(`${uri}/`);
			return scan.keys.length ? 'present' : scan.complete ? 'gone' : 'unknown';
		}
		if (value === uri) return await this.readList(uri) ? 'present' : 'gone';
		if (!value.startsWith(`${uri}/`)) throw new Error('Not an own list');
		const scan = await this.scanRange(value);
		return scan.keys.includes(value) ? 'present' : scan.complete ? 'gone' : 'unknown';
	}

	/** 送った記録から消すリストを取り、自分のリストか（持ち主の profile も）と、どの段の値もそのリストの中かを確かめ直す。 */
	private deletingList(operation: ConcrntOperation): string {
		const deleting = ConcrntService.deletedListUri(operation);
		if (!deleting) throw new Error('Not an own list');
		const { uri, profile } = this.exactOwnListUri(deleting);
		if (profile !== operation.profile) throw new Error('Not an own list');
		for (const step of operation.steps) {
			const value = (JSON.parse(step.document) as WireDocument).value;
			const ok = step.id === 'delete' ? value === `${uri}*` : step.id.startsWith('delete:') && typeof value === 'string' && step.id === `delete:${value}` && (value === uri || value.startsWith(`${uri}/`));
			if (!ok) throw new Error('Not an own list');
		}
		return uri;
	}

	/** リストを消せたあと：キャッシュを捨て、最新のピンを読み直して入っていれば外す。ピンだけ失敗したら pinError。 */
	private async afterListDeleted(profile: string, uri: string, result: ConcrntPublishResult): Promise<ConcrntPublishResult & { pinError?: string }> {
		(this.api.cache as { invalidate?: (key: string) => void } | undefined)?.invalidate?.(uri);
		try {
			const unpinned = await this.savePinnedLists(profile, current => current.some(item => item.uri === uri) ? current.filter(item => item.uri !== uri) : current);
			if (unpinned.status !== 'complete') return { ...result, pinError: unpinned.error ?? serviceCopy.incomplete };
		} catch {
			return { ...result, pinError: serviceCopy.incomplete };
		}
		return result;
	}

	/** 書く前に欄を確かめる。名前は前後の空白を落として空を断り、アイコンは https の URL だけ。 */
	private static listChange(change: ConcrntListChange): ConcrntListChange {
		const result: ConcrntListChange = {};
		if (change.name !== undefined) {
			const name = typeof change.name === 'string' ? change.name.trim() : '';
			if (!name) throw new Error('List name is required');
			result.name = name;
		}
		if (change.iconURL !== undefined) {
			if (change.iconURL === null || change.iconURL === '') result.iconURL = null;
			else {
				const icon = publicHttps(change.iconURL);
				if (!icon) throw new Error('List icon must be https');
				result.iconURL = icon;
			}
		}
		if (change.description !== undefined) {
			const description = typeof change.description === 'string' ? change.description.trim() : '';
			result.description = description || null;
		}
		return result;
	}

	/**
	 * リストを作る（world-app の Lists.tsx の createList と同じく、鍵は時刻、schema は list.json）。
	 * pin なら作れたあとにピンの末尾へ足す（書く直前に読み直す。既定の配る先はホーム）。
	 * ピン留めだけ失敗したら、リストは作れたまま pinError で別に返す（world-app と同じ）。
	 */
	async createList(profile: string, value: { name: string; iconURL?: string; description?: string }, pin: boolean): Promise<{ uri: string; result: ConcrntPublishResult; pinResult?: ConcrntPublishResult; pinError?: string }> {
		this.check();
		const lists = `${concrntProfileUri(this.ccid, profile)}/lists`;
		const change = ConcrntService.listChange({ name: value.name ?? '', iconURL: value.iconURL, description: value.description });
		const uri = `${lists}/${Date.now().toString()}`;
		const operation = this.operation('list', profile);
		operation.steps.push(this.step('record', {
			kind: 'record', key: uri, schema: CONCRNT_SCHEMAS.list,
			value: { name: change.name, ...(change.iconURL ? { iconURL: change.iconURL } : {}), ...(change.description ? { description: change.description } : {}) },
			author: this.ccid, createdAt: new Date(operation.createdAt),
		}));
		const result = await this.execute(operation, true);
		if (result.status !== 'complete' || !pin) return { uri, result };
		try {
			const pinResult = await this.savePinnedLists(profile, current => current.some(item => item.uri === uri) ? current : [...current, { uri, defaultPostHome: true, defaultPostTimelines: [] }]);
			return pinResult.status === 'complete' ? { uri, result, pinResult } : { uri, result, pinResult, pinError: pinResult.error ?? serviceCopy.incomplete };
		} catch {
			return { uri, result, pinError: serviceCopy.incomplete };
		}
	}

	/**
	 * リストの名前・アイコン・説明を直す。書く直前に読み直し、知らない欄と文書の policy は残す。null の欄は外す。
	 * 文書が無ければ（ほかで消えた）書かずに ConcrntListGoneError を投げる。変わらなければ書かない。
	 */
	async updateList(listUri: string, change: ConcrntListChange): Promise<ConcrntPublishResult> {
		this.check();
		const { uri, profile } = this.ownListUri(listUri);
		const fields = ConcrntService.listChange(change);
		const current = await this.readList(uri);
		if (!current) throw new ConcrntListGoneError();
		const base = valueOf(current.value);
		const next: Value = { ...base };
		for (const [field, item] of Object.entries(fields)) {
			if (item === null) delete next[field];
			else if (item !== undefined) next[field] = item;
		}
		const operation = this.operation('list', profile);
		if (stable(next) === stable(base)) return { ...this.result(operation), status: 'complete' };
		operation.steps.push({
			...this.step('record', {
				kind: 'record', key: uri, schema: CONCRNT_SCHEMAS.list, value: next, author: this.ccid,
				...(current.policy ? { policy: current.policy } : {}), createdAt: new Date(operation.createdAt),
			}),
			base: JSON.stringify(base),
		});
		return this.execute(operation, true);
	}

	/**
	 * リストと中身を消す。world-app の client.deleteList は `uri + '*'` の範囲の delete だが、protocol.ts の ConcrntApi.commit は `*` を断るので、
	 * 子と本体を 1 つずつ消す（listDeleteSteps。@concrnt/client の api.delete と同じ文書を、送った記録を通して自分のサーバーへ送る。裁定 31）。
	 * 範囲を読めなければ何も消さずに failed を返す。消せたら最新のピンを読み直し、入っていれば外す。ピンだけ失敗したら pinError で別に返す。
	 */
	async deleteList(profile: string, listUri: string): Promise<ConcrntPublishResult & { pinError?: string }> {
		this.check();
		const { uri, profile: owner } = this.exactOwnListUri(listUri);
		if (profileName(profile) !== owner) throw new Error('Not an own list');
		const operation = this.operation('list', owner);
		try {
			operation.steps.push(...await this.listDeleteSteps(uri, new Date(operation.createdAt)));
		} catch (error) {
			if ((error as { name?: unknown })?.name === 'AbortError') throw error;
			return { ...this.result(operation), status: 'failed', error: serviceCopy.incomplete };
		}
		const result = await this.execute(operation, true);
		if (result.status !== 'complete') return result;
		return this.afterListDeleted(owner, uri, result);
	}

	/** ピン留めしたリストの 2 段目でのふるまいを、その項目だけ変える（savePinnedLists の上。ほかの項目と知らない欄は残す）。 */
	updatePinnedListSettings(profile: string, uri: string, settings: Partial<Pick<ConcrntPinnedList, 'defaultPostHome' | 'defaultPostTimelines' | 'defaultProfile' | 'excludeSelf' | 'isIconTab'>>): Promise<ConcrntPublishResult> {
		const allowed = ['defaultPostHome', 'defaultPostTimelines', 'defaultProfile', 'excludeSelf', 'isIconTab'];
		const patch = Object.fromEntries(Object.entries(settings).filter(([key]) => allowed.includes(key)));
		return this.savePinnedLists(profile, current => current.map(item => item.uri === uri ? { ...item, ...patch } : item));
	}

	/**
	 * 探す（サーバーごとの一覧）のための、知っているサーバー。world-app の ClassicExplorer と同じく、自分のサーバーを先頭に足して重ねを除く。
	 * 読めなければ自分のサーバーだけ。offline は答えの欄ではなく、サーバーごとに getServer が投げたかで決める
	 * （先頭 50 件まで・同時に 4 件・1 件 5 秒で打ち切る）。ドメインが使えない形の項目は落とす。
	 */
	async getKnownServers(): Promise<ConcrntKnownServer[]> {
		this.check();
		let items: unknown[] = [];
		try {
			const raw: unknown = await readWithRetry(() => this.api.requestConcrntApi<unknown>(this.domain, 'net.concrnt.core.known-servers', undefined));
			items = Array.isArray(raw) ? raw : Array.isArray(valueOf(raw).content) ? valueOf(raw).content as unknown[] : [];
		} catch { /* 自分のサーバーだけを出す。 */ }
		this.check();
		const found = new Map<string, { nickname?: string; logo?: string }>([[this.domain, {}]]);
		for (const item of items) {
			const entry = valueOf(item);
			const domain = safeConcrntHost(entry.domain);
			if (!domain || found.has(domain)) continue;
			const meta = valueOf(entry.meta);
			const nickname = stringOf(meta.nickname)?.slice(0, 100);
			const logo = publicHttps(meta.logo);
			found.set(domain, { ...(nickname ? { nickname } : {}), ...(logo ? { logo } : {}) });
		}
		const domains = [...found.keys()].slice(0, KNOWN_SERVERS_LIMIT);
		const result: ConcrntKnownServer[] = new Array(domains.length);
		let next = 0;
		const worker = async (): Promise<void> => {
			while (next < domains.length) {
				const index = next++;
				const domain = domains[index];
				this.check();
				let offline = false;
				let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
				try {
					await Promise.race([this.api.getServer(domain), new Promise<never>((_, reject) => { timer = globalThis.setTimeout(() => reject(new Error('timeout')), KNOWN_SERVER_PROBE_MS); })]);
				} catch { offline = true; } finally { globalThis.clearTimeout(timer); }
				result[index] = { domain, ...found.get(domain), offline };
			}
		};
		await Promise.all(Array.from({ length: Math.min(KNOWN_SERVERS_CONCURRENCY, domains.length) }, worker));
		this.check();
		return result;
	}

	/** そのサーバーが持つコミュニティ（t/community.json）。ドメインが使えない形なら、何も聞かずに投げる。 */
	async getServerCommunities(domain: string): Promise<ConcrntCommunity[]> {
		this.check();
		const host = safeConcrntHost(domain);
		if (!host) throw new Error('Invalid server domain');
		const prefix = `cckv://${host}/concrnt.world/communities`;
		const docs = await this.publicRead(api => api.queryAll({ prefix, schema: CONCRNT_SCHEMAS.communityTimeline }, host, { cache: 'no-cache' }));
		this.check();
		return docs.flatMap(sd => {
			let document: WireDocument;
			try { document = parseSigned(sd); } catch { return []; }
			const uri = document.key ?? sd.cckv;
			const value = valueOf(document.value);
			const name = stringOf(value.name);
			if (document.schema !== CONCRNT_SCHEMAS.communityTimeline || !uri?.startsWith(`${prefix}/`) || !name) return [];
			const shortname = stringOf(value.shortname);
			const description = stringOf(value.description);
			const icon = publicHttps(value.icon);
			const banner = publicHttps(value.banner);
			return [{ uri, name: name.slice(0, 100), ...(shortname ? { shortname } : {}), ...(description ? { description } : {}), ...(icon ? { icon } : {}), ...(banner ? { banner } : {}) }];
		});
	}

	private operation(type: ConcrntOperation['type'], profile: string, visibility: ConcrntPostInput['visibility'] = 'public'): ConcrntOperation {
		return { version: 1, id: crypto.randomUUID(), ccid: this.ccid, domain: this.domain, profile, createdAt: new Date().toISOString(), type, status: 'prepared', steps: [], ...(visibility === 'inherit' ? { visibility } : {}) };
	}

	private step(id: ConcrntWriteStep['id'], document: WireDocument, domain = this.domain): ConcrntWriteStep {
		return { id, domain, document: JSON.stringify(document), state: 'prepared' };
	}

	private async save(operation: ConcrntOperation, options?: { create?: boolean; claimStep?: ConcrntWriteStep['id']; reopenSteps?: ConcrntWriteStep['id'][] }): Promise<void> {
		if (!this.options.onOperation) throw new Error(serviceCopy.noOperationStore);
		await this.options.onOperation(structuredClone(operation), options);
	}

	private result(operation: ConcrntOperation): ConcrntPublishResult {
		const record = operation.steps.find(step => step.id === 'record');
		const association = operation.steps.find(step => step.id === 'association' || step.id === 'reaction');
		return { status: operation.status, operation, messageUri: record ? stringOf(valueOf(JSON.parse(record.document)).key) : undefined, associationUri: association?.receipt?.ccfs, error: operation.error };
	}

	private postKey(profile: string, seed: string, body: string, createdAt: Date): string {
		return `${concrntProfileUri(this.ccid, profile)}/posts/${CDID.newFromString(`${seed}:${body}`, createdAt).toString()}`;
	}

	/** 同時投稿を待たせる前に決めておく投稿の鍵（publish の key に渡す。鍵の作り方は publish と同じ）。 */
	newPostKey(profile: string): string {
		return newConcrntPostKey(this.ccid, profile);
	}

	/**
	 * 自分の投稿（cckv の鍵）を消す。持ち主のサーバーへ delete を 1 つ送る。
	 * 上げた画像を消す呼び方はこのコードに無い（storage に presign だけ）ので、mediaUris は受けるが消さない。
	 */
	async deleteMessage(input: { messageUri: string; mediaUris: string[]; domain?: string }): Promise<ConcrntPublishResult> {
		this.check();
		// 旗鯖fork: 消すのは、つないでいるアカウントの投稿の鍵だけ（プロフィール・リスト・ほかの人の記録などは、署名する前に断る）。
		const profile = concrntOwnPostProfile(this.ccid, input.messageUri);
		if (profile == null) throw new Error(serviceCopy.notOwnPost);
		const operation = this.operation('delete-post', profile);
		operation.steps.push(this.step('delete', { kind: 'delete', schema: CONCRNT_SCHEMAS.delete, author: this.ccid, value: input.messageUri, createdAt: new Date(operation.createdAt) }, input.domain ?? this.domain));
		return this.execute(operation, true);
	}

	async publish(input: ConcrntPostInput): Promise<ConcrntPublishResult> {
		this.check();
		if (input.replyTo && input.quoteOf) throw new Error(serviceCopy.replyAndQuote);
		const operation = this.operation(input.quoteOf ? 'quote' : input.replyTo ? 'reply' : 'post', input.profile, input.visibility);
		const targetUri = input.replyTo ?? input.quoteOf;
		const target = targetUri ? await this.target(targetUri, input.visibility) : undefined;
		const distributes = await this.publicDestinations(input, input.replyTo ? target : undefined);
		let body = input.body;
		const medias = (input.media ?? []).map(media => {
			if (!publicHttps(media.url) || !media.type.startsWith('image/')) throw new Error(serviceCopy.unsupportedImage);
			return media;
		});
		if (target && medias.length) {
			if (medias.some(media => media.flag)) throw new Error(serviceCopy.sensitiveInReply);
			// CFM 0.0.0 Image grammar: ![anything except ]](anything except )).
			// Reject an unrepresentable alt instead of silently changing its meaning.
			if (medias.some(media => /[\]\r\n]/.test(media.alt ?? ''))) throw new Error(serviceCopy.altCharacters);
			body += `\n\n${medias.map(media => `![${media.alt ?? ''}](${media.url.replace(/\)/g, '%29')})`).join('\n')}`;
		}
		if (input.quoteOf && target) body += `\n\n${concrntWebUrl(target.key)}`;
		if (!body.trim() && !medias.length) throw new Error(serviceCopy.emptyPost);
		// 旗鯖fork: 待ってから送る同時投稿は、最初に決めた鍵と時刻をそのまま使う。
		const createdAt = input.createdAt ? new Date(input.createdAt) : new Date(operation.createdAt);
		const key = input.key ?? this.postKey(input.profile, operation.id, body, createdAt);
		const mfm = input.format === 'mfm' && !target && !medias.length;
		const schema = input.replyTo ? CONCRNT_SCHEMAS.reply : medias.length && !target ? CONCRNT_SCHEMAS.media : mfm ? CONCRNT_SCHEMAS.mfm : CONCRNT_SCHEMAS.markdown;
		const value: Value = mfm ? { body } : { body, ...(input.emojis ? { emojis: input.emojis } : {}) };
		if (input.replyTo && target) Object.assign(value, { targetURI: target.key, replyToMessageAuthor: target.document.author });
		if (medias.length && !target) value.medias = medias.map(media => ({ mediaURL: media.url, mediaType: media.type, ...(media.alt ? { altText: media.alt } : {}), ...(media.flag ? { flag: media.flag } : {}), ...(media.blurhash ? { blurhash: media.blurhash } : {}) }));
		operation.steps.push(this.step('record', { kind: 'record', key, schema, value, author: this.ccid, distributes, createdAt }));
		if (target) operation.steps.push(this.step('association', {
			kind: 'association', schema: input.replyTo ? CONCRNT_SCHEMAS.replyAssociation : CONCRNT_SCHEMAS.rerouteAssociation,
			author: this.ccid, associate: target.key, value: { targetURI: key, ...(input.profile !== 'main' ? { profileURI: concrntProfileUri(this.ccid, input.profile) } : {}) },
			distributes: [concrntTimelineUri(this.ccid, input.profile, 'activity'), concrntTimelineUri(target.document.author, target.profile, 'notify')], createdAt,
		}, target.domain));
		return this.execute(operation, true);
	}

	private async execute(operation: ConcrntOperation, create = false): Promise<ConcrntPublishResult> {
		this.check();
		this.validateOperation(operation);
		if (this.executing.has(operation.id)) throw new Error(serviceCopy.alreadyRunning);
		if (operation.steps.some(step => step.state === 'unknown' || step.state === 'submitting')) throw new Error(serviceCopy.resultUnknown);
		this.executing.add(operation.id);
		// 送る前に断られて prepared に戻した段（保存のとき storage に名指しで伝える。裁定 32）。
		const reopened: ConcrntWriteStep['id'][] = [];
		// 旗鯖fork: 送る段がサーバーにつながらずに結果不明になった（isConcrntOffline。時間切れは含めない）。同時投稿の待ちが送り直すかを決める（裁定 P12）。
		let offline = false;
		try {
			await this.save(operation, { create });
			for (const step of operation.steps) {
				if (step.state === 'confirmed') continue;
				this.check();
				step.state = 'submitting';
				try {
					await this.save(operation, { claimStep: step.id });
				} catch (error) {
					step.state = 'prepared';
					throw error;
				}
				try {
					this.check();
				} catch (error) {
					step.state = 'prepared';
					throw error;
				}
				try {
					const document = JSON.parse(step.document) as WireDocument;
					const receipt = await this.api.commit(document, step.domain);
					if (document.kind === 'delete') {
						// 消す段は、commit が成功（2xx）なら済み。本物のサーバーは消した記録の署名つき文書で答えるので、文書の一致は求めない（裁定 36）。
						// 受け取りは、送った文書の答えで ccfs があるときだけ控える（消した記録の ccfs を消す段の受け取りにしない）。
						let echoed = false;
						try { echoed = !!receipt?.ccfs && sameDocument(parseSigned(receipt), step.document); } catch { echoed = false; }
						if (echoed) step.receipt = { cckv: receipt.cckv, ccfs: receipt.ccfs };
					} else {
						if (!receipt?.ccfs || !sameDocument(parseSigned(receipt), step.document)) throw new Error(serviceCopy.receiptMismatch);
						step.receipt = { cckv: receipt.cckv, ccfs: receipt.ccfs };
					}
					step.state = 'confirmed';
					await this.save(operation);
				} catch (error) {
					if (step.state !== 'confirmed') {
						// ConcrntApi が送る前に断った（何も送っていない）ときは、送り直せる形に戻す。それ以外は送ったか分からない。
						if (refusedBeforeSending(error)) {
							step.state = 'prepared';
							reopened.push(step.id);
						} else {
							step.state = 'unknown';
							offline = isConcrntOffline(error);
						}
					}
					throw error;
				}
			}
			operation.status = 'complete';
			delete operation.error;
			await this.save(operation);
		} catch (error) {
			operation.error = errorMessage(error);
			operation.status = operation.steps.some(step => step.state === 'confirmed') ? 'partial'
				: operation.steps.some(step => step.state === 'unknown' || step.state === 'submitting') ? 'unknown'
				: this.options.signal?.aborted ? 'cancelled' : 'failed';
			await this.save(operation, reopened.length ? { reopenSteps: reopened } : undefined).catch(() => {});
		} finally {
			this.executing.delete(operation.id);
		}
		const result = this.result(operation);
		return offline && result.status === 'unknown' ? { ...result, offline: true } : result;
	}

	private validateOperation(operation: ConcrntOperation): void {
		if (operation.version !== 1 || operation.ccid !== this.ccid || operation.domain !== this.domain || !operation.steps.length) throw new Error(serviceCopy.notOwnOperation);
		for (const step of operation.steps) {
			const document = valueOf(JSON.parse(step.document));
			if (document.author !== this.ccid) throw new Error(serviceCopy.operationOwnerMismatch);
		}
	}

	/** Only a matching receipt proves success. A 404 or a network error never proves no delivery. */
	async resolveOperation(operation: ConcrntOperation): Promise<ConcrntPublishResult> {
		this.check();
		this.validateOperation(operation);
		if (this.executing.has(operation.id)) throw new Error(serviceCopy.alreadyRunningWait);
		// 消す対象がまだ在った段（送り直せるよう prepared に戻す。消すのは何度送っても同じ結果になる。裁定 33）。
		const reopened: ConcrntWriteStep['id'][] = [];
		const settleDelete = (step: ConcrntWriteStep, state: 'gone' | 'present' | 'unknown') => {
			if (state === 'gone') step.state = 'confirmed';
			else if (state === 'present') {
				step.state = 'prepared';
				reopened.push(step.id);
			} else step.state = 'unknown';
		};
		for (const step of operation.steps) {
			if (step.state !== 'unknown' && step.state !== 'submitting') continue;
			const document = JSON.parse(step.document) as WireDocument;
			let receipt: SignedDocument | undefined;
			try {
				if (operation.type === 'emoji-packs' && document.kind === 'delete' && typeof document.value === 'string') {
					// 項目を消す文書には受け取りを探す鍵が無い。項目が一覧から消えていれば、望んだ形になっている。
					// 一覧は読み切れたときだけ返る（読み欠けは投げる）ので、在れば残っている。
					const gone = !(await this.emojiPackageItems()).some(item => item.key === document.value);
					settleDelete(step, gone ? 'gone' : 'present');
					continue;
				}
				if (operation.type === 'list-item' && document.kind === 'delete' && typeof document.value === 'string') {
					// 項目を消す文書にも受け取りを探す鍵が無い。項目が一覧から消えていれば、望んだ形になっている。
					const key = document.value;
					const gone = !(await this.getListEntries(key.slice(0, key.lastIndexOf('/')))).some(entry => entry.key === key);
					settleDelete(step, gone ? 'gone' : 'present');
					continue;
				}
				if (operation.type === 'delete-post' && document.kind === 'delete' && typeof document.value === 'string') {
					// 投稿を消す文書にも受け取りを探す鍵が無い。投稿が読めなくなっていれば（404）、望んだ形になっている。
					let state: 'gone' | 'present' | 'unknown';
					try {
						await this.api.getResource<SignedDocument>(document.value, step.domain, { cache: 'no-cache' });
						state = 'present';
					} catch (error) {
						state = isNotFound(error) ? 'gone' : 'unknown';
					}
					this.check();
					settleDelete(step, state);
					continue;
				}
				if (operation.type === 'list' && document.kind === 'delete' && typeof document.value === 'string') {
					// リストを消す文書にも受け取りを探す鍵が無い。範囲の段（古い記録）はリストと子が、1 つずつの段はその鍵が無くなっていれば、望んだ形になっている。
					settleDelete(step, await this.listDeleteState(operation, document.value));
					continue;
				}
				if (document.key) {
					receipt = await this.api.getResource<SignedDocument>(document.key, step.domain, { cache: 'no-cache' });
				} else if (document.associate) {
					const associations = await this.api.getAssociationsAll(document.associate, { author: this.ccid, schema: document.schema }, step.domain);
					receipt = associations.find(sd => sameDocument(parseSigned(sd), step.document));
				}
				this.check();
				if (receipt?.ccfs && sameDocument(parseSigned(receipt), step.document)) {
					step.state = 'confirmed';
					step.receipt = { cckv: receipt.cckv, ccfs: receipt.ccfs };
				} else step.state = 'unknown';
			} catch {
				this.check();
				step.state = 'unknown';
			}
		}
		operation.status = operation.steps.every(step => step.state === 'confirmed') ? 'complete'
			: operation.steps.some(step => step.state === 'confirmed') ? 'partial'
			: operation.steps.some(step => step.state === 'unknown' || step.state === 'submitting') ? 'unknown' : 'failed';
		await this.save(operation, reopened.length ? { reopenSteps: reopened } : undefined);
		const result = this.result(operation);
		// リストを消す記録が結果の確認で済んだら、送り直し（retryOperation）と同じくピンから外す。
		// 答えを受け取れず「結果不明」になった消しは、ここで済みになる（W1）。
		const deleting = operation.type === 'list' ? ConcrntService.deletedListUri(operation) : undefined;
		return deleting && result.status === 'complete' ? this.afterListDeleted(operation.profile, deleting, result) : result;
	}

	/**
	 * 配列をまるごと書く未送信の操作の再開。記録した base と、いまの文書を読み直して比べる。
	 * いまが next なら書かずに完了、いまが base なら書く、どちらでもなければ書かずに止める（ほかの変更を消さない）。
	 * base が無い古い記録は、いまが next のときだけ完了にし、それ以外は止める。undefined を返したら、そのまま書いてよい。
	 */
	private async resumeIfStale(operation: ConcrntOperation, read: () => Promise<unknown[] | null>): Promise<ConcrntPublishResult | undefined> {
		const step = operation.steps.find(item => item.id === 'record' && item.state === 'prepared');
		if (!step) return undefined;
		const current = await read();
		this.check();
		if (!current) throw new Error('Pinned lists have an unexpected shape');
		const next = (JSON.parse(step.document) as WireDocument).value;
		if (stable(current) === stable(next)) {
			step.state = 'confirmed';
			operation.status = 'complete';
			delete operation.error;
			await this.save(operation);
			return this.result(operation);
		}
		// base の無い古い記録は、いまが next でなければ安全と言えないので書かない。
		if (step.base !== undefined && stable(current) === stable(JSON.parse(step.base))) return undefined;
		operation.status = 'cancelled';
		operation.error = serviceCopy.pinsChanged;
		await this.save(operation);
		return this.result(operation);
	}

	/**
	 * 絵文字パックの一覧は項目を 1 つずつ書くので、配列の base と比べる resumeIfStale は使わない。
	 * 未送信の段ごとに読み直し、もう望んだ形（項目がある・項目が消えている）なら書かずに済ませる。
	 * 一覧を作る段が未送信のまま、ほかで一覧が作られていたら、Twemoji を書き足さないよう全体を止める。
	 * undefined を返したら、残りの段をそのまま書いてよい。
	 */
	private async resumeEmojiPacks(operation: ConcrntOperation): Promise<ConcrntPublishResult | undefined> {
		for (const step of operation.steps) {
			if (step.state !== 'prepared') continue;
			const document = JSON.parse(step.document) as WireDocument;
			if (step.id === 'record') {
				if (!await this.emojiListExists()) break;
				operation.status = 'cancelled';
				operation.error = serviceCopy.emojiPacksChanged;
				await this.save(operation);
				return this.result(operation);
			}
			const items = await this.emojiPackageItems();
			const settled = step.id === 'entry' ? items.some(item => item.key === document.key)
				: step.id === 'delete' ? !items.some(item => item.key === document.value) : false;
			if (settled) step.state = 'confirmed';
		}
		this.check();
		if (!operation.steps.every(step => step.state === 'confirmed')) return undefined;
		operation.status = 'complete';
		delete operation.error;
		await this.save(operation);
		return this.result(operation);
	}

	/**
	 * リストの項目は 1 つずつ書くので、配列の base と比べる resumeIfStale は使わない。
	 * 未送信の段ごとに読み直し、もう望んだ形（項目がある・項目が消えている）なら書かずに済ませる。
	 * undefined を返したら、残りの段をそのまま書いてよい。
	 */
	private async resumeListItem(operation: ConcrntOperation): Promise<ConcrntPublishResult | undefined> {
		for (const step of operation.steps) {
			if (step.state !== 'prepared') continue;
			const document = JSON.parse(step.document) as WireDocument;
			const key = step.id === 'entry' ? document.key : step.id.startsWith('delete') && typeof document.value === 'string' ? document.value : undefined;
			if (!key) continue;
			const entries = await this.getListEntries(key.slice(0, key.lastIndexOf('/')));
			if (step.id === 'entry' ? entries.some(entry => entry.key === key) : !entries.some(entry => entry.key === key)) step.state = 'confirmed';
		}
		this.check();
		if (!operation.steps.every(step => step.state === 'confirmed')) return undefined;
		operation.status = 'complete';
		delete operation.error;
		await this.save(operation);
		return this.result(operation);
	}

	/**
	 * リストを作る・直す・消すの未送信の再開。書く前に読み直す。
	 * 直す：いまが送る中身なら済み、記録した base なら書く、ほかで変わっていた・消えていたら書かずに止める（作り直さない）。
	 * 作る：まだ無ければ書く。同じ中身があれば済み、違えば止める。消す：もう無ければ済み。
	 * undefined を返したら、そのまま書いてよい。
	 */
	private async resumeList(operation: ConcrntOperation): Promise<ConcrntPublishResult | undefined> {
		const step = operation.steps.find(item => item.state === 'prepared');
		if (!step) return undefined;
		const document = JSON.parse(step.document) as WireDocument;
		const settle = async (error?: string): Promise<ConcrntPublishResult> => {
			if (error) {
				operation.status = 'cancelled';
				operation.error = error;
			} else {
				step.state = 'confirmed';
				operation.status = 'complete';
				delete operation.error;
			}
			await this.save(operation);
			return this.result(operation);
		};
		if (step.id === 'delete' || step.id.startsWith('delete:')) {
			// 送り直しでも、消すリストとどの段の値も確かめ直し（外れていれば送らない）、送る直前に範囲を読み直す（id の頭が同じ兄弟を消さない）。
			const uri = this.deletingList(operation);
			const range = operation.steps.find(item => item.id === 'delete' && item.state === 'prepared');
			if (range) {
				// 範囲の段（裁定 31 より前の古い記録）は送らない：ConcrntApi.commit が `*` の消しを必ず断る。
				// もう無ければ済みにし、残っていれば記録の段（数・id・document）を変えられないので、記録を取り消してもう一度消してもらう（裁定 28）。
				const gone = await this.listGone(uri);
				this.check();
				if (!gone) return settle(serviceCopy.listDeleteChanged);
				range.state = 'confirmed';
			}
			// 1 つずつの段：範囲を読み切れたときだけ、もう無い鍵を送らずに済みにする。
			const scan = await this.scanRange(uri);
			this.check();
			const present = new Set(scan.keys);
			for (const item of operation.steps) {
				if (item.state !== 'prepared' || !item.id.startsWith('delete:')) continue;
				const value = (JSON.parse(item.document) as WireDocument).value;
				if (scan.complete && typeof value === 'string' && !present.has(value)) item.state = 'confirmed';
			}
			if (!operation.steps.every(item => item.state === 'confirmed')) return undefined;
			operation.status = 'complete';
			delete operation.error;
			await this.save(operation);
			return this.result(operation);
		}
		if (step.id !== 'record' || !document.key) return undefined;
		const current = await this.readList(document.key);
		this.check();
		const now = current ? stable(valueOf(current.value)) : undefined;
		if (step.base === undefined) {
			if (!current) return undefined;
			return now === stable(document.value) ? settle() : settle(serviceCopy.listChanged);
		}
		if (!current) return settle(serviceCopy.listGone);
		if (now === stable(document.value)) return settle();
		if (now === stable(JSON.parse(step.base))) return undefined;
		return settle(serviceCopy.listChanged);
	}

	async retryOperation(operation: ConcrntOperation): Promise<ConcrntPublishResult> {
		this.validateOperation(operation);
		if (operation.steps.some(step => step.state === 'unknown' || step.state === 'submitting')) throw new Error(serviceCopy.resultUnknown);
		if (operation.type === 'pinned-lists') {
			const settled = await this.resumeIfStale(operation, () => this.readPins(operation.profile));
			if (settled) return settled;
		}
		if (operation.type === 'emoji-packs') {
			const settled = await this.resumeEmojiPacks(operation);
			if (settled) return settled;
		}
		if (operation.type === 'list-item') {
			const settled = await this.resumeListItem(operation);
			if (settled) return settled;
		}
		if (operation.type === 'list') {
			const result = await this.resumeList(operation) ?? await this.execute(operation);
			// 消す送り直しでも、消せたらピンを外す。
			const deleting = ConcrntService.deletedListUri(operation);
			return deleting && result.status === 'complete' ? this.afterListDeleted(operation.profile, deleting, result) : result;
		}
		if (['post', 'reply', 'quote'].includes(operation.type)) {
			const recordStep = operation.steps.find(step => step.id === 'record');
			const document = recordStep ? JSON.parse(recordStep.document) as WireDocument : undefined;
			if (!document) throw new Error(serviceCopy.postRecordUnknown);
			// Records written before the visibility field existed were always strict public posts.
			const visibility = operation.visibility ?? 'public';
			if (operation.type === 'reply' && visibility === 'public') {
				const original = stringOf(valueOf(document.value).targetURI);
				const source = original ? await this.target(original) : undefined;
				if (!source || stable([...(source.document.distributes ?? [])].sort()) !== stable([...(document.distributes ?? [])].sort())) throw new Error(serviceCopy.replyDestinationChanged);
			}
			await this.publicDestinations({ profile: operation.profile, postHome: false, destinations: document.distributes, visibility });
			const association = operation.steps.find(step => step.id === 'association' && step.state === 'prepared');
			if (association) {
				const targetUri = (JSON.parse(association.document) as WireDocument).associate;
				if (!targetUri || (await this.target(targetUri, visibility)).domain !== association.domain) throw new Error(serviceCopy.sourceServerChanged);
			}
		}
		return this.execute(operation);
	}

	async addReaction(message: ConcrntMessage | string, emoji: ConcrntEmoji, profile: string): Promise<ConcrntPublishResult> {
		this.check();
		const uri = typeof message === 'string' ? message : message.key ?? message.uri;
		resourceUri(uri);
		const document = await this.readDocument(uri);
		// Counts carry only the image URL; reuse the name another reactor sent with it.
		if (publicHttps(emoji.imageUrl) && !emoji.shortcode) emoji = { ...emoji, shortcode: (await this.getReactionUsers(uri, emoji.imageUrl, 1).catch(() => null))?.shortcode ?? '' };
		if (!publicHttps(emoji.imageUrl) || !emoji.shortcode) throw new Error(serviceCopy.checkReaction);
		const domain = await this.api.resolveDomain(resourceUri(uri).hostname);
		const existing = await this.api.getAssociationsAll(uri, { author: this.ccid, schema: CONCRNT_SCHEMAS.reaction, variant: emoji.imageUrl }, domain);
		if (existing.some(sd => valueOf(parseSigned(sd).value).imageUrl === emoji.imageUrl)) throw new Error(serviceCopy.reactionAlreadySent);
		const operation = this.operation('reaction', profile);
		operation.steps.push(this.step('reaction', {
			kind: 'association', schema: CONCRNT_SCHEMAS.reaction, author: this.ccid, associate: uri, associationVariant: emoji.imageUrl,
			value: { shortcode: emoji.shortcode, imageUrl: emoji.imageUrl, ...(profile !== 'main' ? { profileURI: concrntProfileUri(this.ccid, profile) } : {}) },
			distributes: [concrntTimelineUri(this.ccid, profile, 'activity'), concrntTimelineUri(document.author, profileOf(document.author, document), 'notify')], createdAt: new Date(operation.createdAt),
		}, domain));
		return this.execute(operation, true);
	}

	async removeReaction(associationUri: string): Promise<ConcrntPublishResult> {
		this.check();
		if (resourceUri(associationUri).protocol !== 'ccfs:') throw new Error(serviceCopy.invalidReactionToRemove);
		const document = await this.api.getDocument<unknown>(associationUri, undefined, { cache: 'no-cache' });
		if (document.author !== this.ccid || document.kind !== 'association' || document.schema !== CONCRNT_SCHEMAS.reaction) throw new Error(serviceCopy.removeOwnOnly);
		const domain = await this.api.resolveDomain(resourceUri(associationUri).hostname);
		const operation = this.operation('delete-reaction', profileOf(this.ccid, document));
		operation.steps.push(this.step('delete', { kind: 'delete', schema: CONCRNT_SCHEMAS.delete, author: this.ccid, value: associationUri, createdAt: new Date(operation.createdAt) }, domain));
		return this.execute(operation, true);
	}

	async prepareImageUpload(file: File, options: ConcrntUploadOptions): Promise<ConcrntUploadTicket> {
		this.check(options.signal);
		if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || !file.size) throw new Error(serviceCopy.chooseImage);
		await this.publicDestinations(options);
		const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
		this.check(options.signal);
		const sha256 = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
		const response = await this.api.callConcrntApi<{ content: { url: string; file: { url: string } } }>(this.domain, 'net.concrnt.storage.presign', {}, {
			method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentType: file.type, size: file.size, sha256 }), signal: options.signal ?? this.options.signal,
		});
		this.check(options.signal);
		const uploadUrl = publicHttps(response.content?.url);
		const fileUrl = publicHttps(response.content?.file?.url);
		if (!uploadUrl || !fileUrl) throw new Error(serviceCopy.uploadTargetUnknown);
		const ticket = { uploadUrl, fileUrl, contentType: file.type, sha256, size: file.size };
		this.uploadTickets.set(ticket, { file, snapshot: stable(ticket) });
		return ticket;
	}

	async uploadPreparedImage(file: File, ticket: ConcrntUploadTicket, options: ConcrntUploadOptions): Promise<ConcrntMedia> {
		this.check(options.signal);
		const issued = this.uploadTickets.get(ticket);
		if (!issued || issued.file !== file || issued.snapshot !== stable(ticket)) throw new Error(serviceCopy.uploadRetry);
		// A ticket is single use. An aborted PUT is not automatically retried.
		this.uploadTickets.delete(ticket);
		await this.publicDestinations(options);
		this.check(options.signal);
		const signals = [this.options.signal, options.signal].filter((signal): signal is AbortSignal => Boolean(signal));
		const signal = signals.length ? AbortSignal.any(signals) : undefined;
		const response = await (this.options.uploadFetch ?? globalThis.fetch)(ticket.uploadUrl, {
			method: 'PUT', headers: { 'Content-Type': ticket.contentType }, body: file, signal,
			credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
		});
		this.check(options.signal);
		if (!response.ok) throw new Error(serviceCopy.uploadFailed);
		return { url: ticket.fileUrl, type: ticket.contentType, alt: file.name };
	}

	async uploadImage(file: File, options: ConcrntUploadOptions): Promise<ConcrntMedia> {
		const ticket = await this.prepareImageUpload(file, options);
		return this.uploadPreparedImage(file, ticket, options);
	}
}
