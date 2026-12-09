/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 読みやすさの計算（小さなUI 仕様 5.5）。three も DOM も使わない。
// 後ろの明るさから、ガラスにかける 4 つの調整（白い照り・薄い文字の濃さ・暗い層・文字の影）を出す。
// 文字は明るいまま。文字と薄い文字が後ろと 4.5:1 以上の差になる所まで、照り → 薄い文字 → 暗い層の順に強める。

const TEXT = [244, 239, 232];
const DARK = [6, 10, 18];
const SHEEN = 0.14;
const TARGET = 4.5;
const STEP = 0.005;
const DIM_MAX = 0.85;
const DARK_MAX = 0.88;

/** 何も調整しないときの値（今の見た目） */
export const BASE = Object.freeze({ sheen: 1, dim: 0.62, dark: 0, shadow: 0 });

const linear = c => {
	const s = c / 255;
	return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const toSrgb = L => 255 * (L <= 0.0031308 ? 12.92 * L : 1.055 * L ** (1 / 2.4) - 0.055);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const round3 = v => Math.round(v * 1000) / 1000;

/** 0〜255 の sRGB から、WCAG の相対輝度（0〜1） */
export function relLum(r, g, b) {
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** 2 つの相対輝度のコントラスト比（1〜21） */
export function contrastRatio(a, b) {
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * 調整 adj をかけたガラスの上で、文字と薄い文字が後ろとどれだけ差があるか。
 * 後ろは輝度 min(1, lb * margin) の灰色。重ねる計算はブラウザと同じく sRGB の値で行う。
 * ground は、ガラスの上で文字の下に重なる白い地の濃さ（写しのページのカードの地。白の .07 が重なった分）。
 */
export function glassContrast(lb, adj, { margin = 1.15, ground = 0 } = {}) {
	const v = toSrgb(Math.min(1, Math.max(0, lb) * margin));
	let back = mix([v, v, v], DARK, adj.dark);
	back = mix(back, [255, 255, 255], SHEEN * adj.sheen);
	if (ground > 0) back = mix(back, [255, 255, 255], ground);
	const lBack = relLum(...back);
	return {
		text: contrastRatio(relLum(...TEXT), lBack),
		dim: contrastRatio(relLum(...mix(back, TEXT, adj.dim)), lBack),
	};
}

/** 0〜n のうち ok になる最小の k（どれも ok でなければ n）。ok は k について単調 */
function smallest(n, ok) {
	if (!ok(n)) return n;
	let lo = 0, hi = n;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (ok(mid)) hi = mid;
		else lo = mid + 1;
	}
	return lo;
}

/** 後ろの明るさ lb（0〜1）に対する調整。暗い後ろでは BASE のまま。ground は glassContrast と同じ */
export function readability(lb, { margin = 1.15, ground = 0 } = {}) {
	const pass = a => {
		const c = glassContrast(lb, a, { margin, ground });
		return c.text >= TARGET && c.dim >= TARGET;
	};
	const adj = { ...BASE };
	const stages = [
		['sheen', k => round3(1 - k * STEP), Math.round(1 / STEP)],
		['dim', k => round3(BASE.dim + k * STEP), Math.round((DIM_MAX - BASE.dim) / STEP)],
		['dark', k => round3(k * STEP), Math.round(DARK_MAX / STEP)],
	];
	for (const [key, at, n] of stages) {
		if (pass(adj)) break;
		adj[key] = at(smallest(n, k => pass({ ...adj, [key]: at(k) })));
	}
	adj.shadow = adj.dark / DARK_MAX;
	return adj;
}
