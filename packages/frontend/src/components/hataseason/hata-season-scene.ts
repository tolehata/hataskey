/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-13 利用者の指摘「ただ色を変えただけで全然季節感がありません」): 今日の窓の季節の景色（HataSeasonScene.vue）の、
// 繰り返しで作る形（もみの木・遠くの林・雪の粒・松のかたまり）。決まった形はテンプレートに直接書く。
// 正本はモックの docs/superpowers/mocks/2026-12-13-seasonal-look/art.js の xmasScene・nySceneSvg。乱数は種付きで、毎回同じ景色になる。

import { HS_XMAS, hataSeasonRng, hsRound as f } from '@/utility/hata-season-art.js';

/** テンプレートの v-for で描く 1 本の path */
export type HsScenePath = { d: string; fill?: string; fillOpacity?: string; stroke?: string; strokeWidth?: number };
export type HsSceneFlake = { cx: number; cy: number; r: number; style: Record<string, string> };
export type HsSceneTuft = { transform: string; fan: string; lines: string; rim: string };

export type HataXmasSceneShapes = {
	/** 遠くの林（青灰の小さな三角の木を 1 本の path にまとめたもの） */
	farTrees: string;
	/** いちばん高いもみの木（飾りの後ろに描く） */
	firsBack: HsScenePath[];
	/** 手前のもみの木 3 本（飾りの前に描く） */
	firsFront: HsScenePath[];
	/** 降る雪（22 粒。右側だけ） */
	flakes: HsSceneFlake[];
};

export type HataNySceneShapes = {
	/** 右下から伸びる光琳風の松の枝の、かたまり 6 つ */
	pineTufts: HsSceneTuft[];
};

// 段を 5 つ重ねた、枝の垂れたもみの木
function fir(x: number, base: number, hgt: number, wid: number, col: string): HsScenePath[] {
	const out: HsScenePath[] = [{ d: `M${f(x)},${f(base)}V${f(base + hgt * 0.08)}`, stroke: '#4A3A2C', strokeWidth: f(wid * 0.09) }];
	const tiers = 5;
	for (let i = 0; i < tiers; i++) {
		const topY = base - hgt + hgt * (i / tiers) * 0.92;
		const botY = base - hgt * (1 - (i + 1) / tiers) * 0.98 + hgt * 0.02;
		const half = wid * (0.22 + 0.78 * ((i + 1) / tiers)) / 2;
		out.push({ d: `M${f(x)},${f(topY)} C${f(x + half * 0.35)},${f(topY + (botY - topY) * 0.45)} ${f(x + half * 0.8)},${f(botY - 6)} ${f(x + half)},${f(botY)} Q${f(x + half * 0.5)},${f(botY - 5)} ${f(x)},${f(botY - 1.5)} Q${f(x - half * 0.5)},${f(botY - 5)} ${f(x - half)},${f(botY)} C${f(x - half * 0.8)},${f(botY - 6)} ${f(x - half * 0.35)},${f(topY + (botY - topY) * 0.45)} ${f(x)},${f(topY)} Z`, fill: col });
		// 段の上に積もった雪
		const sy = topY + (botY - topY) * 0.56;
		const sw = half * 0.62;
		out.push({ d: `M${f(x - sw)},${f(sy + 3)} Q${f(x)},${f(sy - 4)} ${f(x + sw)},${f(sy + 3)} Q${f(x + sw * 0.5)},${f(sy + 1)} ${f(x)},${f(sy + 2.4)} Q${f(x - sw * 0.5)},${f(sy + 1)} ${f(x - sw)},${f(sy + 3)} Z`, fill: '#FFFFFF', fillOpacity: '.92' });
	}
	return out;
}

let xmas: HataXmasSceneShapes | null = null;
let ny: HataNySceneShapes | null = null;

/** 雪の朝の繰り返しの形。1 度だけ作り、同じものを返す */
export function hataXmasSceneShapes(): HataXmasSceneShapes {
	if (xmas) return xmas;
	const r = hataSeasonRng(11);
	let farTrees = '';
	for (let x = 300; x < 660; x += 9 + r() * 8) {
		const h = 12 + r() * 14;
		const y = 262 - Math.sin((x - 300) / 360 * Math.PI) * 18;
		farTrees += `M${f(x)},${f(y - h)} L${f(x + h * 0.32)},${f(y)} L${f(x - h * 0.32)},${f(y)} Z`;
	}
	const fr = hataSeasonRng(5);
	const flakes: HsSceneFlake[] = [];
	for (let i = 0; i < 22; i++) {
		const cx = f(250 + fr() * 390), cy = f(fr() * 400), rr = f(1 + fr() * 1.6);
		// 動かすときは、どの粒も窓の上の外から下の外まで落とす（--y0・--y1 は、その粒の今の位置から見た上下の端）
		flakes.push({ cx, cy, r: rr, style: { '--d': `${f(9 + fr() * 8)}s`, '--o': `${f(-fr() * 12)}s`, '--x': `${f((fr() - 0.5) * 30)}px`, '--y0': `${f(-cy - 20)}px`, '--y1': `${f(440 - cy)}px` } });
	}
	xmas = {
		farTrees,
		firsBack: fir(560, 300, 150, 92, HS_XMAS.firDark),
		firsFront: [...fir(602, 312, 116, 74, HS_XMAS.firDeep), ...fir(410, 296, 104, 64, HS_XMAS.firDeep), ...fir(380, 300, 74, 46, HS_XMAS.fir)],
		flakes,
	};
	return xmas;
}

// 扇形の松の葉のかたまり（半円に放射の線）
function tuft(cx: number, cy: number, rr: number, rot: number): HsSceneTuft {
	let lines = '';
	for (let i = 0; i <= 10; i++) {
		const a = Math.PI + (Math.PI / 10) * i;
		lines += `M0,0L${f(Math.cos(a) * rr)},${f(Math.sin(a) * rr)}`;
	}
	return {
		transform: `translate(${f(cx)},${f(cy)}) rotate(${rot})`,
		fan: `M${f(-rr)},0 A${f(rr)},${f(rr)} 0 0 1 ${f(rr)},0 Z`,
		lines,
		rim: `M${f(-rr)},0 A${f(rr)},${f(rr)} 0 0 1 ${f(rr)},0`,
	};
}

/** 初日の出の繰り返しの形。1 度だけ作り、同じものを返す */
export function hataNySceneShapes(): HataNySceneShapes {
	if (ny) return ny;
	ny = { pineTufts: [tuft(-142, -86, 30, -8), tuft(-112, -78, 24, 6), tuft(-80, -118, 26, -14), tuft(-62, -98, 20, 10), tuft(-152, -62, 22, 10), tuft(-34, -54, 22, -18)] };
	return ny;
}
