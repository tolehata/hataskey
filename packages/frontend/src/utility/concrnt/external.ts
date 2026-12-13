/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { NotFoundError } from '@concrnt/client';
import { safeConcrntMediaUrl } from './content.js';
import type { ConcrntService } from './service.js';
import type { ConcrntMedia, ConcrntMessage } from './types.js';

export interface ConcrntExternalPost {
	origin: 'ap' | 'bluesky';
	url: string;
	authorName: string;
	authorHandle: string;
	authorAvatarUrl?: string;
	/** AP の MFM の元（_misskey_content）。無いときは undefined で、text だけを描く。 */
	mfm?: string;
	/** 生の HTML を含まない字。 */
	text: string;
	/** CW の字。 */
	summary?: string;
	sensitive: boolean;
	media: ConcrntMedia[];
	createdAt?: string;
}

type Ref = NonNullable<ConcrntMessage['external']>;
type Json = Record<string, unknown>;

const TTL = 5 * 60 * 1000;
const cache = new Map<string, { at: number; promise: Promise<ConcrntExternalPost | null> }>();

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => typeof v === 'string' && v.trim() ? v : undefined;
const list = (v: unknown): unknown[] => v == null ? [] : Array.isArray(v) ? v : [v];
const safe = (v: unknown): string | undefined => typeof v === 'string' ? (safeConcrntMediaUrl(v) ?? undefined) : undefined;

/** HTML は描かない。タグを落として字だけにする。 */
function htmlToText(html: string): string {
	const entities: Record<string, string> = { quot: '"', lt: '<', gt: '>', amp: '&', nbsp: ' ' };
	return html
		.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/p>/gi, '\n\n')
		.replace(/<[^>]*>/g, '')
		.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
			if (e[0] === '#') {
				const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
				try { return String.fromCodePoint(code); } catch { return ''; }
			}
			return entities[e.toLowerCase()] ?? m;
		})
		.replace(/[ \t]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

function apMedia(note: Json): ConcrntMedia[] {
	const fallback: Record<string, string> = { Image: 'image/*', Video: 'video/*', Audio: 'audio/*', Document: 'image/*' };
	const all = note.sensitive === true;
	return list(note.attachment).flatMap((a): ConcrntMedia[] => {
		if (!isObj(a) || typeof a.type !== 'string' || !fallback[a.type]) return [];
		const first = list(a.url).map(u => typeof u === 'string' ? u : isObj(u) ? u.href : undefined).find(Boolean);
		const url = safe(first);
		if (!url) return [];
		return [{ url, type: str(a.mediaType) ?? fallback[a.type], alt: str(a.name), blurhash: str(a.blurhash), flag: all || a.sensitive === true ? 'warn' : undefined }];
	});
}

async function fetchApi(service: ConcrntService, endpoint: string, uri: string): Promise<unknown> {
	return service.api.callConcrntApi<unknown>(service.domain, endpoint, { uri });
}

async function resolveAp(service: ConcrntService, ref: Extract<Ref, { origin: 'ap' }>): Promise<ConcrntExternalPost | null> {
	const note = await fetchApi(service, 'net.concrnt.activitypub.resolve', ref.noteUrl);
	if (!isObj(note)) return null;
	const mfm = str(note._misskey_content);
	const html = str(note.content);
	const text = html ? htmlToText(html) : (mfm ?? '');
	const actorUrl = ref.actorUrl ?? (typeof note.attributedTo === 'string' ? note.attributedTo : undefined);
	let actor: Json | null = null;
	if (actorUrl) {
		try {
			const got = await fetchApi(service, 'net.concrnt.activitypub.resolve', actorUrl);
			if (isObj(got)) actor = got;
		} catch { /* 書き手が取れなくても投稿は返す */ }
	}
	const host = URL.parse(actorUrl ?? ref.noteUrl)?.host ?? '';
	const username = str(actor?.preferredUsername);
	const icon = list(actor?.icon).find(isObj);
	const url = typeof note.url === 'string' ? safeConcrntMediaUrl(note.url) : null;
	return {
		origin: 'ap',
		url: url ?? ref.noteUrl,
		authorName: str(actor?.name) ?? username ?? host,
		authorHandle: username ? `@${username}@${URL.parse(str(actor?.id) ?? actorUrl ?? '')?.host ?? host}` : (host ? `@${host}` : ''),
		authorAvatarUrl: icon ? safe(icon.url) : undefined,
		mfm,
		text,
		summary: str(note.summary),
		sensitive: note.sensitive === true,
		media: apMedia(note),
		createdAt: str(note.published),
	};
}

// Bluesky のラベル → コンカレの flag（公式アプリと同じ並び。先に並ぶものを優先する）。
const LABEL_FLAGS: [string, string][] = [['porn', 'porn'], ['graphic-media', 'hard'], ['gore', 'hard'], ['nudity', 'nude'], ['sexual', 'warn'], ['!hide', 'warn'], ['!warn', 'warn']];

function bskyFlag(post: Json, record: Json): string | undefined {
	const vals = new Set<string>();
	for (const l of list(post.labels)) if (isObj(l) && !l.neg && typeof l.val === 'string') vals.add(l.val);
	const self = isObj(record.labels) ? list(record.labels.values) : [];
	for (const l of self) if (isObj(l) && typeof l.val === 'string') vals.add(l.val);
	return LABEL_FLAGS.find(([label]) => vals.has(label))?.[1];
}

async function resolveBluesky(service: ConcrntService, ref: Extract<Ref, { origin: 'bluesky' }>): Promise<ConcrntExternalPost | null> {
	const post = await fetchApi(service, 'world.concrnt.atproto.resolve', ref.atUri);
	if (!isObj(post) || !isObj(post.record) || !isObj(post.author)) return null;
	const record = post.record;
	const flag = bskyFlag(post, record);
	const embed = isObj(post.embed) ? post.embed : {};
	const inner = isObj(embed.media) ? embed.media : {};
	const media: ConcrntMedia[] = [];
	const playlist = str(embed.playlist) ? embed : str(inner.playlist) ? inner : null;
	if (playlist) {
		const url = safe(playlist.playlist);
		if (url) media.push({ url, type: 'application/vnd.apple.mpegurl', thumbnailUrl: safe(playlist.thumbnail), alt: str(playlist.alt), flag });
	} else {
		for (const image of list(embed.images ?? inner.images)) {
			if (!isObj(image)) continue;
			const url = safe(image.fullsize);
			if (!url) continue;
			const ext = url.match(/@(\w+)$/)?.[1];
			media.push({ url, type: ext ? `image/${ext}` : 'image/*', thumbnailUrl: safe(image.thumb), alt: str(image.alt), flag });
		}
	}
	const handle = str(post.author.handle) ?? '';
	const rkey = ref.atUri.match(/^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/);
	return {
		origin: 'bluesky',
		url: rkey ? `https://bsky.app/profile/${handle || rkey[1]}/post/${rkey[2]}` : 'https://bsky.app/',
		authorName: str(post.author.displayName) ?? handle,
		authorHandle: handle ? `@${handle}` : '',
		authorAvatarUrl: safe(post.author.avatar),
		text: str(record.text) ?? '',
		sensitive: !!flag,
		media,
		createdAt: str(record.createdAt) ?? str(post.indexedAt),
	};
}

/** 本物の NotFoundError（name は 'Error' のまま）と、network の status 404 の形。 */
function isNotFound(error: unknown): boolean {
	if (error instanceof NotFoundError) return true;
	const detail = error as { code?: unknown; status?: unknown } | null;
	return detail?.code === 'network' && detail.status === 404;
}

/**
 * AP・Bluesky の投稿の中身をコンカレのサーバーで取る。取れない（404・つながらない）ときは null。
 * 結果は 5 分覚え、同じ URL を同時に二度取りに行かない。つながらない失敗は覚えない。
 */
export function resolveConcrntExternal(service: ConcrntService, ref: Ref): Promise<ConcrntExternalPost | null> {
	const key = `${service.domain}\n${ref.origin === 'ap' ? ref.noteUrl : ref.atUri}`;
	const hit = cache.get(key);
	if (hit && Date.now() - hit.at < TTL) return hit.promise;
	const promise: Promise<ConcrntExternalPost | null> = (ref.origin === 'ap' ? resolveAp(service, ref) : resolveBluesky(service, ref)).catch(error => {
		// 404 は null のまま覚える。ほかの失敗（つながらない等）は、まだ自分の分なら消して次に取り直せるようにする。
		if (!isNotFound(error) && cache.get(key)?.promise === promise) cache.delete(key);
		return null;
	});
	cache.set(key, { at: Date.now(), promise });
	return promise;
}
