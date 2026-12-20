/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { VPerson } from '../world-types.js';

export function seatName(p: Pick<VPerson, 'name' | 'handle'>): string {
	return p.name.trim() || p.handle.split('@')[1] || p.handle;
}

type Anchor = { id: string; x: number; y: number };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

/**
 * 画面中央のカプセルの通り道を挟んで左右に分ける。幅に余裕があれば椅子の真上に横一列、
 * 狭ければ奥の席から縦にずらす。返す幅は上限。文字を測らず、短い名前はCSSで自然に縮む。
 */
export function layoutHatariaLabels(points: readonly Anchor[], width: number, height: number) {
	const labels: Array<Anchor & { width: number }> = [];
	const half = width / 2;
	const lane = Math.min(156, Math.max(44, half - 116));
	const gap = 6;
	// 片側が狭いときは外縁だけに余白を置き、ⓘ の押せる幅を残して名前を広げる。
	const innerGap = width <= 560 ? 0 : gap;
	const space = half - lane - gap - innerGap;
	const upper = Math.min(84, height * 0.22);
	const lower = height - Math.min(125, height * 0.28);
	const visible = points.filter(p => p.x > 0 && p.x < width && p.y > 0 && p.y < height);
	for (const left of [true, false]) {
		const seats = visible.filter(p => (p.x < half) === left);
		if (!seats.length) continue;
		const start = left ? gap : half + lane + innerGap;
		const across = (space + gap) / seats.length;
		const row = across >= 116;
		const maxWidth = Math.min(188, Math.floor(row ? across - gap : space));
		const step = 49;
		seats.sort(row ? (a, b) => a.x - b.x : (a, b) => a.y - b.y || Math.abs(a.x - half) - Math.abs(b.x - half));
		let top = upper;
		for (const [i, p] of seats.entries()) {
			const x0 = start + (row ? across * i : 0);
			const x = clamp(p.x, x0 + maxWidth / 2, x0 + (row ? across - gap : space) - maxWidth / 2);
			const y = clamp(p.y, top, lower - (row ? 0 : step * (seats.length - i - 1)));
			if (!row) top = y + step;
			labels.push({ id: p.id, x: Math.round(x), y: Math.round(y), width: maxWidth });
		}
	}
	return labels;
}
