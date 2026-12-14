/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI の下のナビバーで、ナビの部屋の右端を投稿の丸に合わせてえぐる形
export const HATA_NAVBAR_DOCK = {
	/** 投稿の丸の半径 */
	postRadius: 28,
	/** 投稿の丸とえぐった縁のすき間 */
	gap: 3,
	/** 投稿の丸がナビの部屋に食い込む幅 */
	overlap: 16,
	/** えぐりの角を丸める長さ */
	fillet: 12,
} as const;

function num(value: number): string {
	const rounded = Math.round(value * 100) / 100;
	return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

/**
 * ナビの部屋の左上を原点にした、えぐった形の SVG パス（clip-path: path() と縁の線に使う）。
 * 測れていない・高すぎてえぐりが上下の縁に届かない・狭すぎて上の縁が無くなるときは '' を返す。
 */
export function hataNavbarDockPath(width: number, height: number): string {
	if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return '';
	const { postRadius, gap, overlap, fillet } = HATA_NAVBAR_DOCK;
	const radius = height / 2;
	const cx = width - overlap + postRadius;
	const cy = height / 2;
	const rc = postRadius + gap;
	if (cy >= rc) return '';
	// 上下の縁とえぐりの円が交わる x
	const xi = cx - Math.sqrt(rc * rc - cy * cy);
	if (xi - fillet < radius) return '';
	const meet = Math.atan2(-cy, xi - cx);
	const turn = fillet / rc;
	const point = (angle: number) => `${num(cx + rc * Math.cos(angle))},${num(cy + rc * Math.sin(angle))}`;
	const top = point(meet - turn);
	const bottom = point(-meet + turn);
	return [
		`M${num(radius)},0`,
		`L${num(xi - fillet)},0`,
		`Q${num(xi)},0 ${top}`,
		`A${num(rc)},${num(rc)} 0 0 0 ${bottom}`,
		`Q${num(xi)},${num(height)} ${num(xi - fillet)},${num(height)}`,
		`L${num(radius)},${num(height)}`,
		`A${num(radius)},${num(radius)} 0 0 1 ${num(radius)},0`,
		'Z',
	].join(' ');
}
