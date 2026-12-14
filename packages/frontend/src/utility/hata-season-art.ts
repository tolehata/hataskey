/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-13 利用者の指摘「hataskの正月、クリスマステーマがただ色を変えただけで全然季節感がありません」):
// 季節テーマ（クリスマス・お正月）の小さな絵と地のタイル。どれも 1 枚の SVG の文字列で返し、data URI にして CSS の変数で配る
// （components/hataseason/hata-season-look.scss が読む）。data URI の絵は 1 枚ずつ別の文書なので、中の id はぶつからない。
// 正本はモックの docs/superpowers/mocks/2026-12-13-seasonal-look/art.js・corner.js。乱数は種付きで、毎回同じ絵になる。
// 決まり：塗りより線。外光・グラデーションの字・光る粒は使わない。

import type { HataSeason } from './hata-look.js';

// ---------- 色 ----------
export const HS_XMAS = {
	fir: '#2D6A4A', firDeep: '#21503A', firDark: '#1C3F2E', firLight: '#4F7F62',
	berry: '#B3262E', berryDeep: '#86161D',
	gold: '#B08A3E', goldLine: '#A47E34', goldPale: '#E6D3A4',
} as const;
export const HS_NY = {
	shu: '#C0391F', gold: '#B48A3C', goldLine: '#A27A2E', paper: '#FFFDF8',
	pine: '#2F5D4A', pineDeep: '#21463A', pineLight: '#4E7B62',
	sumi: '#2B2F3A', indigo: '#38445A', strawDeep: '#8C6C2E',
} as const;
const X = HS_XMAS;
const N = HS_NY;
const SVG = 'xmlns="http://www.w3.org/2000/svg"';

/** 決まった乱数（mulberry32）。同じ種なら毎回同じ並びになる */
export function hataSeasonRng(seed: number): () => number {
	let s = seed | 0;
	return () => {
		s = (s + 0x6D2B79F5) | 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** 小数 2 桁に丸める（SVG の文字を短くする） */
export const hsRound = (n: number): number => Math.round(n * 100) / 100;
const f = hsRound;
const strip = (svg: string): string => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');

/** 小数 1 桁に丸める（針の短い線のように、ずれが見えないもの） */
const f1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * SVG の文字列を CSS の url() にする。属性の " は ' にそろえ、data URI と CSS の文字列で意味を持つ字（% # < > ' \\）と、
 * 空白より前の制御文字・ASCII 以外だけを % にする。encodeURIComponent は空白・, ・= ・/ まで % にするので、
 * 針の多いクリスマスの絵では 1.5 倍以上長くなっていた（2026-12-13 見直しで見つかった。根に約 247KB 載っていた）
 */
export function hataSvgUrl(svg: string): string {
	const body = svg.replace(/[%#<>'\\]|[^\x20-\x7E]/gu, char => encodeURIComponent(char)).replace(/"/g, '\'');
	return `url("data:image/svg+xml,${body}")`;
}

/** 色ごとに 1 本の path にまとめた短い線（針）。線を 1 本ずつ path にすると、絵の文字列がとても長くなる */
function strokeGroups(colors: readonly string[], groups: string[][]): string {
	return colors.map((color, i) => groups[i].length ? `<path stroke="${color}" d="${groups[i].join('')}"/>` : '').join('');
}

/** 始まりと向き・長さから、針 1 本の path の命令（相対の l） */
const needle = (x: number, y: number, a: number, len: number): string => `M${f1(x)},${f1(y)}l${f1(Math.cos(a) * len)},${f1(Math.sin(a) * len)}`;

// ============================================================
// クリスマス
// ============================================================

// 柊の葉（40×20、根元が左、先が右）
const HOLLY_LEAF = 'M0,10 Q4,6.5 7.5,1.5 Q9.5,5.4 13.5,5.2 Q16.5,1 20.5,0.2 Q22.5,4.6 26.5,4.8 Q29.5,1.8 33.5,2.4 Q35.5,6.8 40,10 Q35.5,13.2 33.5,17.6 Q29.5,18.2 26.5,15.2 Q22.5,15.4 20.5,19.8 Q16.5,19 13.5,14.8 Q9.5,14.6 7.5,18.5 Q4,13.5 0,10 Z';

type LeafStyle = { stroke?: string; fill?: string; sw?: number };

function hollyLeaf(x: number, y: number, angle: number, scale: number, { stroke = X.fir, fill = 'rgba(45,106,74,0.10)', sw = 1.4 }: LeafStyle = {}): string {
	return `<g transform="translate(${f(x)},${f(y)}) rotate(${f(angle)}) scale(${f(scale)}) translate(0,-10)">`
		+ `<path d="${HOLLY_LEAF}" fill="${fill}" stroke="${stroke}" stroke-width="${f(sw / scale)}" stroke-linejoin="round"/>`
		+ `<path d="M1.5,10 Q20,8.6 37,10" fill="none" stroke="${fill === X.fir ? '#A9C8B4' : stroke}" stroke-width="${f(sw * 0.7 / scale)}" stroke-linecap="round"/>`
		+ '</g>';
}

function berry(x: number, y: number, r: number): string {
	return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${X.berry}"/><circle cx="${f(x - r * 0.35)}" cy="${f(y - r * 0.38)}" r="${f(r * 0.26)}" fill="#FFFFFF" fill-opacity=".55"/>`;
}

function hollySprigAt(size: number): string {
	const solid = { stroke: X.firDeep, fill: X.fir, sw: 1 };
	return `<svg ${SVG} viewBox="0 0 44 30" width="${size}" height="${f(size * 30 / 44)}">`
		+ hollyLeaf(21, 17, -152, 0.52, solid) + hollyLeaf(23, 17, -28, 0.52, solid)
		+ berry(19.5, 18.5, 3.1) + berry(24.6, 18.8, 3.1) + berry(22, 14.4, 3.1)
		+ '</svg>';
}

/** 見出しの前の柊の小枝（葉は塗り、実 3 つ） */
export function hollySprigSvg(): string {
	return hollySprigAt(22);
}

/** 雪の結晶（線）。r は腕の長さ */
export function snowflakePath(cx: number, cy: number, r: number): string {
	let d = '';
	for (let i = 0; i < 6; i++) {
		const a = (Math.PI / 3) * i - Math.PI / 2;
		d += `M${f(cx)},${f(cy)}L${f(cx + Math.cos(a) * r)},${f(cy + Math.sin(a) * r)}`;
		for (const [p, l] of [[0.42, 0.3], [0.7, 0.22]]) {
			const bx = cx + Math.cos(a) * r * p, by = cy + Math.sin(a) * r * p;
			for (const s of [-1, 1]) {
				const ba = a + s * Math.PI / 4;
				d += `M${f(bx)},${f(by)}L${f(bx + Math.cos(ba) * r * l)},${f(by + Math.sin(ba) * r * l)}`;
			}
		}
	}
	return d;
}

/** 地の模様：まばらな雪の結晶（320 四方に 8 個） */
export function snowTileSvg(): string {
	const flakes = [[42, 56, 7], [196, 30, 4.5], [270, 140, 8.5], [120, 176, 5], [30, 250, 5.5], [226, 268, 6.5], [150, 300, 3.5], [300, 22, 3]];
	const d = flakes.map(([x, y, s]) => snowflakePath(x, y, s)).join('');
	return `<svg ${SVG} width="320" height="320"><path d="${d}" fill="none" stroke="#7F9AA8" stroke-opacity=".42" stroke-width="1" stroke-linecap="round"/></svg>`;
}

function bowAt(w: number): string {
	const loop = 'M0,0 C6,-17 30,-24 37,-12 C42,-3 30,6 0,0 Z';
	const fold = 'M3,-2 C12,-9 24,-12 31,-9';
	const tail = 'M-2,3 C-6,14 -11,24 -16,36 L-10,32 L-7,39 C-2,26 1,15 3,4 Z';
	const g = (t: string) => `<g transform="${t}">`
		+ `<path d="${loop}" fill="${X.berry}" stroke="${X.berryDeep}" stroke-width="1.1" stroke-linejoin="round"/>`
		+ `<path d="M4,-3.4 C11,-14 27,-19 33,-11" fill="none" stroke="${X.gold}" stroke-width="1" stroke-opacity=".9"/>`
		+ `<path d="${fold}" fill="none" stroke="${X.berryDeep}" stroke-width=".9" stroke-opacity=".6"/>`
		+ '</g>';
	const t = (tr: string) => `<g transform="${tr}"><path d="${tail}" fill="${X.berry}" stroke="${X.berryDeep}" stroke-width="1.1" stroke-linejoin="round"/><path d="M0,5 C-3,15 -7,24 -11,32" fill="none" stroke="${X.gold}" stroke-width=".9" stroke-opacity=".85"/></g>`;
	return `<svg ${SVG} viewBox="-46 -30 92 74" width="${w}" height="${f(w * 74 / 92)}">`
		+ t('translate(-1,2)') + t('translate(1,2) scale(-1,1)')
		+ g('translate(-2,0) scale(-1,1)') + g('translate(2,0)')
		+ `<rect x="-6.5" y="-6.5" width="13" height="12" rx="3.5" fill="${X.berry}" stroke="${X.berryDeep}" stroke-width="1.1"/>`
		+ `<path d="M-3,-4 Q0,-6 3,-4 M-3,3 Q0,5 3,3" fill="none" stroke="${X.berryDeep}" stroke-width=".8" stroke-opacity=".6"/>`
		+ '</svg>';
}

/** 今日の窓の右上に結ぶ赤いリボン（金のふち線、垂れ） */
export function bowSvg(): string {
	return bowAt(70);
}

/** 読み込み中のオーナメント（上の輪で吊る。揺れは CSS で付ける） */
export function ornamentSvg(): string {
	const size = 40;
	return `<svg ${SVG} viewBox="-20 -6 40 50" width="${size}" height="${f(size * 50 / 40)}">`
		+ `<path d="M0,-5 C-3,-5 -3,0 0,0 C3,0 3,-5 0,-5" fill="none" stroke="${X.goldLine}" stroke-width="1.2"/>`
		+ `<rect x="-4.5" y="0" width="9" height="6" rx="1.2" fill="${X.goldPale}" stroke="${X.goldLine}" stroke-width="1.1"/>`
		+ `<circle cx="0" cy="22" r="16" fill="${X.berry}" stroke="${X.berryDeep}" stroke-width="1.1"/>`
		+ `<path d="M-16,22 Q0,28 16,22" fill="none" stroke="${X.gold}" stroke-width="1.3"/>`
		+ `<path d="M-15,17 Q0,23 15,17" fill="none" stroke="${X.gold}" stroke-width=".8" stroke-opacity=".7"/>`
		+ '<path d="M-8,11 A12,12 0 0 0 -11,20" fill="none" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>'
		+ '</svg>';
}

/** 何もないときの柊のリース */
export function wreathSvg(): string {
	const size = 64;
	const r = hataSeasonRng(31);
	let leaves = '';
	const n = 22;
	for (let i = 0; i < n; i++) {
		const a = (360 / n) * i + r() * 6;
		const rad = (a * Math.PI) / 180;
		const rr = 25 + (i % 2 ? 3 : -2.5);
		leaves += hollyLeaf(Math.cos(rad) * rr, Math.sin(rad) * rr, a + 90 + (i % 2 ? 28 : -24), 0.34, { sw: 1.15, fill: i % 3 === 0 ? 'rgba(45,106,74,0.16)' : 'rgba(45,106,74,0.06)' });
	}
	let berries = '';
	for (const a of [-40, 70, 160, 250]) {
		const rad = (a * Math.PI) / 180;
		const x = Math.cos(rad) * 26, y = Math.sin(rad) * 26;
		berries += berry(x - 2.6, y + 1, 2.4) + berry(x + 2.4, y + 1.4, 2.4) + berry(x, y - 2.6, 2.4);
	}
	return `<svg ${SVG} viewBox="-42 -42 84 92" width="${size}" height="${f(size * 92 / 84)}">`
		+ `<circle r="25.5" fill="none" stroke="${X.fir}" stroke-opacity=".35" stroke-width="1"/>`
		+ leaves + berries
		+ `<g transform="translate(0,30) scale(.42)">${strip(bowAt(78))}</g>`
		+ '</svg>';
}

const FIR_GREENS = [X.firDark, X.firDeep, X.fir, X.firLight] as const;

/**
 * 上の帯のもみのガーランドのタイル（680×44。横に繰り返す）。340px ずつのたるみが 2 つ。
 * 両端は釘の柊の実で、繰り返したときの継ぎ目を実で隠す。針は短い線を並べて描く（色ごとに 1 本の path）。
 * 玉は帯の繰り返しに入れると幅によって絵のボタンの後ろに入るので、別の絵（garlandBallSvg）にして、シェルの見出しの空きに吊るす。
 */
export function garlandTileSvg(): string {
	const w = 680, h = 44, span = 340, sag = 10;
	const r = hataSeasonRng(3);
	const pts: [number, number][] = [];
	for (let x = 0; x <= w; x += 2.5) pts.push([x, 8 + Math.sin(Math.PI * ((x % span) / span)) * sag]);
	const groups: string[][] = FIR_GREENS.map(() => []);
	for (let i = 1; i < pts.length; i++) {
		const [x, y] = pts[i];
		const [px, py] = pts[i - 1];
		const tan = Math.atan2(y - py, x - px);
		for (let k = 0; k < 3; k++) {
			const side = k % 2 ? 1 : -1;
			const a = tan + side * (0.6 + r() * 0.75) + (r() - 0.5) * 0.3;
			const len = 6 + r() * 5;
			const ox = x + (r() - 0.5) * 2, oy = y + (r() - 0.5) * 2;
			groups[Math.floor(r() * FIR_GREENS.length)].push(needle(ox, oy, a, len));
		}
	}
	let nails = '';
	for (const x of [0, span, w]) nails += berry(x - 3.2, 9.5, 2.7) + berry(x + 3, 10, 2.7) + berry(x, 5.6, 2.7);
	return `<svg ${SVG} viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`
		+ `<g stroke-width="1.15" stroke-linecap="round" fill="none">${strokeGroups(FIR_GREENS, groups)}</g>${nails}</svg>`;
}

/**
 * 上の帯に吊るす玉（24×44。帯と同じ高さで重ねる）。赤は低く、金は少し高く吊るす。
 * 綱の高さは吊るす場所で 8〜18px と変わるので、糸は 7px から引いて上の端を針の中に隠す。
 */
export function garlandBallSvg(red: boolean): string {
	const cx = 12, cap = red ? 24 : 21, cy = cap + 11;
	return `<svg ${SVG} viewBox="0 0 24 44" width="24" height="44">`
		+ `<path d="M${cx},7V${cap}" stroke="${X.goldLine}" stroke-width="1"/>`
		+ `<rect x="${f(cx - 2.6)}" y="${cap}" width="5.2" height="3.6" rx="1" fill="${X.goldPale}" stroke="${X.goldLine}" stroke-width=".9"/>`
		+ `<circle cx="${cx}" cy="${cy}" r="8" fill="${red ? X.berry : X.goldPale}" stroke="${red ? X.berryDeep : X.goldLine}" stroke-width="1"/>`
		+ `<path d="M${cx - 8},${cy} Q${cx},${cy + 3} ${cx + 8},${cy}" fill="none" stroke="${red ? X.gold : X.goldLine}" stroke-width="1"/>`
		+ `<path d="M${f(cx - 4.4)},${f(cy - 4.6)} A6,6 0 0 0 ${cx - 6},${f(cy - 0.4)}" fill="none" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="1.4" stroke-linecap="round"/>`
		+ '</svg>';
}

// もみの小枝・雪の帯・玉（右下の枝）
type Pt = [number, number];
const qb = (p0: Pt, p1: Pt, p2: Pt, t: number): Pt => [(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]];
const qbt = (p0: Pt, p1: Pt, p2: Pt, t: number): number => Math.atan2(2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]));

// もみの小枝：針は先へ向けて斜めに、根元ほど長い
function twig(r: () => number, p0: Pt, p1: Pt, p2: Pt, len: number, dens: number, sw = 1.8): string {
	const groups: string[][] = FIR_GREENS.map(() => []);
	for (let i = 0; i <= dens; i++) {
		const t = i / dens;
		const [x, y] = qb(p0, p1, p2, t);
		const a = qbt(p0, p1, p2, t);
		const L = len * (1 - t * 0.6);
		for (const side of [-1, 1]) {
			for (let k = 0; k < 2; k++) {
				const aa = a + side * (0.75 + r() * 0.45);
				const l = L * (0.75 + r() * 0.35);
				const ox = x + (r() - 0.5) * 1.5, oy = y + (r() - 0.5) * 1.5;
				groups[Math.floor(r() * 4)].push(needle(ox, oy, aa, l));
			}
		}
	}
	return `<path d="M${f(p0[0])},${f(p0[1])} Q${f(p1[0])},${f(p1[1])} ${f(p2[0])},${f(p2[1])}" fill="none" stroke="#5B4332" stroke-width="${sw}" stroke-linecap="round"/>`
		+ `<g stroke-width="1.25" stroke-linecap="round" fill="none">${strokeGroups(FIR_GREENS, groups)}</g>`;
}

// 枝の上側に沿う、やわらかい雪の帯
function snowOn(p0: Pt, p1: Pt, p2: Pt, from: number, to: number, th: number): string {
	const top: Pt[] = [], bot: Pt[] = [];
	for (let i = 0; i <= 20; i++) {
		const t = from + (to - from) * i / 20;
		const [x, y] = qb(p0, p1, p2, t);
		const a = qbt(p0, p1, p2, t);
		const nx = Math.cos(a - Math.PI / 2), ny = Math.sin(a - Math.PI / 2);
		const k = Math.sin(Math.PI * i / 20);
		top.push([x + nx * (4 + th * k), y + ny * (4 + th * k)]);
		bot.push([x + nx * 2, y + ny * 2]);
	}
	const pts = top.concat(bot.reverse());
	return `<path d="M${pts.map(p => `${f(p[0])},${f(p[1])}`).join(' L')} Z" fill="#FFFFFF" stroke="#D3DDE4" stroke-width=".8" stroke-linejoin="round"/>`;
}

function bauble(x: number, y: number, len: number, r: number, red: boolean): string {
	return `<path d="M${f(x)},${f(y)}V${f(y + len)}" stroke="${X.goldLine}" stroke-width="1"/>`
		+ `<rect x="${f(x - r * 0.32)}" y="${f(y + len)}" width="${f(r * 0.64)}" height="${f(r * 0.42)}" rx="1" fill="${X.goldPale}" stroke="${X.goldLine}" stroke-width=".9"/>`
		+ `<circle cx="${f(x)}" cy="${f(y + len + r * 1.3)}" r="${f(r)}" fill="${red ? X.berry : X.goldPale}" stroke="${red ? X.berryDeep : X.goldLine}" stroke-width="1"/>`
		+ `<path d="M${f(x - r)},${f(y + len + r * 1.3)} Q${f(x)},${f(y + len + r * 1.7)} ${f(x + r)},${f(y + len + r * 1.3)}" fill="none" stroke="${red ? X.gold : X.goldLine}" stroke-width="1"/>`
		+ `<path d="M${f(x - r * 0.55)},${f(y + len + r * 0.75)} A${f(r * 0.75)},${f(r * 0.75)} 0 0 0 ${f(x - r * 0.75)},${f(y + len + r * 1.25)}" fill="none" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="1.4" stroke-linecap="round"/>`;
}

/** 開いた画面の右下：雪の積もったもみの枝 2 本に、玉 3 つと柊（360×230） */
export function xmasCornerSvg(): string {
	const w = 360, h = 230;
	const r = hataSeasonRng(12);
	const M: [Pt, Pt, Pt] = [[w + 20, h * 0.7], [w * 0.55, h * 0.18], [w * 0.12, h * 0.42]];
	const B: [Pt, Pt, Pt] = [[w + 20, h * 1.02], [w * 0.7, h * 0.62], [w * 0.36, h * 0.82]];
	const side = (P: [Pt, Pt, Pt], t: number, ang: number, L: number, len: number, dens: number) => {
		const [x, y] = qb(P[0], P[1], P[2], t);
		const a = qbt(P[0], P[1], P[2], t) + ang;
		const e: Pt = [x + Math.cos(a) * L, y + Math.sin(a) * L];
		const c: Pt = [x + Math.cos(a - ang * 0.3) * L * 0.55, y + Math.sin(a - ang * 0.3) * L * 0.55];
		return twig(r, [x, y], c, e, len, dens, 1.4);
	};
	let s = side(M, 0.22, -0.5, 70, 18, 22) + side(M, 0.45, 0.55, 60, 16, 18) + side(M, 0.62, -0.45, 50, 14, 16)
		+ side(B, 0.3, -0.5, 54, 15, 16) + side(B, 0.55, 0.5, 44, 13, 14)
		+ twig(r, M[0], M[1], M[2], 24, 70, 2.6) + twig(r, B[0], B[1], B[2], 20, 50, 2.2)
		+ snowOn(M[0], M[1], M[2], 0.12, 0.62, 7) + snowOn(B[0], B[1], B[2], 0.18, 0.6, 5);
	const [ax, ay] = qb(M[0], M[1], M[2], 0.5);
	const [bx, by] = qb(M[0], M[1], M[2], 0.3);
	const [cx, cy] = qb(B[0], B[1], B[2], 0.62);
	s += bauble(ax, ay + 6, 18, 11, true) + bauble(bx, by + 8, 30, 8.5, false) + bauble(cx, cy + 6, 10, 7.5, true);
	s += `<g transform="translate(${f(w * 0.84)},${f(h * 0.82)}) scale(1.35)">${strip(hollySprigAt(44))}</g>`;
	return `<svg ${SVG} viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${s}</svg>`;
}

// ============================================================
// お正月
// ============================================================

function umeAt(size: number, color: string): string {
	let petals = '';
	for (let i = 0; i < 5; i++) {
		const a = (Math.PI * 2 / 5) * i - Math.PI / 2;
		petals += `<circle cx="${f(Math.cos(a) * 4.6)}" cy="${f(Math.sin(a) * 4.6)}" r="3.5"/>`;
	}
	const stamens = [0, 1, 2, 3, 4].map(i => {
		const a = (Math.PI * 2 / 5) * i + Math.PI / 5 - Math.PI / 2;
		return `<circle cx="${f(Math.cos(a) * 3.4)}" cy="${f(Math.sin(a) * 3.4)}" r=".7"/>`;
	}).join('');
	return `<svg ${SVG} viewBox="-10 -10 20 20" width="${size}" height="${size}">`
		+ `<g fill="${N.paper}" stroke="${color}" stroke-width="1.2">${petals}</g>`
		+ `<circle r="2.2" fill="${N.paper}" stroke="${color}" stroke-width="1"/>`
		+ `<g fill="${color}">${stamens}</g>`
		+ '</svg>';
}

/** 見出しの前の梅（白い花びらに朱の線） */
export function umeSvg(): string {
	return umeAt(16, N.shu);
}

function mizuhikiAt(w: number): string {
	const loop = (k: number) => `M0,0 C${f(8 * k)},${f(-13 * k)} ${f(30 * k)},${f(-21 * k)} ${f(38 * k)},${f(-9 * k)} C${f(43 * k)},${f(-1 * k)} ${f(26 * k)},${f(5 * k)} 0,0`;
	const tail = (i: number) => `M${f(1.4 + i * 1.7)},1 C${f(4 + i * 1.7)},12 ${f(10 + i * 1.9)},22 ${f(17 + i * 2)},33`;
	const cords = [1, 0.88, 0.76, 0.64].map(k => `<path d="${loop(k)}"/>`).join('') + [0, 1, 2, 3].map(i => `<path d="${tail(i)}"/>`).join('');
	const side = (col: string, edge: string | null) => '<g fill="none" stroke-linecap="round">'
		+ (edge ? `<g stroke="${edge}" stroke-width="2.1">${cords}</g>` : '')
		+ `<g stroke="${col}" stroke-width="${edge ? 1.1 : 1.5}">${cords}</g></g>`;
	return `<svg ${SVG} viewBox="-46 -26 92 64" width="${w}" height="${f(w * 64 / 92)}">`
		+ side(N.shu, null)
		+ `<g transform="scale(-1,1)">${side('#FFFFFF', '#BDAE92')}</g>`
		+ `<rect x="-4" y="-5.5" width="8" height="10" rx="1.6" fill="${N.paper}" stroke="${N.goldLine}" stroke-width="1"/>`
		+ `<path d="M-4,-2 H4 M-4,1.2 H4" stroke="${N.gold}" stroke-width=".8"/>`
		+ '</svg>';
}

/** 今日の窓の右上の紅白の水引の蝶結び（右が朱、左が白にふち線、真ん中に金の帯） */
export function mizuhikiKnotSvg(): string {
	return mizuhikiAt(78);
}

/** 上の帯の小さな蝶結び（25%・78% の所に 1 つずつ置く） */
export function mizuhikiBowSvg(): string {
	return mizuhikiAt(46);
}

/** 上の帯の 5 本の水引（朱・朱・白・白・金）。横に繰り返すタイル（40×44） */
export function mizuhikiLineSvg(): string {
	const w = 40;
	const ys = [3.5, 6, 8.5, 11, 13.5];
	const cols = [N.shu, N.shu, '#FFFFFF', '#FFFFFF', N.gold];
	let cords = '';
	ys.forEach((y, i) => {
		if (cols[i] === '#FFFFFF') cords += `<path d="M0,${y}H${w}" stroke="#C9BBA0" stroke-width="2.2"/>`;
		cords += `<path d="M0,${y}H${w}" stroke="${cols[i]}" stroke-width="${cols[i] === '#FFFFFF' ? 1.3 : 1.6}"/>`;
	});
	return `<svg ${SVG} viewBox="0 0 ${w} 44" width="${w}" height="44">${cords}</svg>`;
}

/** ToDo の済み：朱の「済」の判子（傾けた輪とチェック） */
export function hankoSvg(): string {
	return `<svg ${SVG} viewBox="-12 -12 24 24" width="24" height="24">`
		+ `<g transform="rotate(-10)" fill="none" stroke="${N.shu}" stroke-linecap="round" stroke-linejoin="round">`
		+ '<circle r="10" stroke-width="1.8" stroke-dasharray="20 1.2 14 0.8 27"/>'
		+ '<circle r="7.6" stroke-width=".7" stroke-opacity=".7"/>'
		+ '<path d="M-4.4,0.4 L-1.2,3.6 L4.8,-3.6" stroke-width="2.2"/>'
		+ '</g></svg>';
}

/** 何もないときの鏡餅（三方・橙・裏白） */
export function kagamimochiSvg(): string {
	const size = 64;
	return `<svg ${SVG} viewBox="-42 -46 84 92" width="${size}" height="${f(size * 92 / 84)}">`
		// 三方
		+ `<path d="M-30,24 H30 L26,32 H-26 Z" fill="${N.paper}" stroke="${N.goldLine}" stroke-width="1.2" stroke-linejoin="round"/>`
		+ `<path d="M-22,32 L-18,42 H18 L22,32" fill="none" stroke="${N.goldLine}" stroke-width="1.2" stroke-linejoin="round"/>`
		+ `<path d="M-6,36 h12 v4 h-12 z" fill="none" stroke="${N.goldLine}" stroke-width=".9"/>`
		// 四方紅
		+ `<path d="M-28,24 L0,14 L28,24" fill="none" stroke="${N.shu}" stroke-width="1.6"/>`
		// 裏白
		+ `<g fill="none" stroke="${N.pine}" stroke-width="1.1" stroke-linecap="round">`
		+ '<path d="M-6,12 C-16,8 -26,10 -34,16"/><path d="M-12,10 l-2,4 M-18,9.6 l-2,4.4 M-24,10.6 l-2.2,4.2 M-29,13 l-1.6,3.8 M-14,9.8 l-1,-3.6 M-20,9.6 l-1.4,-3.4 M-26,11 l-1.6,-3"/>'
		+ '<path d="M6,12 C16,8 26,10 34,16"/><path d="M12,10 l2,4 M18,9.6 l2,4.4 M24,10.6 l2.2,4.2 M29,13 l1.6,3.8 M14,9.8 l1,-3.6 M20,9.6 l1.4,-3.4 M26,11 l1.6,-3"/>'
		+ '</g>'
		// 餅 2 段
		+ '<path d="M-24,18 C-25,4 -12,-1 0,-1 C12,-1 25,4 24,18 Z" fill="#FFFFFF" stroke="#8A8072" stroke-width="1.2"/>'
		+ '<path d="M-17,-1 C-18,-12 -8,-16 0,-16 C8,-16 18,-12 17,-1 Z" fill="#FFFFFF" stroke="#8A8072" stroke-width="1.2"/>'
		// 橙と葉
		+ '<circle cx="0" cy="-23" r="8" fill="#F0A13A" stroke="#B86D14" stroke-width="1.1"/>'
		+ `<path d="M0,-31 C4,-37 10,-37 13,-34 C9,-31 4,-30 0,-31 Z" fill="${N.pineLight}" stroke="${N.pine}" stroke-width=".9"/>`
		+ '</svg>';
}

/** 読み込み中の独楽（揺れは CSS で付ける） */
export function komaSvg(): string {
	const size = 40;
	const body = 'M-20,-2 C-20,-9 -11,-12 0,-12 C11,-12 20,-9 20,-2 C20,4 8,14 0,22 C-8,14 -20,4 -20,-2 Z';
	return `<svg ${SVG} viewBox="-24 -26 48 54" width="${size}" height="${f(size * 54 / 48)}">`
		+ `<defs><clipPath id="koma-body"><path d="${body}"/></clipPath></defs>`
		+ `<ellipse cx="0" cy="25" rx="10" ry="1.6" fill="${N.sumi}" fill-opacity=".12"/>`
		+ `<path d="M0,-12 V-24" stroke="${N.strawDeep}" stroke-width="3" stroke-linecap="round"/>`
		+ '<g clip-path="url(#koma-body)">'
		+ `<rect x="-24" y="-14" width="48" height="40" fill="${N.paper}"/>`
		+ `<path d="M-48,-14 v40 M-36,-14 v40 M-24,-14 v40 M-12,-14 v40 M0,-14 v40 M12,-14 v40 M24,-14 v40 M36,-14 v40" stroke="${N.shu}" stroke-width="5"/>`
		+ `<rect x="-24" y="-3" width="48" height="4" fill="${N.indigo}"/>`
		+ `<rect x="-24" y="6" width="48" height="2.4" fill="${N.gold}"/>`
		+ '</g>'
		+ `<path d="${body}" fill="none" stroke="${N.sumi}" stroke-width="1.3"/>`
		+ `<path d="M0,22 V26" stroke="${N.sumi}" stroke-width="1.6" stroke-linecap="round"/>`
		+ '</svg>';
}

/** 段のついた霞の形（上の帯と、少しずれた下の帯をつないだ輪郭）。x,y は左上、len は上の帯の長さ */
export function kasumiShape(x: number, y: number, len: number, th = 30, shift = 60, len2 = len * 0.8): string {
	const r = th / 2;
	const x2 = x + shift, y2 = y + th - 6;
	const right1 = x + len, right2 = x2 + len2;
	return `M${f(x + r)},${f(y)} H${f(right1 - r)} A${f(r)},${f(r)} 0 0 1 ${f(right1 - r + r * 0.4)},${f(y + th - 2)}`
		+ ` H${f(right2 - r)} A${f(r)},${f(r)} 0 0 1 ${f(right2 - r)},${f(y2 + th)} H${f(x2 + r)} A${f(r)},${f(r)} 0 0 1 ${f(x2 + r - r * 0.6)},${f(y2 + 6)}`
		+ ` H${f(x + r)} A${f(r)},${f(r)} 0 0 1 ${f(x + r)},${f(y)} Z`;
}

/** 青海波のパターン（線だけ）。id は呼ぶ側の文書の中でだけ一意にする */
function seigaihaPattern(id: string, col: string, op: number): string {
	const wave = (cx: number, cy: number) => [12, 9, 6, 3].map((r, i) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${i === 0 ? '#F3E6C6' : 'none'}" stroke="${col}" stroke-opacity="${op}" stroke-width=".8"/>`).join('');
	return `<pattern id="${id}" width="24" height="12" patternUnits="userSpaceOnUse">${wave(0, 6)}${wave(24, 6)}${wave(12, 12)}${wave(0, 18)}${wave(24, 18)}</pattern>`;
}

/**
 * 地のすやり霞（880×560 のタイル。横にも縦にも繰り返す）。段のある霞を 2 本、互い違いに置き、中は線の青海波、ふちは金の線。
 * 霞はタイルの端に掛けないので、繰り返しても継ぎ目が見えない。
 */
export function kasumiTileSvg(): string {
	const shapes = [
		kasumiShape(60, 80, 380, 30, 70, 300),
		kasumiShape(430, 330, 380, 30, -60, 300),
	];
	return `<svg ${SVG} width="880" height="560">`
		+ `<defs>${seigaihaPattern('kt-sg', N.gold, 0.42)}</defs>`
		+ shapes.map(d => `<path d="${d}" fill="url(#kt-sg)" fill-opacity=".9"/><path d="${d}" fill="none" stroke="${N.gold}" stroke-opacity=".6" stroke-width="1.1"/>`).join('')
		+ '</svg>';
}

// 光琳風の松のかたまり（半円に放射の線）
const tuft = (cx: number, cy: number, rr: number, rot: number): string => {
	let l = '';
	for (let i = 0; i <= 10; i++) {
		const a = Math.PI + (Math.PI / 10) * i;
		l += `M0,0L${f(Math.cos(a) * rr)},${f(Math.sin(a) * rr)}`;
	}
	return `<g transform="translate(${f(cx)},${f(cy)}) rotate(${rot})"><path d="M${f(-rr)},0 A${f(rr)},${f(rr)} 0 0 1 ${f(rr)},0 Z" fill="${N.pine}"/><path d="${l}" stroke="${N.pineLight}" stroke-width="1" stroke-opacity=".8"/><path d="M${f(-rr)},0 A${f(rr)},${f(rr)} 0 0 1 ${f(rr)},0" fill="none" stroke="${N.pineDeep}" stroke-width="1.2"/></g>`;
};

/** 開いた画面の右下：段のある金の霞（青海波）に、光琳風の松と紅白の梅（380×240） */
export function nyCornerSvg(): string {
	const w = 380, h = 240;
	const k = kasumiShape(w * 0.18, h * 0.52, w * 0.95, 26, 50, w * 0.8);
	const pine = `<g transform="translate(${f(w + 8)},${f(h * 0.6)})">`
		+ '<path d="M0,0 C-30,-18 -60,-30 -110,-34 C-140,-36 -160,-46 -186,-62 M-70,-30 C-84,-52 -100,-62 -128,-70 M-140,-40 C-150,-30 -170,-26 -196,-30" fill="none" stroke="#4A3A2E" stroke-width="6" stroke-linecap="round"/>'
		+ tuft(-188, -66, 26, -10) + tuft(-160, -54, 20, 8) + tuft(-130, -74, 22, -16) + tuft(-104, -62, 18, 12) + tuft(-198, -32, 18, 6) + tuft(-60, -32, 18, -12)
		+ '</g>';
	const at = (x: number, y: number, s: number, col: string) => `<g transform="translate(${f(x)},${f(y)}) scale(${f(s)})">${strip(umeAt(20, col))}</g>`;
	const bx = w * 0.42, by = h * 0.78;
	const plum = `<path d="M${f(w + 4)},${f(h * 0.96)} C${f(w * 0.84)},${f(h * 0.9)} ${f(w * 0.66)},${f(h * 0.92)} ${f(bx)},${f(by)} M${f(w * 0.66)},${f(h * 0.9)} C${f(w * 0.62)},${f(h * 0.8)} ${f(w * 0.6)},${f(h * 0.72)} ${f(w * 0.55)},${f(h * 0.66)}" fill="none" stroke="#3E2F26" stroke-width="3.4" stroke-linecap="round"/>`
		+ at(bx, by, 1.5, N.shu) + at(w * 0.55, h * 0.66, 1.25, N.shu) + at(w * 0.78, h * 0.9, 1.1, N.gold)
		+ `<circle cx="${f(w * 0.5)}" cy="${f(h * 0.84)}" r="3" fill="${N.shu}"/><circle cx="${f(w * 0.6)}" cy="${f(h * 0.76)}" r="2.6" fill="${N.shu}"/><circle cx="${f(w * 0.68)}" cy="${f(h * 0.94)}" r="2.4" fill="${N.shu}"/>`;
	return `<svg ${SVG} viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`
		+ `<defs>${seigaihaPattern('ncz', N.gold, 0.45)}</defs>`
		+ `<path d="${k}" fill="url(#ncz)"/><path d="${k}" fill="none" stroke="${N.gold}" stroke-opacity=".7" stroke-width="1.1"/>`
		+ pine + plum + '</svg>';
}

// ============================================================
// CSS の変数
// ============================================================

export type HataSeasonVarName = '--hs-motif' | '--hs-empty' | '--hs-loading' | '--hs-done' | '--hs-knot' | '--hs-garland' | '--hs-garland-ball-start' | '--hs-garland-ball-end' | '--hs-garland-knot' | '--hs-corner';

const seasonVarsCache = new Map<HataSeason, Readonly<Record<HataSeasonVarName, string>>>();

/**
 * シェルの根に置く季節の絵の変数。どれも data URI の url() か none。季節ごとに 1 度だけ作り、同じものを返す。
 * --hs-motif 見出しの模様 ／ --hs-empty 何もないとき ／ --hs-loading 読み込み中 ／ --hs-done ToDo の済み（クリスマスは色だけなので none）／
 * --hs-knot 今日の窓の結び目 ／ --hs-garland 上の帯（綱と針・水引だけ）／ --hs-garland-ball-start・-end 帯の左右の空きに吊るす玉（お正月は none）／
 * --hs-garland-knot 上の帯の蝶結び（クリスマスは none）／ --hs-corner 右下の枝
 */
export function hataSeasonVars(season: HataSeason): Readonly<Record<HataSeasonVarName, string>> {
	const cached = seasonVarsCache.get(season);
	if (cached) return cached;
	const u = hataSvgUrl;
	const vars: Record<HataSeasonVarName, string> = season === 'holly' ? {
		'--hs-motif': u(hollySprigSvg()),
		'--hs-empty': u(wreathSvg()),
		'--hs-loading': u(ornamentSvg()),
		'--hs-done': 'none',
		'--hs-knot': u(bowSvg()),
		'--hs-garland': u(garlandTileSvg()),
		'--hs-garland-ball-start': u(garlandBallSvg(true)),
		'--hs-garland-ball-end': u(garlandBallSvg(false)),
		'--hs-garland-knot': 'none',
		'--hs-corner': u(xmasCornerSvg()),
	} : {
		'--hs-motif': u(umeSvg()),
		'--hs-empty': u(kagamimochiSvg()),
		'--hs-loading': u(komaSvg()),
		'--hs-done': u(hankoSvg()),
		'--hs-knot': u(mizuhikiKnotSvg()),
		'--hs-garland': u(mizuhikiLineSvg()),
		'--hs-garland-ball-start': 'none',
		'--hs-garland-ball-end': 'none',
		'--hs-garland-knot': u(mizuhikiBowSvg()),
		'--hs-corner': u(nyCornerSvg()),
	};
	const frozen = Object.freeze(vars);
	seasonVarsCache.set(season, frozen);
	return frozen;
}
