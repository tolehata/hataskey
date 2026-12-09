/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 板に中身を描き始める知らせ（pageNear）の門。three も DOM も使わない。
// モックの写しのページは、二つの時機で組んでいた。
//   1. 輪の上で 1 ページより近づいたとき（snap-page.js の setNear。回っている途中でも、見える前に組む）
//   2. ページが 600ms 止まっていたら、まだのうちいちばん近いものを一枚ずつ前もって（snap-prepare.js の門。回っている途中に組まない）
// 本物の板は Vue が中身を描く。1 は glass-pages.js の onNear をそのまま受ける。2 は設計 6.5.1 の「正面から 1 ページ以内の板だけ描く」に合わせ、
// 輪の上で 1 ページ以内（止まっているときは両どなり）の板だけを前もって知らせる（モックの門は遠さを問わず、全部の写しを順に組んでいた）。
// 一枚知らせたら、また 600ms 止まるまで次を知らせない（モックの「組み終えたら finished()」の代わり。Vue が描き終えたかは景色の側から見えない）。

export type PageNearPanel = { uid: string; off: number };

export function createPageNearGate({ restMs = 600 }: { restMs?: number } = {}) {
	const sent = new Set<string>();
	let rested = 0;
	return {
		/** 板が 1 ページより近づいた（glass-pages の onNear）。初めてなら true（知らせる） */
		near(uid: string): boolean {
			if (sent.has(uid)) return false;
			sent.add(uid);
			return true;
		},
		/**
		 * 1 コマごとに呼ぶ。resting はページが止まっているか（glass-pages と同じ、位置が整数のすぐそば）。panels は板と、輪の上の近さ。
		 * @returns 今、前もって知らせる板の uid（なければ null）
		 */
		update(dtMs: number, { resting, panels }: { resting: boolean; panels: readonly PageNearPanel[] }): string | null {
			if (!resting) {
				rested = 0;
				return null;
			}
			rested += dtMs;
			if (rested < restMs) return null;
			rested = 0;
			let best: PageNearPanel | null = null;
			for (const p of panels) if (!sent.has(p.uid) && p.off <= 1 + 1e-6 && (!best || p.off < best.off)) best = p;
			if (!best) return null;
			sent.add(best.uid);
			return best.uid;
		},
		/** 輪に残った板だけを覚えておく（外れた板は忘れ、また足されたら、また知らせる） */
		retain(uids: Iterable<string>): void {
			const keep = new Set(uids);
			for (const uid of [...sent]) if (!keep.has(uid)) sent.delete(uid);
		},
		has(uid: string): boolean {
			return sent.has(uid);
		},
	};
}
