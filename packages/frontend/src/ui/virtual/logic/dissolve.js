/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 読んだお知らせの帯が、細かい粒になって霧散する（2026-12-05。それまでの「ガラスの欠片に割れる」をやめた。three も DOM も使わない）。
// 帯を同じ大きさの四角い粒に分け（右と下の端は帯に合わせて切る）、チェックの所から外へ順にほどける時刻を決める。
// ほどける時刻は起点からの距離に比例し、粒ごとに少し揺らす（ほどける前の線がまっすぐな輪にならず、ほつれて見える）。
// 角丸は粒に貼る絵の透明な所で出すので、ここでは四角のまま分ける。

import { createRng } from './rng.js';

const JITTER = 0.18; // ほどける時刻を、掃く長さの何割まで揺らすか（遠い角が近くの粒より先にほどけない程度）

/**
 * @param {{ w: number, h: number, cell: number, origin: { x: number, y: number }, seed: number, sweepMs: number, jitter?: number }} p
 *   帯の大きさ（px）、粒の一辺（px）、ほどけ始める所（帯の中の px）、乱数の種、いちばん遠い粒がほどけるまでの長さ（ms）
 * @returns {Array<{ x: number, y: number, w: number, h: number, cx: number, cy: number, delay: number, seed: number }>}
 *   粒の四角（帯の中の px。y は下向き）、中心、ほどけるまでの遅れ（0〜sweepMs）、粒ごとの値（0 以上 1 未満。漂い方を散らす）
 */
export function dissolveGrid({ w, h, cell, origin, seed, sweepMs, jitter = JITTER }) {
	const rng = createRng(seed);
	const cols = Math.max(1, Math.ceil(w / cell));
	const rows = Math.max(1, Math.ceil(h / cell));
	// いちばん遠い角までの距離で割る（起点が帯の外でも 0〜1 に収まる）
	const far = Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => Math.hypot(x - origin.x, y - origin.y))) || 1;
	const out = new Array(cols * rows);
	let n = 0;
	for (let j = 0; j < rows; j++) {
		const y = j * cell, ph = Math.min(cell, h - y);
		for (let i = 0; i < cols; i++) {
			const x = i * cell, pw = Math.min(cell, w - x);
			const cx = x + pw / 2, cy = y + ph / 2;
			const d = Math.min(1, Math.hypot(cx - origin.x, cy - origin.y) / far);
			const delay = sweepMs * ((1 - jitter) * d + jitter * rng());
			out[n++] = { x, y, w: pw, h: ph, cx, cy, delay, seed: rng() };
		}
	}
	return out;
}
