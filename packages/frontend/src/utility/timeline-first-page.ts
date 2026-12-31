/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// タイムラインの 1 ページ目を、待たずに出すための控え。
// - 控え: 同じタイムラインをもう一度開いたとき（タブの切り替えなど）に、直前の内容をすぐ出す。最新の内容は裏で取り、mergeFirstPage で合わせる。
// - 先取り: 前回の起動で最初に開いたタイムラインの要求を覚えておき、次の起動では画面の部品を待つ間に送っておく。
// 控えはメモリの中だけに置く。端末に残すのは、先取りする要求の形（タイムラインの種類と絞り込み）だけで、ノートは残さない。

import { miLocalStorage } from '@/local-storage.js';

type Identified = { id: string };

/** これより古い控えは使わない（新しい投稿とのあいだが空きすぎて、出してもすぐ入れ替わる） */
export const FIRST_PAGE_MAX_AGE_MS = 5 * 60 * 1000;
/** 取り直す 1 ページ目（paginator.ts の FIRST_FETCH_LIMIT）と同じ数。多く控えても、はみ出した分は最新に合わせられない */
export const FIRST_PAGE_MAX_ITEMS = 15;
const MAX_PAGES = 8;
/** 先取りした結果を使ってよい時間。これを過ぎたら普通に取り直す */
export const BOOT_REQUEST_MAX_AGE_MS = 15 * 1000;

const pages = new Map<string, { items: readonly Identified[]; at: number }>();
let epoch = 0;

/** 控えの世代。clearFirstPages のたびに進む。前の世代に取った一覧は控えにしない */
export function firstPageEpoch(): number {
	return epoch;
}

export function firstPageKey(endpoint: string, params: unknown): string {
	return JSON.stringify([endpoint, params]);
}

export function saveFirstPage(key: string, items: readonly Identified[], now = Date.now()): void {
	pages.delete(key);
	if (items.length === 0) return;
	pages.set(key, { items: items.slice(0, FIRST_PAGE_MAX_ITEMS), at: now });
	for (const oldest of pages.keys()) {
		if (pages.size <= MAX_PAGES) break;
		pages.delete(oldest);
	}
}

export function readFirstPage<T extends Identified>(key: string, now = Date.now()): T[] | null {
	const page = pages.get(key);
	if (page == null) return null;
	if (now - page.at > FIRST_PAGE_MAX_AGE_MS) {
		pages.delete(key);
		return null;
	}
	return page.items.slice() as T[];
}

/** 削除されたノートを、どの控えからも除く */
export function forgetNoteInFirstPages(noteId: string): void {
	for (const [key, page] of pages) {
		if (page.items.some(item => item.id === noteId)) pages.set(key, { ...page, items: page.items.filter(item => item.id !== noteId) });
	}
}

/** 見せてよいノートが変わったとき（ミュート・ブロックなど）に呼ぶ。いま表示中の一覧も、取り直すまでは控えにしない */
export function clearFirstPages(): void {
	epoch++;
	pages.clear();
}

/**
 * 控え saved を出したあとの一覧 current に、取り直した 1 ページ目 fresh（新しい順）を合わせる。
 * - fresh を正とし、控えにしか無いノートは捨てる（消えたノートや、リアクションが古いままのノートを残さない）。fresh より古い分は、呼ぶ側が続きを取って合わせる（paginator.ts の refreshOlder）。
 * - 表示中のノートは同じオブジェクトのまま残し、作り直させない。
 * - 取り直す間に流れてきた、fresh より新しいノートは残す。
 */
export function mergeFirstPage<T extends Identified>(current: readonly T[], fresh: readonly T[], saved: readonly T[]): T[] {
	const newest = fresh.reduce((id, item) => item.id > id ? item.id : id, '');
	const savedIds = new Set(saved.map(item => item.id));
	const shown = new Map(current.map(item => [item.id, item]));
	return [
		...current.filter(item => item.id > newest && !savedIds.has(item.id)),
		...fresh.map(item => shown.get(item.id) ?? item),
	];
}

//#region 起動時の先取り
type BootRequest = { userId: string; path: string; endpoint: string; data: Record<string, unknown> };

let bootRequest: { key: string; at: number; result: Promise<unknown> } | null = null;

function readBootRequest(): BootRequest | null {
	try {
		const saved = JSON.parse(miLocalStorage.getItem('bootTimelineRequest') ?? 'null') as Partial<BootRequest> | null;
		if (saved == null || typeof saved !== 'object') return null;
		if (typeof saved.userId !== 'string' || typeof saved.path !== 'string' || saved.data == null || typeof saved.data !== 'object') return null;
		// 読むだけのタイムラインに限る（端末の値が書き換わっていても、ほかの API は呼ばない）
		if (typeof saved.endpoint !== 'string' || !/^notes\/(?:[a-z]+-)?timeline$/.test(saved.endpoint)) return null;
		return saved as BootRequest;
	} catch {
		return null;
	}
}

let remembered = false;

/** 起動して最初に開いたタイムラインの要求を覚える。2 つ目以降（タブを切り替えた先など）は覚えない */
export function rememberFirstBootRequest(request: BootRequest): void {
	if (remembered) return;
	remembered = true;
	const next = JSON.stringify(request);
	if (miLocalStorage.getItem('bootTimelineRequest') !== next) miLocalStorage.setItem('bootTimelineRequest', next);
}

/** 起動のはじめに 1 回だけ呼ぶ。前回と同じ人が同じページを開いたときだけ、前回の要求を先に送る */
export function startBootRequest(context: { userId: string | null; path: string }, send: (endpoint: string, data: Record<string, unknown>) => Promise<unknown>, now = Date.now()): void {
	const saved = readBootRequest();
	if (saved == null || saved.userId !== context.userId || saved.path !== context.path) return;
	const result = send(saved.endpoint, saved.data);
	result.catch(() => {}); // 使われないまま失敗しても、未処理の失敗として起動エラーの画面を出させない
	bootRequest = { key: firstPageKey(saved.endpoint, saved.data), at: now, result };
}

/** 同じ要求なら先取りした結果を渡す。渡すのは 1 回だけ */
export function takeBootRequest(endpoint: string, data: unknown, now = Date.now()): Promise<unknown> | null {
	const request = bootRequest;
	if (request == null) return null;
	bootRequest = null;
	return request.key === firstPageKey(endpoint, data) && now - request.at <= BOOT_REQUEST_MAX_AGE_MS ? request.result : null;
}
//#endregion
