/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 対岸の街の並びの決まり（遠景の設計 5.1・5.2・5.4）。three も DOM も使わない。
// 海面の高さ・海岸線・岬・川とアーチ橋・港・建物の層・並木と街灯・船の航路・山の稜線を、ここだけで決める。
// 形を組む側（scene/city.js）・車の光（city-traffic.js）・山（mountains.js）・海の映り込み（sea.js）・船（ship.js）が同じ並びを使う。
// 座標：カメラは原点付近から −z を向く。x は右が正。長さは m。

import { createRng, between } from './rng.js';

export const SEA_Y = -60;
/** 護岸の上・陸の面の高さ */
export const LAND_Y = SEA_Y + 4;

/** 海岸線の弓なりの 2 つの数（真ん中の z と、弓の深さ）。シェーダー（city.js・city-traffic.js）も同じ数で組む */
export const COAST = Object.freeze({ z0: -1325, bow: 0.000025 });

/** 海岸線（護岸の縁）の z。ごく浅い弓なりで、湾の内から対岸を見る形になる */
export function coastZ(x) {
	return COAST.z0 + COAST.bow * x * x;
}

/** 陸の左右の端（岬の先）。端の 300 m は前の縁を円く後ろへ引く */
export const LAND_X = [-3100, 3100];
const CAPE = 300;

/** 陸の前の縁の z。ふだんは海岸線、両端の 300 m は 4 分の 1 の円で後ろへ引いて岬にする */
export function landFrontZ(x) {
	const a = Math.abs(x);
	const start = LAND_X[1] - CAPE;
	if (a <= start) return coastZ(x);
	const t = Math.min(a, LAND_X[1]) - start;
	return coastZ(start) - (CAPE - Math.sqrt(CAPE * CAPE - t * t));
}

/** 岸からの奥行き（m）：遊歩道は 0〜promenade、海沿いの道は road の帯、建物の手前の縁は cityBack より奥 */
export const SHORE = { promenade: 14, road: [18, 34], cityBack: 40 };

/** 遊歩道・海沿いの道を通す x の範囲（岬の丸みの手前まで） */
export const SHORE_X = [-2780, 2780];

/** 海沿いの道の車線の z（車線 0 が海の側） */
export function shoreRoadZ(x, lane) {
	return coastZ(x) - (lane === 0 ? 22 : 30);
}

/** 街を割る川：中心の x・半幅・山すその z */
export const RIVER = { x: -150, half: 55, end: -2350 };

/** 川の中心の x（ゆるく蛇行する） */
export function riverX(z) {
	return RIVER.x + 18 * Math.sin((z + 1325) / 260);
}

/** 川の中か（岸より奥、山すそより手前）。margin だけ広く見る */
export function inRiver(x, z, margin = 0) {
	const cx = riverX(z);
	if (z > coastZ(cx)) return false;
	if (z < RIVER.end - margin) return false;
	return Math.abs(x - cx) < RIVER.half + margin;
}

/** 海の面の半分の大きさ（sea.js の板は ±3000） */
export const SEA_HALF = 3000;
/** 陸の奥の縁の z（山並みより奥） */
const LAND_BACK = -3000;

/** 川の岸（side −1 が左岸、+1 が右岸）が海岸線と出会う所の z */
function bankMeetsCoast(side) {
	let z = coastZ(RIVER.x + side * RIVER.half);
	for (let i = 0; i < 4; i++) z = coastZ(riverX(z) + side * RIVER.half);
	return z;
}

/** 川の岸の点の列（河口から山すそへ、25 m おき） */
function bank(side) {
	const out = [];
	const z0 = bankMeetsCoast(side);
	for (let z = z0; z > RIVER.end; z -= 25) out.push([riverX(z) + side * RIVER.half, z]);
	out.push([riverX(RIVER.end) + side * RIVER.half, RIVER.end]);
	return out;
}

/** 陸の前の縁の点の列（x の小さい方から、25 m おき） */
function front(xFrom, xTo) {
	const out = [];
	for (let x = xFrom; x < xTo; x += 25) out.push([x, landFrontZ(x)]);
	out.push([xTo, landFrontZ(xTo)]);
	return out;
}

/** 陸の輪郭 [x, z] の列（左の岬の先から前の縁 → 川の左岸を奥へ → 右岸を手前へ → 前の縁 → 右の岬 → 奥の縁） */
export function landOutline() {
	const left = bank(-1), right = bank(1);
	return [
		...front(LAND_X[0], left[0][0]),
		...left.slice(1),
		...right.slice().reverse().slice(0, -1),
		...front(right[0][0], LAND_X[1]),
		[LAND_X[1], LAND_BACK], [LAND_X[0], LAND_BACK],
	];
}

/** 海の輪郭 [x, z] の列（手前の 2 隅 → 右の端から海岸線をたどり、川をさかのぼって戻る → 左の端） */
export function seaOutline() {
	const left = bank(-1), right = bank(1);
	return [
		[-SEA_HALF, SEA_HALF], [SEA_HALF, SEA_HALF],
		...front(right[0][0], SEA_HALF).reverse(),
		...right.slice(1),
		...left.slice().reverse().slice(0, -1),
		...front(-SEA_HALF, left[0][0]).reverse(),
	];
}

const ARCH_Z = coastZ(RIVER.x) - (SHORE.road[0] + SHORE.road[1]) / 2;
/** 海沿いの道が河口を渡る鋼のアーチ橋（支間 130 m） */
export const ARCH = Object.freeze({ x0: riverX(ARCH_Z) - 65, x1: riverX(ARCH_Z) + 65, z: ARCH_Z, rise: 34, deckY: LAND_Y + 6 });

/** アーチの 2 本のリブの、桁の中心からの z のずれ（m） */
export const ARCH_RIB_DZ = 9;

/** アーチの高さ（放物線。両端で桁の高さ、真ん中で rise だけ上） */
export function archY(x) {
	const xc = (ARCH.x0 + ARCH.x1) / 2, half = (ARCH.x1 - ARCH.x0) / 2;
	return ARCH.deckY + ARCH.rise * (1 - ((x - xc) / half) ** 2);
}

/** 海沿いの道の持ち上げ（m）。桁（両岸に 10 m ずつ掛かる）の上で桁の高さ、取り付けの坂 60 m で陸の高さへ */
export function roadLift(x) {
	const out = Math.max(ARCH.x0 - 10 - x, x - (ARCH.x1 + 10), 0);
	return (ARCH.deckY - LAND_Y) * Math.max(0, 1 - out / 60);
}

/** アーチのリブに沿った灯り（リブの 1 m 上、6.5 m おき） */
export function archLights() {
	const out = [];
	const n = Math.round((ARCH.x1 - ARCH.x0) / 6.5);
	for (const dz of [-ARCH_RIB_DZ, ARCH_RIB_DZ]) {
		for (let i = 0; i <= n; i++) {
			const x = ARCH.x0 + ((ARCH.x1 - ARCH.x0) * i) / n;
			out.push({ x, y: archY(x) + 1, z: ARCH.z + dz });
		}
	}
	return out;
}

/** 川の奥に架かる平らな橋の z（陸の道の筋の上。筋は 60 m おきで、中心は 30 + 60k） */
export const INNER_BRIDGES = [-1710, -2070];

/** 奥の橋を渡る道：川の中心から左右に half m、道の中心から前後に side m */
export const INNER_ROAD = Object.freeze({ half: 260, side: 12 });

/** 港（倉庫・クレーン・コンテナ）の x の範囲 */
export const PORT = Object.freeze({ x0: -980, x1: -480 });

/** 1F の船の航路（z と、行き来の幅） */
export const SHIP_LANE = Object.freeze({ z: -1150, span: 1300 });

const ROUND = new Set(['round', 'spire']);

const NO_WINDOWS = new Set(['shed', 'stack', 'crane']);

/** 窓の灯りがある建物か（倉庫・コンテナ・クレーンにはない。海の映り込みの絵で使う） */
export function hasWindows(b) {
	return !NO_WINDOWS.has(b.kind);
}

/** 建物の足もとの範囲。z1 が手前（海の側） */
export function footprint(b) {
	if (ROUND.has(b.kind)) {
		const r = Math.min(b.w, b.d) * 0.55;
		return { x0: b.x - r, x1: b.x + r, z0: b.z - r, z1: b.z + r };
	}
	return { x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 };
}

/** 足もとの x の範囲で、いちばん奥にある海岸線の z（弓なりなので |x| が小さい所ほど奥） */
function coastBehind(x0, x1) {
	return Math.min(coastZ(x0), coastZ(x1), x0 < 0 && x1 > 0 ? coastZ(0) : Infinity);
}

const overlaps = (a, b, gap) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.z0 < b.z1 + gap && b.z0 < a.z1 + gap;

/** 建物の層：back は岸から手前の縁までの奥行き、n は置こうとする数 */
const LAYERS = [
	{ layer: 'low', back: [40, 160], n: 260, h: [8, 28], w: [12, 34], d: [12, 30], x: [-2900, 2900], glass: 0.1, edge: 0.02, kinds: [['box', 0.8], ['slant', 0.92], ['round', 1]] },
	{ layer: 'mid', back: [160, 330], n: 220, h: [22, 70], w: [16, 44], d: [14, 40], x: [-2900, 2900], glass: 0.35, edge: 0.03, kinds: [['box', 0.65], ['step', 0.8], ['round', 0.9], ['slant', 1]] },
	{ layer: 'core', back: [280, 480], n: 110, h: [70, 240], w: [24, 56], d: [22, 50], x: [-1200, 1200], glass: 0.7, edge: 0.12, kinds: [['step', 0.35], ['slant', 0.55], ['round', 0.7], ['box', 1]] },
	{ layer: 'far', back: [480, 800], n: 200, h: [30, 110], w: [16, 52], d: [14, 44], x: [-2900, 2900], glass: 0.4, edge: 0.02, kinds: [['box', 0.85], ['round', 1]] },
];

const SPIRES = [[-380, -1480, 235], [520, -1600, 270], [1350, -1450, 205]];

function portLayout(rng) {
	const list = [];
	const at = (x, back, w, d) => coastZ(x) - back - d / 2;
	// 岸の縁のガントリークレーン 3 基（道より手前の岸壁）
	for (const x of [-900, -770, -640]) {
		list.push({ kind: 'crane', layer: 'port', x, z: at(x, 2, 26, 14), h: 55, w: 26, d: 14, seed: rng(), glass: false, edge: false, style: 0 });
	}
	// 道の奥に倉庫 6 棟（3 列 × 2 段）
	for (let i = 0; i < 3; i++) {
		for (const back of [44, 78]) {
			const x = -945 + i * 70;
			list.push({ kind: 'shed', layer: 'port', x, z: at(x, back, 60, 25), h: between(rng, 10, 14), w: 60, d: 25, seed: rng(), glass: false, edge: false, style: 0 });
		}
	}
	// コンテナの山（12 m × 2.6 m を 1〜4 段）
	for (let i = 0; i < 12; i++) {
		for (let r = 0; r < 5; r++) {
			if (rng() < 0.18) continue;
			const x = -716 + i * 18;
			list.push({ kind: 'stack', layer: 'port', x, z: at(x, 46 + r * 14, 12, 2.6 * 4), h: 2.6 * (1 + Math.floor(rng() * 4)), w: 12, d: 10.4, seed: rng(), glass: false, edge: false, style: 0 });
		}
	}
	return list;
}

function pickKind(kinds, r) {
	for (const [k, upTo] of kinds) if (r < upTo) return k;
	return kinds.at(-1)[0];
}

/** 街の並び。kind: box・round・step・slant・spire・shed・crane・stack、layer: low・mid・core・far・port、style: 窓の並び 0 ます目・1 横の帯・2 全面ガラス */
export function cityLayout() {
	const rng = createRng(20261206);
	const list = [];
	const taken = [];
	const port = portLayout(rng);
	const portZone = { x0: PORT.x0 - 10, x1: PORT.x1 + 10, z0: coastZ(PORT.x1) - 150, z1: coastZ(PORT.x0) };
	for (const [x, z, h] of SPIRES) {
		const b = { kind: 'spire', layer: 'core', x, z, h, w: 30, d: 30, seed: rng(), glass: true, edge: true, style: 2 };
		list.push(b);
		taken.push(footprint(b));
	}
	for (const L of LAYERS) {
		for (let i = 0; i < L.n; i++) {
			for (let tries = 0; tries < 30; tries++) {
				const x = between(rng, L.x[0], L.x[1]);
				const w = between(rng, L.w[0], L.w[1]);
				const d = between(rng, L.d[0], L.d[1]);
				const back = between(rng, L.back[0], L.back[1]);
				const centre = 1 - Math.min(1, Math.abs(x) / 1500);
				const h = Math.min(L.h[1], L.h[0] + (L.h[1] - L.h[0]) * (0.35 * rng() + 0.65 * centre * rng()));
				let kind = pickKind(L.kinds, rng());
				if (kind === 'step' && h < 40) kind = 'box';
				const z = coastBehind(x - w / 2, x + w / 2) - back - d / 2;
				const glass = rng() < L.glass;
				const style = glass ? (rng() < 0.75 ? 2 : 1) : (rng() < 0.55 ? 0 : 1);
				const b = { kind, layer: L.layer, x, z, h, w, d, seed: rng(), glass, edge: rng() < L.edge, style };
				const f = footprint(b);
				if (f.x0 < LAND_X[0] + 150 || f.x1 > LAND_X[1] - 150) continue;
				if (f.z1 > coastBehind(f.x0, f.x1) - SHORE.cityBack) continue;
				if ([[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1], [x, z]].some(([px, pz]) => inRiver(px, pz, 6))) continue;
				if (overlaps(f, portZone, 0)) continue;
				if (taken.some(t => overlaps(f, t, 3))) continue;
				list.push(b);
				taken.push(f);
				break;
			}
		}
	}
	// 奥の橋を渡る道の上には建てない（道に掛かる建物だけを除く。ほかの建物の並びは変えない）
	const roads = INNER_BRIDGES.map(z => {
		const cx = riverX(z);
		return { x0: cx - INNER_ROAD.half, x1: cx + INNER_ROAD.half, z0: z - INNER_ROAD.side, z1: z + INNER_ROAD.side };
	});
	return list.filter(b => !roads.some(r => overlaps(footprint(b), r, 0))).concat(port);
}

/** 遊歩道を x にそって歩き、港と川を飛ばして並べる */
function alongPromenade(step, back, make) {
	const out = [];
	for (let x = SHORE_X[0]; x <= SHORE_X[1]; x += step) {
		if (x >= PORT.x0 && x <= PORT.x1) continue;
		const p = make(x, coastZ(x) - back);
		if (inRiver(p.x, p.z, 4)) continue;
		out.push(p);
	}
	return out;
}

/** 遊歩道の並木（約 14 m おき） */
export function treeRow() {
	const rng = createRng(1406);
	return alongPromenade(14, 9, (x, z) => {
		const jx = x + between(rng, -2, 2);
		return { x: jx, z: coastZ(jx) - 9 + between(rng, -1.5, 1.5), r: between(rng, 3, 5), h: between(rng, 7, 11), seed: (((jx * 0.013) % 1) + 1) % 1 };
	});
}

/** 遊歩道の街灯（25 m おき、護岸の縁の近く） */
export function lampRow() {
	return alongPromenade(25, 3, (x, z) => ({ x, z }));
}

/** 山並み 3 重（手前の丘〜奥の山）。h は陸の面からの高さの帯 */
export const RIDGES = [
	{ z: -2350, hMin: 120, hMax: 240 },
	{ z: -2700, hMin: 220, hMax: 420 },
	{ z: -2980, hMin: 300, hMax: 520 },
];

/** 山の幕の左右の端（x、m） */
export const MOUNTAIN_X = [-3400, 2600];

/**
 * 夜の麓の灯りのます目（mountains.js）：横 cellW m・縦 cellH m のます目ごとに、id = floor(x/cellW)·kx + floor(高さ/cellH)·ky + offset で
 * 灯るかを引く。hash() は負の数を 0 に丸めるので、offset は幕の左の端でも id が正になる大きさにする
 */
export const VILLAGE_CELL = Object.freeze({ cellW: 16, cellH: 9, kx: 13.1, ky: 71.7, offset: 3000 });

/** 稜線 i の z（線のまわりを ±60 m ゆるく前後に揺らす。山の幕と海の映り込みで共有） */
export function ridgeZ(i, x) {
	return RIDGES[i].z + 60 * Math.sin(x / 700 + i);
}

const smooth = t => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** 稜線 i の、陸の面からの高さ（m）。右の端（x ≥ 2400）と左の端（x ≤ −3300）は海に落ちて 0 */
export function ridgeHeight(i, x) {
	if (x >= 2400 || x <= -3300) return 0;
	const R = RIDGES[i];
	const n = 0.5 + 0.5 * (0.55 * Math.sin(x / 530 + i * 1.7) + 0.3 * Math.sin(x / 247 + i * 4.1 + 1.3) + 0.15 * Math.sin(x / 111 + i * 2.3));
	const ends = Math.min(smooth((2400 - x) / 600), smooth((x + 3300) / 500));
	return (R.hMin + (R.hMax - R.hMin) * n) * ends;
}

/**
 * 目 eye（{x, y, z}）から水平の向き (dx, dz)（長さ 1、dz < 0 で奥）を見たときの、稜線の影の高さの角度（ラジアン）。
 * 3 本の稜線のうち一番高く見えるもの。稜線の細かな起伏（mountains.js の rough、±16 m ほど）は入れない
 */
export function ridgeElevation(dx, dz, eye) {
	if (dz > -1e-3) return Math.atan2(LAND_Y - eye.y, 1e5);
	let best = -Math.PI / 2;
	for (let i = 0; i < RIDGES.length; i++) {
		let t = (RIDGES[i].z - eye.z) / dz;
		for (let k = 0; k < 4; k++) t = (ridgeZ(i, eye.x + dx * t) - eye.z) / dz;
		const x = eye.x + dx * t;
		best = Math.max(best, Math.atan2(LAND_Y + ridgeHeight(i, x) - eye.y, t));
	}
	return best;
}

/**
 * 日や月が稜線の上に出ている割合（0〜1）。dir は日・月の向き（長さ 1）。その向きの稜線の影の高さの前後 0.01 ラジアン（約 0.6°）で入れ替える。
 * 目から稜線に隠れていれば、目より稜線に近い海面や街からも隠れている（稜線がより高く見える）ので、海の光の道・街の直射・部屋の光に使える
 */
export function ridgeClear(dir, eye) {
	const n = Math.hypot(dir.x, dir.z) || 1;
	const ridge = ridgeElevation(dir.x / n, dir.z / n, eye);
	return smooth((Math.asin(Math.max(-1, Math.min(1, dir.y))) - ridge + 0.01) / 0.02);
}
