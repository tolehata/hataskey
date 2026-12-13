/* SPDX-License-Identifier: AGPL-3.0-only */
import * as mfm from 'mfm-js';
import type * as Misskey from 'cherrypick-js';
import type { ConcrntCfmNode } from './cfm.js';
import type { ConcrntMedia, ConcrntMessage } from './types.js';
import { i18n } from '@/i18n.js';
import { extractUrlFromMfm } from '@/utility/extract-url-from-mfm.js';
import { getProxiedImageUrl, getStaticImageUrl } from '@/utility/media-proxy.js';

export type ConcrntContentPart = { type: 'text'; text: string } | { type: 'link' | 'image' | 'emoji'; text: string; url: string };

export function safeConcrntMediaUrl(value: string): string | null {
	try {
		const url = new URL(value);
		if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname) || url.hostname.includes(':') || /\.(?:local|localhost|internal)$/.test(url.hostname)) return null;
		return url.href;
	} catch { return null; }
}

export type ConcrntMediaKind = 'avatar' | 'static' | 'preview' | 'original' | 'emoji';

/**
 * 旗鯖fork: よその画像を Hataskey のメディアプロキシ経由の URL にする（利用者の IP を相手のサーバー・CDN に渡さない）。
 * safeConcrntMediaUrl を通ったものだけを、Hataskey が他所の画像に使う決まり（MkAvatar・MkMediaImage・MkCustomEmoji と同じ）で包む。通らなければ undefined。
 * 動く画像を止める設定のときの静止画は、呼ぶ側が 'static' を選ぶ（concrntAvatarUrl）。preferences をここで読むと循環するため。
 */
export function concrntProxiedMediaUrl(url: string | null | undefined, kind: ConcrntMediaKind): string | undefined {
	const safe = url ? safeConcrntMediaUrl(url) : null;
	if (!safe) return undefined;
	switch (kind) {
		case 'static': return getStaticImageUrl(safe);
		case 'preview': return getProxiedImageUrl(safe, 'preview');
		case 'emoji': return getProxiedImageUrl(safe, 'emoji');
		case 'avatar': return getProxiedImageUrl(safe, 'avatar');
		default: return getProxiedImageUrl(safe);
	}
}

/** CFM links/images only. Preserve other syntax as text; never feed remote CFM into MFM or HTML. */
export function concrntContentParts(body: string, emojis: Record<string, { imageURL?: string }> = {}): ConcrntContentPart[] {
	const parts: ConcrntContentPart[] = [];
	const pattern = /(!?)\[([^\]\n]*)\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s<>]+)/g;
	let offset = 0;
	for (const match of body.matchAll(pattern)) {
		if (match.index > offset) parts.push({ type: 'text', text: body.slice(offset, match.index) });
		const url = safeConcrntMediaUrl(match[3] ?? match[4]);
		parts.push(url ? { type: match[1] === '!' ? 'image' : 'link', text: match[2] ?? match[4], url } : { type: 'text', text: match[0] });
		offset = match.index + match[0].length;
	}
	if (offset < body.length) parts.push({ type: 'text', text: body.slice(offset) });
	return parts.flatMap(part => {
		if (part.type !== 'text') return [part];
		const segments: ConcrntContentPart[] = [];
		let end = 0;
		for (const match of part.text.matchAll(/:([a-zA-Z0-9_]+):/g)) {
			const url = safeConcrntMediaUrl(emojis[match[1]]?.imageURL ?? '');
			if (!url) continue;
			if (match.index > end) segments.push({ type: 'text', text: part.text.slice(end, match.index) });
			segments.push({ type: 'emoji', text: match[0], url });
			end = match.index + match[0].length;
		}
		if (end < part.text.length) segments.push({ type: 'text', text: part.text.slice(end) });
		return segments;
	});
}

/** Never fall back to a CCID: identifiers are not display names. */
export function concrntDisplayName(name: string | undefined | null): string {
	return name?.trim() || i18n.ts._hata._concrnt._notification.unnamedUser;
}

const QUOTE_LINK = /\n*https:\/\/concrnt\.world\/post\/([A-Za-z0-9%._~-]+)\s*$/;

/** The quote format written by publish(): an optional trailing concrnt.world post link. */
export function concrntQuoteOf(body: string): { body: string; uri?: string } {
	const match = body.match(QUOTE_LINK);
	if (!match) return { body };
	try {
		const uri = decodeURIComponent(match[1]);
		return /^(?:cckv|ccfs):\/\/[^/\s]+\/\S+$/.test(uri) ? { body: body.slice(0, match.index).trimEnd(), uri } : { body };
	} catch { return { body }; }
}

/** Separate CFM images from the text flow so they open in the in-app media viewer. */
export function concrntBodyLayout(body: string, emojis: Record<string, { imageURL?: string }> = {}): { parts: ConcrntContentPart[]; images: { url: string; alt: string }[] } {
	const images: { url: string; alt: string }[] = [];
	const parts = concrntContentParts(body, emojis).filter(part => {
		if (part.type !== 'image') return true;
		images.push({ url: part.url, alt: part.text });
		return false;
	});
	while (parts.length && parts.at(-1)!.type === 'text' && !(parts.at(-1) as { text: string }).text.trim()) parts.pop();
	const last = parts.at(-1);
	if (last?.type === 'text') parts[parts.length - 1] = { type: 'text', text: last.text.trimEnd() };
	return { parts, images };
}

/** 投稿の絵文字のうち、安全な URL を持つものだけを Mfm の emojiUrls の形にする。 */
export function concrntEmojiUrls(emojis: Record<string, { imageURL?: string; animURL?: string }>): Record<string, string> {
	const urls: Record<string, string> = {};
	for (const [name, emoji] of Object.entries(emojis)) {
		const url = safeConcrntMediaUrl(emoji.imageURL ?? '') ?? safeConcrntMediaUrl(emoji.animURL ?? '');
		if (url) urls[name] = url;
	}
	return urls;
}

function mfmText(text: string): mfm.MfmText {
	return { type: 'text', props: { text } };
}

/**
 * よそから来た MFM を読み、Hataskey の Mfm に渡す形に直す。
 * - `clickable`（プラグイン向け）は動かさず、中の字だけにする。
 * - メンション・ハッシュタグは字のまま（Hataskey の人やタグの検索に結び付けない）。
 * - `safeConcrntMediaUrl` を通らない URL は字にし、リンクは中の字だけにする。
 * 入れ子の深さ・ほかの関数は Hataskey の Mfm の決まりに任せる。
 */
export function concrntMfmNodes(text: string): mfm.MfmNode[] {
	const walk = (nodes: mfm.MfmNode[]): mfm.MfmNode[] => nodes.flatMap((node): mfm.MfmNode[] => {
		switch (node.type) {
			case 'fn':
				if (node.props.name === 'clickable') return walk(node.children);
				return [{ ...node, children: walk(node.children) as mfm.MfmInline[] }];
			case 'mention':
				return [mfmText(node.props.acct)];
			case 'hashtag':
				return [mfmText(`#${node.props.hashtag}`)];
			case 'url':
				return safeConcrntMediaUrl(node.props.url) ? [node] : [mfmText(node.props.url)];
			case 'link':
				return safeConcrntMediaUrl(node.props.url) ? [{ ...node, children: walk(node.children) as mfm.MfmLink['children'] }] : walk(node.children);
			default:
				return 'children' in node && node.children ? [{ ...node, children: walk(node.children) } as mfm.MfmNode] : [node];
		}
	});
	return walk(mfm.parse(text));
}

/** URL のカードを出す URL。安全でないもの・画像として分けたもの（exclude）は飛ばす。 */
function firstPreviewUrl(urls: Iterable<string>, exclude: Iterable<string>): string | undefined {
	const skip = new Set(exclude);
	for (const url of urls) {
		const safe = safeConcrntMediaUrl(url);
		if (safe && !skip.has(url) && !skip.has(safe)) return safe;
	}
	return undefined;
}

/** MFM の本文の最初の URL（Hataskey のノートと同じく、silent なリンクは数えない）。 */
export function concrntFirstUrlInMfm(nodes: mfm.MfmNode[], exclude: Iterable<string> = []): string | undefined {
	return firstPreviewUrl(extractUrlFromMfm(nodes), exclude);
}

/** CFM の本文の最初の URL。画像（`![…](…)`）と、ネタバレ・畳み（押すまで隠れている所）の中は数えない。 */
export function concrntFirstUrlInCfm(nodes: ConcrntCfmNode[], exclude: Iterable<string> = []): string | undefined {
	const urls: string[] = [];
	const walk = (list: ConcrntCfmNode[]): void => {
		for (const node of list) {
			if (node.type === 'URL') urls.push(node.body);
			else if (node.type === 'Spoiler' || node.type === 'Details') continue;
			else if ('body' in node && Array.isArray(node.body)) walk(node.body);
		}
	};
	walk(nodes);
	return firstPreviewUrl(urls, exclude);
}

/** markdown・plaintext の本文（concrntBodyLayout の parts）の最初のリンク。画像は parts から分けてある。 */
export function concrntFirstUrlInParts(parts: ConcrntContentPart[], exclude: Iterable<string> = []): string | undefined {
	return firstPreviewUrl(parts.flatMap(part => part.type === 'link' ? [part.url] : []), exclude);
}

/**
 * 投稿の flag の読み方（ConcrntNote・プロフィールのページの格子で同じ）。
 * 字なら CW（本文と絵を畳む）。'sensitive' は CW ではなく、絵をすべてセンシティブにする印。
 */
export function concrntCwOf(message: Pick<ConcrntMessage, 'flag'>): string | undefined {
	return message.flag && message.flag !== 'sensitive' ? message.flag : undefined;
}

/** 添付をセンシティブとして扱うか。投稿の flag が 'sensitive' か、添付そのものに flag がある。 */
export function concrntMediaIsSensitive(message: Pick<ConcrntMessage, 'flag'>, media: Pick<ConcrntMedia, 'flag'>): boolean {
	return message.flag === 'sensitive' || Boolean(media.flag);
}

/** MkMediaList がアプリの中の画像の表示で開けるように、よその画像をドライブのファイルの形にする。 */
export function concrntDriveFiles(owner: { uri: string; createdAt: string }, media: (Pick<ConcrntMedia, 'url' | 'type' | 'thumbnailUrl' | 'alt' | 'blurhash'> & { sensitive: boolean })[]): Misskey.entities.DriveFile[] {
	return media.flatMap((item, index) => {
		const isImage = item.type.startsWith('image/');
		// 旗鯖fork: 画像は URL もサムネイルもメディアプロキシ経由（ビューアは url、MkMediaImage は thumbnailUrl を直に読む）。動画は画像用のプロキシに通せないので url は元のまま、サムネイルだけ通す。
		// 安全でない URL のものは、壊れた画像としてビューアに渡さず、並びから外す。
		const url = isImage ? concrntProxiedMediaUrl(item.url, 'original') : safeConcrntMediaUrl(item.url);
		if (!url) return [];
		return [{
			id: `concrnt:${owner.uri}:${index}`,
			createdAt: owner.createdAt,
			name: item.alt || item.url.split('/').pop() || 'concrnt-media',
			type: item.type,
			md5: '',
			size: 0,
			isSensitive: item.sensitive,
			blurhash: item.blurhash ?? null,
			properties: {},
			url,
			thumbnailUrl: concrntProxiedMediaUrl(item.thumbnailUrl ?? (isImage ? item.url : undefined), 'preview') ?? null,
			comment: item.alt || null,
			folderId: null,
			folder: null,
			userId: null,
			user: null,
		} as Misskey.entities.DriveFile];
	});
}

/** サムネイルが無い動画・音声・HLS。描いた時点で読むと IP が相手に届くので、押すまで読まない。 */
export function concrntNeedsPlayCover(file: Misskey.entities.DriveFile): boolean {
	return !file.type.startsWith('image/') && !file.thumbnailUrl;
}

/**
 * よそから来た MFM の書き手として Mfm に渡す形。host を持たせて、`:name:` を Hataskey の同じ名前の絵文字ではなく
 * emojiUrls（投稿の絵文字）から引かせる。`.invalid` は使われない名前（RFC 2606）。
 */
export const concrntMfmAuthor = { id: '', username: '', host: 'concrnt.invalid', name: null, avatarUrl: null, avatarBlurhash: null, avatarDecorations: [], emojis: {}, onlineStatus: 'unknown', isBot: false, isCat: false } as unknown as Misskey.entities.UserLite;

type ConcrntExternalRef = NonNullable<ConcrntMessage['external']>;

/** 出どころの印（Tabler）。 */
export function concrntOriginIcon(origin: ConcrntExternalRef['origin'] | undefined): string {
	return origin === 'bluesky' ? 'ti ti-brand-bluesky' : 'ti ti-world';
}

/** 出どころの読み上げ・ツールチップの字。 */
export function concrntOriginLabel(origin: ConcrntExternalRef['origin'] | undefined): string {
	return origin === 'bluesky' ? i18n.ts._hata._concrnt._note.fromBluesky : i18n.ts._hata._concrnt._note.fromActivityPub;
}

/** 元の投稿を開く URL。AP は投稿の URL、Bluesky は at:// を bsky.app の URL にする。 */
export function concrntExternalUrl(external: ConcrntExternalRef | undefined): string | undefined {
	if (!external) return undefined;
	if (external.origin === 'ap') return safeConcrntMediaUrl(external.noteUrl) ?? undefined;
	const match = external.atUri.match(/^at:\/\/([^/\s]+)\/app\.bsky\.feed\.post\/([^/\s]+)$/);
	if (!match) return undefined;
	return safeConcrntMediaUrl(`https://bsky.app/profile/${match[1]}/post/${match[2]}`) ?? undefined;
}

/** Shortcodes are rendered only when they match the CFM emoji grammar. */
export function concrntShortcode(value: string): string {
	return value.replace(/^:|:$/g, '').replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 100) || 'emoji';
}

export type ConcrntNotificationKind = 'reaction' | 'like' | 'reply' | 'reroute' | 'mention' | 'follow' | 'other';

// 旗鯖fork(2026-12-02): 名前のあとに続ける動作の文（ja「がリアクションしました」、en「 reacted」）。助詞や区切りも文に含める。
export function concrntNotificationAction(type: ConcrntNotificationKind): string {
	return i18n.ts._hata._concrnt._notification[type];
}
