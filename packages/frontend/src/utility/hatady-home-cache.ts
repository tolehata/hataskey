/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** この間に戻ったときは、覚えた内容を出して読み直さない */
const FRESH_MS = 60 * 1000;
/** 読むだけの API の、名前の最後の区切り。知らない名前は書き込みとして扱う */
const READS = new Set(['list', 'show', 'comments', 'stats', 'stats-detail', 'search', 'notifications', 'subjects', 'logs', 'goals', 'books', 'timeline', 'streaks', 'activities', 'unread-count', 'collection']);

type Entry = { userId: string; revision: number; writes: number; day: string; at: number; data: unknown };

let writes = 0;
let entry: Entry | null = null;

/** Hatady の記録を変える API が終わるたびに数える（失敗でも、サーバーでは済んでいることがある） */
export function noteHatadyWrite(endpoint: string): void {
	// 料理の「作った」も Hatady の記録になる
	if (!endpoint.startsWith('hata/hatady/') && !endpoint.startsWith('hatask/recipes/')) return;
	if (!READS.has(endpoint.slice(endpoint.lastIndexOf('/') + 1))) writes++;
}

/** 読み始めの印。読んでいる間に書き込みがあったら、その結果は次に使わない */
export function hatadyWriteCount(): number {
	return writes;
}

export function rememberHatadyHome(userId: string, revision: number, startedWrites: number, data: unknown): void {
	entry = { userId, revision, writes: startedWrites, day: new Date().toDateString(), at: Date.now(), data };
}

export function forgetHatadyHome(): void {
	entry = null;
}

/** 覚えた内容。書き込みのあと・日付が変わったあと・ほかの人のときは返さない。fresh は読み直さなくてよいとき */
export function recallHatadyHome<T>(userId: string, revision: number): { data: T; fresh: boolean } | null {
	if (!entry || entry.userId !== userId || entry.writes !== writes || entry.day !== new Date().toDateString()) return null;
	const age = Date.now() - entry.at;
	return { data: entry.data as T, fresh: entry.revision === revision && age >= 0 && age < FRESH_MS };
}
