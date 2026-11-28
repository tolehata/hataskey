/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): 絵文字の申請の書きかけ（この端末だけ）。置き場所と形は今までの下書き（hata-form-draft）と同じで、
// 旧いウィザードで残した書きかけも読める。キャンバスの「書きかけの確認」に、手順と保存した時刻を出す。

import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';

const TTL = 1000 * 60 * 60 * 24 * 30;
const MAX_DRAFTS = 32;

export type HataFeedEmojiFile = { id: string; name: string; url: string; size: number | null; width: number | null; height: number | null };
export type HataFeedEmojiRemote = { name: string; host: string | null; url: string; /** 直接追加するときに使う */ id?: string };

export type HataFeedEmojiDraft = {
	step: 1 | 2 | 3 | 4;
	source: 'image' | 'remote';
	file: HataFeedEmojiFile | null;
	remote: HataFeedEmojiRemote | null;
	name: string;
	/** '' はカテゴリなし */
	category: string;
	/** 新しいカテゴリを作るとき */
	newCategory: string | null;
	tags: string[];
	license: string;
	localOnly: boolean;
	isSensitive: boolean;
};

export function emptyEmojiDraft(): HataFeedEmojiDraft {
	return { step: 1, source: 'image', file: null, remote: null, name: '', category: '', newCategory: null, tags: [], license: '', localOnly: false, isSensitive: false };
}

/** 何か入れたか（空の書きかけは残さない） */
export function isMeaningfulEmojiDraft(draft: HataFeedEmojiDraft): boolean {
	return draft.file != null || draft.remote != null || draft.name.trim() !== '' || draft.license.trim() !== '' || draft.tags.length > 0 || (draft.newCategory ?? '').trim() !== '';
}

const text = (value: unknown): string => typeof value === 'string' ? value : '';
const numberOrNull = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const isHttp = (value: unknown): value is string => typeof value === 'string' && /^https?:\/\//iu.test(value);

function tagList(value: unknown): string[] {
	const list = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : text(value).split(/\s+/u);
	return [...new Set(list.map(item => item.trim()).filter(Boolean))].slice(0, 10);
}

/** 端末から読んだ値を直す。旧いウィザードの形（step 1〜2・tagsRaw・fileId）も受け付ける。 */
export function normalizeEmojiDraft(value: unknown): HataFeedEmojiDraft | null {
	if (value == null || typeof value !== 'object') return null;
	const raw = value as Record<string, unknown>;
	const source = raw.source === 'remote' || raw.sourceType === 'remote' ? 'remote' : 'image';
	const file = raw.file as Record<string, unknown> | null | undefined;
	const remote = raw.remote as Record<string, unknown> | null | undefined;
	const draft: HataFeedEmojiDraft = {
		step: ([1, 2, 3, 4] as const).find(step => step === raw.step) ?? 1,
		source,
		file: file && typeof file.id === 'string' && isHttp(file.url) ? { id: file.id, name: text(file.name), url: file.url, size: numberOrNull(file.size), width: numberOrNull(file.width), height: numberOrNull(file.height) }
			: typeof raw.fileId === 'string' && isHttp(raw.previewUrl) ? { id: raw.fileId, name: '', url: raw.previewUrl, size: null, width: null, height: null } : null,
		remote: remote && isHttp(remote.url) ? { name: text(remote.name), host: typeof remote.host === 'string' ? remote.host : null, url: remote.url, ...(typeof remote.id === 'string' ? { id: remote.id } : {}) }
			: source === 'remote' && isHttp(raw.originalUrl) ? { name: text(raw.name), host: typeof raw.remoteHost === 'string' ? raw.remoteHost : null, url: raw.originalUrl } : null,
		name: text(raw.name),
		category: text(raw.category),
		newCategory: typeof raw.newCategory === 'string' ? raw.newCategory : null,
		tags: tagList(raw.tags ?? raw.tagsRaw),
		license: text(raw.license),
		localOnly: raw.localOnly === true,
		isSensitive: raw.isSensitive === true,
	};
	// 画像が無いのに先の手順へは進めない
	if (draft.step > 1 && (source === 'image' ? draft.file : draft.remote) == null) draft.step = 1;
	return draft;
}

type Stored = { version: 1; updatedAt: number; data: unknown };

function storageKey(): `hataFormDrafts:${string}` { return `hataFormDrafts:${$i?.id ?? 'anonymous'}`; }

function readAll(): Record<string, Stored> {
	try {
		const parsed = miLocalStorage.getItemAsJson(storageKey()) as unknown;
		if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
		return Object.fromEntries(Object.entries(parsed as Record<string, Stored>).filter(([, item]) => item?.version === 1 && typeof item.updatedAt === 'number' && Date.now() - item.updatedAt <= TTL));
	} catch {
		return {};
	}
}

function writeAll(store: Record<string, Stored>): boolean {
	try {
		miLocalStorage.setItemAsJson(storageKey(), Object.fromEntries(Object.entries(store).sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, MAX_DRAFTS)));
		return true;
	} catch {
		return false;
	}
}

export function readEmojiDraft(id: string): { draft: HataFeedEmojiDraft; savedAt: number } | null {
	const stored = readAll()[id] as Stored | undefined;
	const draft = normalizeEmojiDraft(stored?.data);
	return stored && draft && isMeaningfulEmojiDraft(draft) ? { draft, savedAt: stored.updatedAt } : null;
}

export function writeEmojiDraft(id: string, draft: HataFeedEmojiDraft): boolean {
	const store = readAll();
	if (!isMeaningfulEmojiDraft(draft)) {
		if (!(id in store)) return true;
		return removeEmojiDraft(id);
	}
	return writeAll({ ...store, [id]: { version: 1, updatedAt: Date.now(), data: draft } });
}

export function removeEmojiDraft(id: string): boolean {
	const { [id]: _removed, ...rest } = readAll();
	return writeAll(rest);
}

/** 審査の書きかけなど、形の違う書きかけ。形の確認は使う側でする */
export function readDeviceDraft(id: string): unknown { return (readAll()[id] as Stored | undefined)?.data ?? null; }

export function writeDeviceDraft(id: string, data: unknown): boolean { return writeAll({ ...readAll(), [id]: { version: 1, updatedAt: Date.now(), data } }); }
