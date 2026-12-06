/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-25): カスタム絵文字ポータル（キャンバス HataFeedEmojiManage*・HataFeedEmojiZip*）の形と決まり。
// 使えるのは、管理者と「カスタム絵文字の管理」のロール権限を持つ人（利用者の裁定）。サーバーの API の権限と同じ。

import type * as Misskey from 'cherrypick-js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const portalDataCopy = i18n.ts._hata._hatafeed._portalData;
const portalDataCopyX = i18n.tsx._hata._hatafeed._portalData;

/** ポータルの住所（シェルの中の HataFeed の絵文字タブ） */
export const HATAFEED_PORTAL_PATH = '/hatafeed?tab=emoji&portal=1';

export type PortalEmoji = Misskey.entities.EmojiDetailedAdmin;
export type PortalRole = { id: string; name: string };
export type PortalRemoteEmoji = { id: string; name: string; host: string | null; url: string; category: string | null; aliases: string[]; license: string | null };

/** 画面で直す値。タグは空白で区切った文字 */
export type PortalValues = { name: string; category: string; tags: string; license: string; isSensitive: boolean; localOnly: boolean; roles: PortalRole[] };

/** 絵文字を、申請でなく直接追加できる人（利用者の裁定：権限がある人は全員） */
export function canManageEmoji(): boolean {
	return $i != null && ($i.isAdmin === true || ($i.policies as Record<string, unknown> | undefined)?.canManageCustomEmojis === true);
}

/** HataFeed を開ける人（シェルの出し分けと同じ） */
export function canOpenHataFeed(): boolean {
	return $i != null && ($i.isAdmin === true || $i.isModerator === true || ($i.policies as Record<string, unknown> | undefined)?.canAccessHataFeed === true);
}

/** 左の一覧（カテゴリ・サーバー）を、たたんでいるときに見せる数（先頭の「すべて」を含む） */
export const PORTAL_LIST_SHOW = 5;

export const PORTAL_NAME = /^[a-zA-Z0-9_]+$/u;

export function splitTags(text: string): string[] {
	return [...new Set(text.split(/[\s、,]+/u).map(item => item.trim()).filter(Boolean))];
}

export function portalValues(emoji: PortalEmoji): PortalValues {
	return { name: emoji.name, category: emoji.category ?? '', tags: emoji.aliases.join(' '), license: emoji.license ?? '', isSensitive: emoji.isSensitive, localOnly: emoji.localOnly, roles: emoji.roleIdsThatCanBeUsedThisEmojiAsReaction };
}

const sameList = (left: readonly string[], right: readonly string[]): boolean => left.length === right.length && left.every((item, index) => item === right[index]);

/** 変わったところだけ（サーバーの update の引数の形） */
export function portalChanges(emoji: PortalEmoji, values: PortalValues): Record<string, unknown> | null {
	const base = portalValues(emoji);
	const changes: Record<string, unknown> = {};
	if (values.name !== base.name) changes.name = values.name;
	if (values.category.trim() !== base.category) changes.category = values.category.trim() || null;
	if (!sameList(splitTags(values.tags), emoji.aliases)) changes.aliases = splitTags(values.tags);
	if (values.license.trim() !== base.license.trim()) changes.license = values.license.trim() || null;
	if (values.isSensitive !== base.isSensitive) changes.isSensitive = values.isSensitive;
	if (values.localOnly !== base.localOnly) changes.localOnly = values.localOnly;
	if (!sameList(values.roles.map(role => role.id), base.roles.map(role => role.id))) changes.roleIdsThatCanBeUsedThisEmojiAsReaction = values.roles.map(role => role.id);
	return Object.keys(changes).length > 0 ? changes : null;
}

/** 名前の誤り。空文字は誤りなし */
export function portalNameError(name: string, taken: boolean): string {
	if (!PORTAL_NAME.test(name)) return portalDataCopy.nameInvalid;
	if (name.length > 128) return portalDataCopy.nameTooLong;
	return taken ? portalDataCopy.nameTaken : '';
}

/** 使える名前に直す（使えない文字は _ に。重なるときは番号を付ける） */
export function fixEmojiName(source: string, taken: (name: string) => boolean): string {
	const base = source.replace(/[^a-zA-Z0-9_]+/gu, '_').replace(/^_+|_+$/gu, '').slice(0, 120) || 'emoji';
	let name = base;
	for (let index = 2; taken(name); index++) name = `${base}_${index}`;
	return name;
}

/** リモートの絵文字の名前の候補（「:名前_サーバー:」） */
export function remoteEmojiName(emoji: { name: string; host: string | null }, taken: (name: string) => boolean): string {
	const host = (emoji.host ?? '').split('.')[0].replace(/[^a-zA-Z0-9_]+/gu, '_');
	return fixEmojiName(host ? `${emoji.name}_${host}` : emoji.name, taken);
}

/** リモートから追加するときの、はじめの出典 */
export function remoteLicense(emoji: { license: string | null; host: string | null }): string {
	const license = emoji.license?.trim() ?? '';
	return license === '' ? '' : emoji.host ? portalDataCopyX.licenseFrom({ license, host: emoji.host }) : license;
}

// ---- 一覧のしぼり込み

export type PortalFlag = 'nolic' | 'sens' | 'loc' | 'role';
export type PortalSort = 'new' | 'updated' | 'name' | 'cat' | 'lic';
export type PortalWhen = '*' | 'week' | 'month' | 'old';

export const PORTAL_FLAGS: readonly { id: PortalFlag; label: string; icon: HataFeedIconName }[] = [
	{ id: 'nolic', label: portalDataCopy.noSource, icon: 'license' },
	{ id: 'sens', label: portalDataCopy.sensitive, icon: 'eyeOff' },
	{ id: 'loc', label: portalDataCopy.serverOnly, icon: 'homeSmall' },
	{ id: 'role', label: portalDataCopy.roleLimited, icon: 'lock' },
];
export const PORTAL_SORTS: readonly { id: PortalSort; label: string }[] = [
	{ id: 'new', label: portalDataCopy.sortNew }, { id: 'updated', label: portalDataCopy.sortUpdated }, { id: 'name', label: portalDataCopy.sortName }, { id: 'cat', label: portalDataCopy.sortCategory }, { id: 'lic', label: portalDataCopy.sortLicense },
];
export const PORTAL_WHENS: readonly { id: PortalWhen; label: string }[] = [
	{ id: '*', label: portalDataCopy.all }, { id: 'week', label: portalDataCopy.pastWeek }, { id: 'month', label: portalDataCopy.pastMonth }, { id: 'old', label: portalDataCopy.older },
];

export function hasPortalFlag(emoji: PortalEmoji, flag: PortalFlag): boolean {
	if (flag === 'nolic') return !emoji.license?.trim();
	if (flag === 'sens') return emoji.isSensitive;
	if (flag === 'loc') return emoji.localOnly;
	return emoji.roleIdsThatCanBeUsedThisEmojiAsReaction.length > 0;
}

/** 「PNG」「GIF」など */
export function emojiTypeLabel(type: string | null): string {
	const name = (type ?? '').split('/').pop() ?? '';
	if (name === '') return portalDataCopy.unknown;
	if (name === 'jpeg') return 'JPEG';
	if (name === 'webp') return 'WebP';
	return name === 'x-icon' ? 'ICO' : name.toUpperCase();
}

export type PortalFilter = { category: string; flag: PortalFlag | ''; type: string; when: PortalWhen; query: string; sort: PortalSort };

const DAY = 24 * 60 * 60 * 1000;

export function matchesPortal(emoji: PortalEmoji, filter: PortalFilter, now = Date.now()): boolean {
	if (filter.category !== '*' && (emoji.category ?? '') !== filter.category) return false;
	if (filter.flag !== '' && !hasPortalFlag(emoji, filter.flag)) return false;
	if (filter.type !== '*' && emojiTypeLabel(emoji.type) !== filter.type) return false;
	if (filter.when !== '*') {
		const age = emoji.updatedAt == null ? Number.POSITIVE_INFINITY : now - new Date(emoji.updatedAt).getTime();
		if (filter.when === 'week' ? age > 7 * DAY : filter.when === 'month' ? age > 30 * DAY : age <= 30 * DAY) return false;
	}
	const query = filter.query.toLowerCase().replace(/:/gu, '').trim();
	return query === '' || [emoji.name, emoji.aliases.join(' '), emoji.license ?? '', emoji.category ?? ''].join(' ').toLowerCase().includes(query);
}

export function sortPortal(list: readonly PortalEmoji[], sort: PortalSort): PortalEmoji[] {
	const compare = (left: string, right: string) => left.localeCompare(right, 'ja');
	// 空のもの（カテゴリなし・出典なし）は最後
	const last = (value: string | null) => value?.trim() ? `0${value}` : '1';
	const rows = [...list];
	if (sort === 'name') return rows.sort((a, b) => compare(a.name, b.name));
	if (sort === 'cat') return rows.sort((a, b) => compare(last(a.category), last(b.category)) || compare(a.name, b.name));
	if (sort === 'lic') return rows.sort((a, b) => compare(last(a.license), last(b.license)) || compare(a.name, b.name));
	if (sort === 'updated') return rows.sort((a, b) => (b.updatedAt ?? '') < (a.updatedAt ?? '') ? -1 : 1);
	return rows.sort((a, b) => a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

// ---- 読み込み

const PAGE = 100;
const PARALLEL = 4;

type ListResponse = { emojis: PortalEmoji[]; count: number; allCount: number; allPages: number };

async function loadPage(page: number): Promise<ListResponse> {
	return await misskeyApi('v2/admin/emoji/list', { query: { hostType: 'local' }, limit: PAGE, page, sortKeys: ['-id'] }) as ListResponse;
}

/** このサーバーの絵文字を全部読む。途中でも、読めたところまで渡す */
export async function loadLocalEmojis(onPart: (list: PortalEmoji[], total: number) => void): Promise<void> {
	const first = await loadPage(1);
	const pages = new Map<number, PortalEmoji[]>([[1, first.emojis]]);
	const flush = () => {
		// 途中の抜けで並びが入れ替わらないよう、続いているところまで
		const list: PortalEmoji[] = [];
		for (let page = 1; pages.has(page); page++) list.push(...pages.get(page)!);
		onPart([...new Map(list.map(emoji => [emoji.id, emoji])).values()], first.allCount);
	};
	flush();
	for (let start = 2; start <= first.allPages; start += PARALLEL) {
		const numbers = Array.from({ length: Math.min(PARALLEL, first.allPages - start + 1) }, (_, index) => start + index);
		const loaded = await Promise.all(numbers.map(loadPage));
		numbers.forEach((page, index) => pages.set(page, loaded[index].emojis));
		flush();
	}
}

/** 新しく追加したものだけ読む */
export async function loadNewestEmojis(): Promise<PortalEmoji[]> { return (await loadPage(1)).emojis; }

export async function loadRemoteTotal(): Promise<number> {
	return (await misskeyApi('v2/admin/emoji/list', { query: { hostType: 'remote' }, limit: 1 }) as ListResponse).allCount;
}

export type PortalHost = { host: string; count: number };

export async function loadRemoteHosts(query: string): Promise<PortalHost[]> {
	return await misskeyApi('hata/emoji-portal/remote-hosts' as never, { query: query.trim() || null, limit: 30 } as never) as unknown as PortalHost[];
}

export const REMOTE_PAGE = 60;

export async function loadRemoteEmojis(params: { query: string; host: string | null; untilId?: string }): Promise<PortalRemoteEmoji[]> {
	return await misskeyApi('admin/emoji/list-remote', { query: params.query.trim() || null, host: params.host, limit: REMOTE_PAGE, ...(params.untilId ? { untilId: params.untilId } : {}) }) as unknown as PortalRemoteEmoji[];
}

// ---- まとめて追加

export type PortalImportItem = {
	key: string;
	zipPath?: string;
	remoteEmojiId?: string;
	fileId?: string;
	name: string;
	category: string | null;
	aliases: string[];
	license: string | null;
	isSensitive: boolean;
	localOnly: boolean;
	roleIdsThatCanBeUsedThisEmojiAsReaction: string[];
	overwrite: boolean;
};
export type PortalImportResult = { key: string; ok: boolean; emojiId: string | null; error: string | null };

export async function importEmojis(token: string | null, items: PortalImportItem[]): Promise<PortalImportResult[]> {
	return await misskeyApi('hata/emoji-portal/import' as never, { token, items } as never) as unknown as PortalImportResult[];
}

const ERRORS: Record<string, string> = {
	DUPLICATE_NAME: portalDataCopy.nameTaken,
	SAME_NAME_EMOJI_EXISTS: portalDataCopy.nameTaken,
	UNSUPPORTED_FILE_TYPE: portalDataCopy.unsupportedType,
	TOO_LARGE: portalDataCopy.tooLarge,
	NOT_FOUND: portalDataCopy.notFound,
	NO_SUCH_FILE: portalDataCopy.notFound,
	NO_SUCH_EMOJI: portalDataCopy.noSuchEmoji,
	DOWNLOAD_FAILED: portalDataCopy.downloadFailed,
	INVALID_ZIP: portalDataCopy.invalidZip,
	TOO_MANY_ENTRIES: portalDataCopy.tooManyEntries,
	NO_IMAGE: portalDataCopy.noImage,
	ZIP_EXPIRED: portalDataCopy.zipExpired,
	ROLE_PERMISSION_DENIED: portalDataCopy.permissionDenied,
	RATE_LIMIT_EXCEEDED: portalDataCopy.rateLimited,
};

/** 1件ずつの結果の誤り（サーバーの誤りと同じ形にする） */
export function portalFailure(code: string | null): Error { return Object.assign(new Error(code ?? 'FAILED'), { code }); }

/** サーバーの誤りを、画面の言葉に */
export function portalErrorText(failure: unknown, fallback = portalDataCopy.failed): string {
	const code = typeof failure === 'string' ? failure : (failure as { code?: string } | null)?.code;
	return (code != null && ERRORS[code]) || fallback;
}

// ---- ZIP

export type PortalZipEntry = {
	path: string;
	fileName: string;
	folder: string | null;
	image: boolean;
	tooLarge: boolean;
	type: string | null;
	size: number;
	width: number | null;
	height: number | null;
	animated: boolean;
	preview: string | null;
	hasMeta: boolean;
	name: string;
	category: string | null;
	aliases: string[];
	license: string | null;
	isSensitive: boolean;
	localOnly: boolean;
};
export type PortalZip = { token: string; hasMeta: boolean; entries: PortalZipEntry[] };

/** 手元の ZIP を預ける。送った割合（0〜1）を知らせる */
export async function uploadEmojiZip(file: File, onProgress: (ratio: number) => void): Promise<PortalZip> {
	const { apiUrl } = await import('@@/js/config.js');
	return await new Promise<PortalZip>((resolve, reject) => {
		const body = new FormData();
		// 鍵は、ファイルより前に置く（サーバーは先に本人を確かめてから受け取る）
		body.append('i', $i?.token ?? '');
		body.append('file', file, file.name);
		const request = new XMLHttpRequest();
		request.open('POST', `${apiUrl}/hata/emoji-portal/zip-upload`, true);
		request.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
		request.onerror = () => reject(new Error('network'));
		request.onload = () => {
			if (request.status === 413) { reject({ code: 'ZIP_TOO_BIG' }); return; }
			try {
				const response = JSON.parse(request.responseText) as PortalZip & { error?: { code: string } };
				if (request.status === 200) resolve(response);
				else reject(response.error ?? new Error(String(request.status)));
			} catch {
				reject(new Error(String(request.status)));
			}
		};
		request.send(body);
	});
}

/** 自分のドライブの ZIP を預ける */
export async function openEmojiZip(fileId: string): Promise<PortalZip> {
	return await misskeyApi('hata/emoji-portal/zip-open' as never, { fileId } as never) as unknown as PortalZip;
}
