/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: CTL の絵文字パックと最近使った絵文字の、タブ内だけのキャッシュ。
// 端末へは保存しない（アカウント切替や連携解除で必ず捨てる）。
// あわせて、2 段目の「絵文字パック」の板（設計書 6.3）が使う、同意の関門を通した読み書きの窓口を置く。

import { ref, watch } from 'vue';
import { concrntState, deleteConcrntEmojiPackSnapshot, loadConcrntEmojiPackSnapshot, runConcrntAction, saveConcrntEmojiPackSnapshot } from './runtime.js';
import { hasConcrntConsent } from './consent.js';
import type { ConcrntEmojiPackSnapshot } from './storage.js';
import type { ConcrntEmoji, ConcrntEmojiPackage, ConcrntPublishResult } from './types.js';

export const concrntRecentEmojis = ref<ConcrntEmoji[]>([]);

let packs: { revision: number; promise: Promise<ConcrntEmojiPackage[]> } | null = null;

export function rememberConcrntEmoji(emoji: ConcrntEmoji): void {
	concrntRecentEmojis.value = [emoji, ...concrntRecentEmojis.value.filter(item => item.imageUrl !== emoji.imageUrl || item.shortcode !== emoji.shortcode)].slice(0, 32);
}

/** One fetch per connection generation; a failure is not cached. */
export function loadConcrntEmojiPacks(fetcher: () => Promise<ConcrntEmojiPackage[]>): Promise<ConcrntEmojiPackage[]> {
	if (packs?.revision === concrntState.revision) return packs.promise;
	const entry = { revision: concrntState.revision, promise: fetcher() };
	packs = entry;
	entry.promise.catch(() => { if (packs === entry) packs = null; });
	return entry.promise;
}

/** パックを足した・外した・更新したあと、絵文字の選びが次に開いたとき読み直すように捨てる。 */
export function forgetConcrntEmojiPacks(): void {
	packs = null;
}

watch(() => concrntState.revision, () => { packs = null; concrntRecentEmojis.value = []; });

// ===== 絵文字パックの板の窓口 =====
// どれも同意（hasConcrntConsent）が無い間は、何も読まず・取りに行かず・書かずに null（または false）を返す。

async function sha256(text: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** 写しの鍵は URL そのものではなく、その hash。 */
function snapshotKey(url: string): Promise<string> {
	return sha256(url);
}

/** 「更新あり」の比べ元。絵文字の数と、名前の並びの hash。 */
export async function concrntEmojiPackSnapshot(pack: ConcrntEmojiPackage): Promise<ConcrntEmojiPackSnapshot> {
	return { count: pack.emojis.length, names: await sha256(pack.emojis.map(emoji => emoji.shortcode).join('\n')) };
}

/** 板に出すパックの URL（一覧の順）。一覧がまだ無ければ Twemoji だけ。 */
export async function readConcrntEmojiPackUrls(): Promise<string[] | null> {
	if (!hasConcrntConsent()) return null;
	return runConcrntAction(client => client.getEmojiPackageUrls());
}

/** パックを取る（板の一覧の読み込み・更新・URL を入れて先に見る）。https の URL だけ。 */
export async function fetchConcrntEmojiPack(url: string): Promise<ConcrntEmojiPackage | null> {
	if (!hasConcrntConsent()) return null;
	return runConcrntAction(client => client.previewEmojiPackage(url));
}

/**
 * 前に読んだときの写しと比べて、中身が変わっていれば true。初めて見たパックは写しを取るだけで false。
 * 写しは端末の中（HataskeyConcrnt/private）にだけ置き、設定の同期・書き出しには載せない。
 */
export async function isConcrntEmojiPackStale(pack: ConcrntEmojiPackage): Promise<boolean> {
	if (!hasConcrntConsent()) return false;
	const [key, next] = await Promise.all([snapshotKey(pack.url), concrntEmojiPackSnapshot(pack)]);
	const previous = await loadConcrntEmojiPackSnapshot(key);
	if (!previous) {
		await saveConcrntEmojiPackSnapshot(key, next);
		return false;
	}
	return previous.count !== next.count || previous.names !== next.names;
}

/** いまの中身を取り込んだものとして写しを置き直し、絵文字の選びのキャッシュを捨てる（「更新」「すべて更新」）。 */
export async function acceptConcrntEmojiPack(pack: ConcrntEmojiPackage): Promise<void> {
	if (!hasConcrntConsent()) return;
	const [key, next] = await Promise.all([snapshotKey(pack.url), concrntEmojiPackSnapshot(pack)]);
	await saveConcrntEmojiPackSnapshot(key, next);
	forgetConcrntEmojiPacks();
}

/** 一覧に足す（送った記録を通す）。足せたら、先に見た中身の写しを取り、絵文字の選びのキャッシュを捨てる。 */
export async function addConcrntEmojiPack(url: string, preview?: ConcrntEmojiPackage): Promise<ConcrntPublishResult | null> {
	if (!hasConcrntConsent()) return null;
	const result = await runConcrntAction(client => client.addEmojiPackage(url));
	if (result.status === 'complete') {
		forgetConcrntEmojiPacks();
		if (preview) await saveConcrntEmojiPackSnapshot(await snapshotKey(preview.url), await concrntEmojiPackSnapshot(preview)).catch(() => {});
	}
	return result;
}

/** 一覧から外す（送った記録を通す）。外せたら写しも消し、絵文字の選びのキャッシュを捨てる。 */
export async function removeConcrntEmojiPack(url: string): Promise<ConcrntPublishResult | null> {
	if (!hasConcrntConsent()) return null;
	const result = await runConcrntAction(client => client.removeEmojiPackage(url));
	if (result.status === 'complete') {
		forgetConcrntEmojiPacks();
		await deleteConcrntEmojiPackSnapshot(await snapshotKey(url)).catch(() => {});
	}
	return result;
}
