/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 部屋の側：バルコニーの奥の外壁（塗り壁と、腰の高さまでの板張り・軒）と、掃き出しのガラス戸 4 枚。
// ガラスの向こうの部屋は、カーテンより奥の 1 枚の板に、見る向きから奥行きのある箱（床・壁・天井と家具）を計算して描く。
// ガラスの映り込み（空・海・天井・床・手すり・焚き火）は見る角度で強まる。カーテンは頂点を波の形にずらしてひだを作る。
// 夜は部屋の灯りが、ガラス戸の前の床にこぼれる。
// 新しい実時間の明かりは足さず、影は落とさず受けもしない。光と影は、すべてここの素材の中で計算する
// （天井の下の奥にあるので、空の光は右の開いた口からの届きやすさで、日はひさしの下を抜けるかで決める）。

import * as THREE from 'three/webgpu';
import { Fn, If, uniform, attribute, vec2, vec3, vec4, float, color, atan, mix, smoothstep, step, abs, max, min, clamp, fract, floor, sin, cos, exp, pow, sqrt, length, normalize, dot, sign, select, hash, mx_noise_float, positionWorld, positionLocal, positionGeometry, cameraPosition, normalWorld, uv } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { setColor } from './sky.js';
import { roomLight } from '../logic/room-light.js';

const OPEN_HALF = 2.6; // 開口の半分の幅（ガラス戸 4 枚で 5.2m）
const DOOR_H = 2.3; // 開口の高さ（床から）
const WALL_D = 0.3; // 外壁の厚み（開口の脇の見込み）
const FRAME = 0.05; // 枠の見付け
const REFLECT_DZ = 0.085; // 映り込みを計算するガラスの面（2 本のレールの間）
const CURTAIN_DZ = 0.2; // カーテンの中心
const GLASS_DZ = 0.28; // 部屋を描く板（カーテンより奥）
const ROOM_X = 3.9; // 部屋の幅の半分
const ROOM_H = 2.6; // 部屋の天井の高さ
const ROOM_DZ = 0.27; // 部屋の箱の手前の面
const ROOM_DEPTH = 3.2; // 部屋の奥行き
const RAIL_H = 1.1; // バルコニーの手すりの高さ（映り込みの縞）
const FIRE_AT = new THREE.Vector3(0, 0.78, -0.6); // 焚き火の明かりの位置（fire.js の光と同じ）
const HEAVY = [[-2.62, -2.08], [2.08, 2.62]]; // 厚手のカーテン（両脇に寄せてある）
const LACE = [[-2.15, -0.35], [0.95, 2.15]]; // レースのカーテン（半分引いてある）

const smooth = (e0, e1, x) => {
	const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
	return t * t * (3 - 2 * t);
};

/**
 * @param {{ balcony: { WALL_X: number, Z_FRONT: number, Z_BACK: number, CEIL_Y: number, EAVE_Z: number, OPEN_X: number } }} opts
 * @returns {{ group: THREE.Group, staticMeshes: THREE.Mesh[], update(dtMs: number, ctx: object): void }}
 */
export function createRoomFacade({ balcony }) {
	const { WALL_X, Z_FRONT, Z_BACK: zb, CEIL_Y, EAVE_Z, OPEN_X } = balcony;
	const group = new THREE.Group();
	group.name = 'room-facade';
	/** @type {THREE.Mesh[]} */
	const staticMeshes = [];

	const ZR = zb + REFLECT_DZ;
	const RZ0 = zb + ROOM_DZ;
	const RZ1 = RZ0 + ROOM_DEPTH;

	// ── 光（update で ctx から写す。色は線形、照らす強さには 1/π を掛けてある） ──
	const U = {
		sky: uniform(new THREE.Color()),
		ground: uniform(new THREE.Color()),
		sunDir: uniform(new THREE.Vector3(0, 1, 0)),
		sun: uniform(new THREE.Color()),
		fire: uniform(new THREE.Color()),
		roomWarm: uniform(new THREE.Color()),
		interior: uniform(1),
		reflect: uniform(0.25),
		spill: uniform(1),
		lamp: uniform(1),
		day: uniform(new THREE.Color()),
		refTop: uniform(new THREE.Color()),
		refHorizon: uniform(new THREE.Color()),
		refSea: uniform(new THREE.Color()),
		refCeil: uniform(new THREE.Color()),
		refFloor: uniform(new THREE.Color()),
		refWall: uniform(new THREE.Color()),
		fireRefl: uniform(new THREE.Color()),
		cityWarm: uniform(new THREE.Color()),
		time: uniform(0),
	};
	const FIRE_POS = vec3(FIRE_AT.x, FIRE_AT.y, FIRE_AT.z);
	const LAMP_COL = vec3(1.0, 0.62, 0.32);
	const COVE_COL = vec3(1.0, 0.7, 0.42);
	const LAMP_POS = vec3(-3.0, 1.55, RZ1 - 0.45);

	/** 軽いむら（sin を 2 つ重ねる。Perlin のノイズより安い）。a・b はそれぞれの向きの細かさ */
	const ripple = (u, w, a, b) => sin(u.mul(a).add(sin(w.mul(b)).mul(2.0))).mul(sin(u.mul(a * 0.43).add(w.mul(b * 1.7)).add(1.3)));

	// ── 外の光で照らす（外壁・軒・枠・カーテンの表） ──
	const openness = (d, H) => float(0.5).mul(float(1).sub(d.div(sqrt(d.mul(d).add(H * H)))));
	/** 空の光の届きやすさ：右の開いた口に近いほど明るい。床・天井・左の壁との隅は暗い */
	const facadeAO = p => {
		const vis = clamp(openness(max(float(WALL_X).sub(p.x), 0), CEIL_Y).mul(2.2).add(0.12), 0, 1);
		const crease = smoothstep(0.0, 0.45, p.y).mul(smoothstep(0.0, 0.4, float(CEIL_Y).sub(p.y))).mul(smoothstep(0.0, 0.6, p.x.add(WALL_X)));
		return mix(0.32, 1.0, vis).mul(mix(0.55, 1.0, crease));
	};
	/** 空・日・焚き火で照らした色。日は、前のひさしの下を抜けて届くときだけ
	 * （右の開いた口から差す日は、手すりぎわの植え込み・オリーブ・デイベッドでほとんどさえぎられるので数えない） */
	const outdoorLit = (albedo, n, p) => {
		const hemi = mix(U.ground, U.sky, n.y.mul(0.5).add(0.5)).mul(facadeAO(p));
		const L = U.sunDir;
		const tC = float(CEIL_Y).sub(p.y).div(max(L.y, 0.08));
		const hit = p.xz.add(L.xz.mul(tC));
		const lit = smoothstep(EAVE_Z + 0.35, EAVE_Z - 0.35, hit.y);
		const sun = U.sun.mul(max(dot(n, L), 0)).mul(lit);
		const toF = FIRE_POS.sub(p);
		const fire = U.fire.mul(max(dot(n, normalize(toF)), 0)).div(dot(toF, toF));
		return albedo.mul(hemi.add(sun).add(fire));
	};

	// ── ガラスの映り込み（ガラスの面の場所 p0 で、映る向き r に何が見えるか） ──
	/** p はこの画素の場所（ガラスより奥にあってよい）。rgb = 映り込みの色、R = 強さ */
	const glassOverlay = p => {
		const d = normalize(p.sub(cameraPosition));
		const p0 = cameraPosition.add(d.mul(float(ZR).sub(cameraPosition.z).div(d.z)));
		const r = vec3(d.x, d.y, d.z.negate());
		const big = float(1e4);
		const tFront = float(Z_FRONT).sub(p0.z).div(min(r.z, -1e-4));
		const rx = select(abs(r.x).lessThan(1e-4), float(1e-4), r.x);
		const tSide = select(r.x.greaterThan(0), float(WALL_X), float(-WALL_X)).sub(p0.x).div(rx);
		const tCeil = select(r.y.greaterThan(1e-4), float(CEIL_Y).sub(p0.y).div(r.y), big);
		const tFloor = select(r.y.lessThan(-1e-4), p0.y.negate().div(r.y), big);
		const tOut = min(tFront, tSide);
		const h = p0.add(r.mul(tOut));
		// 外：上は空、下は海。手すりの高さより下はガラスの手すり越し。手すりの笠木と柱は暗い縞になる
		const viaFront = step(tFront, tSide);
		// 海の向こうの街（前の口から見える向きだけ。地平の少し上までの、ぼんやりした建物の影。夜はかすかに灯る）
		const az = atan(r.x, r.z.negate());
		const lot = floor(az.mul(55.0));
		const bh = pow(hash(lot.add(31.0)), 2).mul(0.026).add(0.005).add(step(0.94, hash(lot.add(7.0))).mul(0.026)).mul(smoothstep(0.75, 0.45, abs(az)));
		const city = step(r.y, bh).mul(step(-0.003, r.y)).mul(viaFront);
		const cityCol = U.refHorizon.mul(0.76).add(U.cityWarm);
		const along = mix(h.z.sub(Z_FRONT).div(1.56), h.x.add(WALL_X).div(1.64), viaFront);
		const post = mix(0.35, 1.0, max(smoothstep(0.01, 0.03, abs(fract(along.add(0.5)).sub(0.5))), step(RAIL_H + 0.03, h.y)));
		const rail = mix(0.3, 1.0, smoothstep(0.02, 0.05, abs(h.y.sub(RAIL_H))));
		// 手すりぎわのプランター（低い箱）と植え込み（葉のむらのある影）
		const sideAlong = mix(h.z, h.x, viaFront);
		const leaves = sin(sideAlong.mul(3.1)).mul(sin(sideAlong.mul(7.3).add(1.0))).mul(0.35).add(sin(sideAlong.mul(13.0).add(2.0)).mul(0.15)).add(0.5);
		const plantTop = leaves.mul(0.4).add(0.55);
		const planter = smoothstep(0.5, 0.46, h.y);
		const foliage = smoothstep(plantTop, plantTop.sub(0.08), h.y).mul(0.75);
		const outside = mix(mix(mix(U.refHorizon, U.refSea, smoothstep(0.0, -0.018, r.y)), mix(U.refHorizon, U.refTop, smoothstep(0.0, 0.55, r.y)), smoothstep(-0.012, 0.012, r.y)), cityCol, city);
		const shade = post.mul(rail).mul(mix(1.0, 0.8, step(h.y, RAIL_H))).mul(float(1).sub(max(planter.mul(0.85), foliage)));
		const leftWall = step(tSide, tFront).mul(step(r.x, 0));
		const col = mix(outside.mul(shade), U.refWall, leftWall).toVar();
		col.assign(mix(col, U.refCeil, step(tCeil, tOut)));
		col.assign(mix(col, U.refFloor, step(tFloor, tOut)));
		// 焚き火（縦に長い、やわらかな明かり）
		const e = r.sub(normalize(FIRE_POS.sub(p0)));
		const glow = exp(e.x.mul(e.x).add(e.z.mul(e.z)).mul(-420).add(e.y.mul(e.y).mul(-150))).add(exp(dot(e, e).mul(-36)).mul(0.1));
		col.addAssign(U.fireRefl.mul(glow));
		// 正面ほど弱く、斜めほど強い。ガラスの面の、ごく薄いむら
		const fres = pow(float(1).sub(d.z), 3);
		const R = clamp(U.reflect.mul(fres.mul(1.3).add(0.32)), 0, 0.85);
		return { col, R };
	};

	// ── 素材 ──
	const plaster = new THREE.MeshBasicNodeMaterial();
	plaster.colorNode = Fn(() => {
		const p = positionWorld;
		const trowel = mx_noise_float(p.mul(vec3(1.6, 2.4, 1.6))).mul(0.5).add(0.5);
		const albedo = color('#d3ccbf').mul(trowel.mul(0.08).add(0.92)).mul(mix(0.86, 1.0, smoothstep(0.0, 0.6, p.y)));
		// 開口の脇（見込み）は、ガラスに近いほど部屋の灯りを受ける
		const reveal = U.roomWarm.mul(smoothstep(zb + 0.02, zb + WALL_D, p.z));
		return outdoorLit(albedo, normalWorld, p).add(albedo.mul(reveal));
	})();

	const wood = new THREE.MeshBasicNodeMaterial();
	wood.colorNode = Fn(() => {
		const p = positionWorld;
		const u = fract(p.x.div(0.11));
		const groove = smoothstep(0.0, 0.05, u).mul(smoothstep(1.0, 0.95, u));
		const tone = hash(floor(p.x.div(0.11)).add(17.0)).mul(0.18).add(0.91);
		const grain = ripple(p.x.add(p.z), p.y, 60, 3).mul(0.07).add(1);
		return outdoorLit(color('#7a5034').mul(tone).mul(grain).mul(mix(0.55, 1.0, groove)), normalWorld, p);
	})();

	const metal = new THREE.MeshBasicNodeMaterial();
	metal.colorNode = Fn(() => {
		const p = positionWorld;
		const n = normalWorld;
		const fres = pow(float(1).sub(abs(dot(n, normalize(cameraPosition.sub(p))))), 3);
		const env = mix(U.refFloor, U.refHorizon, n.y.mul(0.5).add(0.5));
		return outdoorLit(color('#2b2622'), n, p).add(env.mul(fres.mul(0.35).add(0.05)));
	})();

	// ── 静的な形（外壁・腰の板張り・軒・枠・ガラス戸の框と桟） ──
	const add = (w, h, d, mat, x, y, z) => {
		const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
		m.position.set(x, y, z);
		group.add(m);
		staticMeshes.push(m);
		return m;
	};
	const zc = zb + WALL_D / 2;
	// 外壁：開口の左右と上。右の端は建物の角（天井の端まで）
	add(WALL_X - OPEN_HALF, CEIL_Y, WALL_D, plaster, -(WALL_X + OPEN_HALF) / 2, CEIL_Y / 2, zc);
	add(OPEN_X - OPEN_HALF, CEIL_Y, WALL_D, plaster, (OPEN_X + OPEN_HALF) / 2, CEIL_Y / 2, zc);
	add(OPEN_HALF * 2, CEIL_Y - DOOR_H, WALL_D, plaster, 0, (CEIL_Y + DOOR_H) / 2, zc);
	// 腰の高さまでの板張りと、その上の見切り
	for (const [x0, x1] of [[-WALL_X, -OPEN_HALF], [OPEN_HALF, OPEN_X]]) {
		add(x1 - x0, 0.9, 0.018, wood, (x0 + x1) / 2, 0.45, zb - 0.009);
		add(x1 - x0, 0.03, 0.035, wood, (x0 + x1) / 2, 0.915, zb - 0.0175);
	}
	// 軒（ガラス戸の上の小さなひさし）と、その鼻先
	add(OPEN_HALF * 2 + 0.6, 0.05, 0.4, wood, 0, 2.43, zb - 0.2);
	add(OPEN_HALF * 2 + 0.6, 0.08, 0.035, wood, 0, 2.415, zb - 0.4);
	// 枠（両脇・上）と敷居
	add(FRAME, DOOR_H, 0.16, metal, -OPEN_HALF + FRAME / 2, DOOR_H / 2, zb + 0.09);
	add(FRAME, DOOR_H, 0.16, metal, OPEN_HALF - FRAME / 2, DOOR_H / 2, zb + 0.09);
	add(OPEN_HALF * 2, FRAME, 0.16, metal, 0, DOOR_H - FRAME / 2, zb + 0.09);
	add(OPEN_HALF * 2 + 0.04, 0.035, 0.2, metal, 0, 0.0175, zb + 0.08);
	// ガラス戸 4 枚（奥・手前・手前・奥のレール。両端の 2 組は 3cm 重なる）。框と、上の方の横の桟
	const SASH_T = 0.035;
	const STILE = 0.045;
	const sy0 = 0.035;
	const sy1 = DOOR_H - FRAME;
	const sh = sy1 - sy0;
	const inner = OPEN_HALF - FRAME;
	const sw = (inner * 2 + 0.06) / 4;
	const sashes = [[-inner, -inner + sw, 0.11], [-sw, 0, 0.06], [0, sw, 0.06], [inner - sw, inner, 0.11]];
	for (const [x0, x1, dz] of sashes) {
		const z = zb + dz;
		const w = x1 - x0;
		const cx = (x0 + x1) / 2;
		add(STILE, sh, SASH_T, metal, x0 + STILE / 2, sy0 + sh / 2, z);
		add(STILE, sh, SASH_T, metal, x1 - STILE / 2, sy0 + sh / 2, z);
		add(w - 2 * STILE, 0.05, SASH_T, metal, cx, sy1 - 0.025, z);
		add(w - 2 * STILE, 0.075, SASH_T, metal, cx, sy0 + 0.0375, z);
		add(w - 2 * STILE, 0.022, SASH_T * 0.8, metal, cx, 1.95, z);
	}
	// 引き手（真ん中の 2 枚の合わせ目の手前）
	for (const x of [-STILE - 0.012, STILE + 0.012]) add(0.016, 0.16, 0.02, metal, x, 1.0, zb + 0.06 - SASH_T / 2 - 0.01);

	// ── 部屋（ガラスの後ろの板に、箱を計算して描く） ──
	const v3 = (x, y, z) => vec3(x, y, z);
	const zs = RZ1 - 0.02; // ソファの背の後ろ
	const zf = RZ1 - 0.92; // ソファの前
	// 家具の箱（id は 1 から）。soft はふちの丸み（布張りは大きい）
	const BOXES = [
		{ min: [-2.37, 0.08, zf], max: [-0.53, 0.44, zs - 0.2], soft: 0.06 }, // 1 座面
		{ min: [-2.55, 0.08, zs - 0.22], max: [-0.35, 0.84, zs], soft: 0.07 }, // 2 背
		{ min: [-2.55, 0.08, zf], max: [-2.37, 0.62, zs], soft: 0.05 }, // 3 左の肘
		{ min: [-0.53, 0.08, zf], max: [-0.35, 0.62, zs], soft: 0.05 }, // 4 右の肘
		{ min: [-2.25, 0.44, zs - 0.36], max: [-1.8, 0.86, zs - 0.22], soft: 0.08 }, // 5 クッション
		{ min: [-1.05, 0.44, zs - 0.35], max: [-0.62, 0.82, zs - 0.22], soft: 0.08 }, // 6 クッション
		{ min: [-1.95, 0.34, RZ1 - 1.85], max: [-0.95, 0.38, RZ1 - 1.3], soft: 0.008 }, // 7 低い机の天板
		{ min: [-1.85, 0.0, RZ1 - 1.78], max: [-1.05, 0.34, RZ1 - 1.37], soft: 0.01 }, // 8 机の台
		{ min: [0.55, 0.0, RZ1 - 0.36], max: [2.55, 2.05, RZ1], soft: 0.006 }, // 9 本棚
		{ min: [-3.0125, 0.0, RZ1 - 0.4625], max: [-2.9875, 1.42, RZ1 - 0.4375], soft: 0.001 }, // 10 灯りの柱
	];
	const rectDist = (q, x0, x1, z0, z1) => length(max(abs(q.sub(vec2((x0 + x1) / 2, (z0 + z1) / 2))).sub(vec2((x1 - x0) / 2, (z1 - z0) / 2)), 0));
	// 本の背の色（落ち着いた 6 色から選ぶ）
	const bookColor = k => {
		const c = color('#c7b9a0').toVar();
		c.assign(mix(c, color('#8a4a33'), step(0.2, k)));
		c.assign(mix(c, color('#3f4b57'), step(0.38, k)));
		c.assign(mix(c, color('#6a6a46'), step(0.55, k)));
		c.assign(mix(c, color('#2c2928'), step(0.7, k)));
		c.assign(mix(c, color('#ad883d'), step(0.84, k)));
		return c;
	};

	const glassMat = new THREE.MeshBasicNodeMaterial();
	glassMat.colorNode = Fn(() => {
		const p = positionWorld;
		const d0 = normalize(p.sub(cameraPosition));
		const d = vec3(select(abs(d0.x).lessThan(1e-4), float(1e-4), d0.x), select(abs(d0.y).lessThan(1e-4), float(1e-4), d0.y), d0.z);
		const inv = vec3(1).div(d);
		// 部屋の箱から出る所（床・天井・壁）
		const tf = max(v3(-ROOM_X, 0, RZ0).sub(p).mul(inv), v3(ROOM_X, ROOM_H, RZ1).sub(p).mul(inv));
		const tExit = min(min(tf.x, tf.y), tf.z);
		const best = tExit.toVar();
		const id = float(0).toVar();
		const nrm = sign(d).negate().mul(step(tf, vec3(tExit.add(1e-4)))).toVar();
		const edge = float(1).toVar();
		const testBox = (b, k) => {
			const bmin = v3(...b.min);
			const bmax = v3(...b.max);
			const a1 = bmin.sub(p).mul(inv);
			const a2 = bmax.sub(p).mul(inv);
			const tn = min(a1, a2);
			const tfar = max(a1, a2);
			const tN = max(max(tn.x, tn.y), tn.z);
			const tF = min(min(tfar.x, tfar.y), tfar.z);
			If(tN.lessThan(tF).and(tN.greaterThan(0)).and(tN.lessThan(best)), () => {
				best.assign(tN);
				id.assign(k + 1);
				const face = step(vec3(tN.sub(1e-4)), tn);
				nrm.assign(sign(d).negate().mul(face));
				const qk = p.add(d.mul(tN));
				const dm = min(qk.sub(bmin), bmax.sub(qk)).add(face.mul(10));
				edge.assign(smoothstep(0.0, b.soft, min(min(dm.x, dm.y), dm.z)));
			});
		};
		/** 光線が箱 [lo, hi] を通るか（家具ひとまとまりの外箱で、中の箱を調べるかを決める） */
		const passes = (lo, hi) => {
			const a1 = v3(...lo).sub(p).mul(inv);
			const a2 = v3(...hi).sub(p).mul(inv);
			const tn = min(a1, a2);
			const tfar = max(a1, a2);
			const tN = max(max(tn.x, tn.y), tn.z);
			return tN.lessThan(min(min(tfar.x, tfar.y), tfar.z)).and(tN.lessThan(best));
		};
		// ソファ（1〜6）と机（7・8）は、外箱を通るときだけ中を調べる
		If(passes([-2.55, 0.08, zf], [-0.35, 0.86, zs]), () => { for (let k = 0; k < 6; k++) testBox(BOXES[k], k); });
		If(passes([-1.95, 0.0, RZ1 - 1.85], [-0.95, 0.38, RZ1 - 1.3]), () => { testBox(BOXES[6], 6); testBox(BOXES[7], 7); });
		for (let k = 8; k < BOXES.length; k++) testBox(BOXES[k], k);
		// 11 灯りの笠（縦の円筒の横の面。上と下は開いている）
		{
			const c = vec2(-3.0, RZ1 - 0.45);
			const o = p.xz.sub(c);
			const dxz = d.xz;
			const a = dot(dxz, dxz);
			const b = dot(o, dxz);
			const disc = b.mul(b).sub(a.mul(dot(o, o).sub(0.19 * 0.19)));
			const tc = b.negate().sub(sqrt(max(disc, 0))).div(a);
			const yc = p.y.add(d.y.mul(tc));
			If(disc.greaterThan(0).and(tc.greaterThan(0)).and(tc.lessThan(best)).and(yc.greaterThan(1.38)).and(yc.lessThan(1.72)), () => {
				best.assign(tc);
				id.assign(11);
				const hc = o.add(dxz.mul(tc)).div(0.19);
				nrm.assign(vec3(hc.x, 0, hc.y));
			});
		}
		const q = p.add(d.mul(best));
		const n = nrm;
		const alb = vec3(0.8).toVar();
		const glow = vec3(0).toVar();
		const ao = float(1).toVar();

		If(id.equal(0), () => {
			// 床・壁・天井。隅は暗い
			const own = step(0.5, abs(n));
			const ed = vec3(min(q.x.add(ROOM_X), float(ROOM_X).sub(q.x)), min(q.y, float(ROOM_H).sub(q.y)), float(RZ1).sub(q.z)).add(own.mul(10));
			ao.assign(mix(0.55, 1.0, smoothstep(0.0, 0.6, ed.x)).mul(mix(0.55, 1.0, smoothstep(0.0, 0.6, ed.y))).mul(mix(0.62, 1.0, smoothstep(0.0, 0.7, ed.z))));
			If(n.y.greaterThan(0.5), () => {
				// 床：オークの板（奥へ向かって張る）と、ラグ
				const bu = q.x.div(0.14);
				const board = floor(bu);
				const u = fract(bu);
				const run = q.z.div(1.1).add(hash(board.add(3.0)));
				const tone = hash(board.mul(7.1).add(floor(run).mul(3.3))).mul(0.2).add(0.9);
				const seams = smoothstep(0.0, 0.03, u).mul(smoothstep(1.0, 0.97, u)).mul(smoothstep(0.0, 0.012, fract(run)));
				const grain = ripple(q.x, q.z, 30, 2.5).mul(0.06).add(1);
				const floorCol = color('#9c7651').mul(tone).mul(grain).mul(mix(0.6, 1.0, seams));
				const rx0 = -2.3;
				const rx1 = 0.1;
				const rz0 = RZ1 - 2.3;
				const rz1 = RZ1 - 0.75;
				const inRug = step(rx0, q.x).mul(step(q.x, rx1)).mul(step(rz0, q.z)).mul(step(q.z, rz1));
				const border = step(min(min(q.x.sub(rx0), float(rx1).sub(q.x)), min(q.z.sub(rz0), float(rz1).sub(q.z))), 0.12);
				const hatch = sin(q.x.add(q.z).mul(70)).mul(0.03).add(1);
				const rugCol = mix(color('#8b8072'), color('#6c5c4b'), border).mul(hatch);
				alb.assign(mix(floorCol, rugCol, inRug));
				// 家具の足もとの影
				const xz = q.xz;
				ao.mulAssign(mix(0.45, 1.0, smoothstep(0.0, 0.32, rectDist(xz, -2.55, -0.35, zf, zs))));
				ao.mulAssign(mix(0.55, 1.0, smoothstep(0.0, 0.16, rectDist(xz, -1.95, -0.95, RZ1 - 1.85, RZ1 - 1.3))));
				ao.mulAssign(mix(0.5, 1.0, smoothstep(0.0, 0.25, rectDist(xz, 0.55, 2.55, RZ1 - 0.36, RZ1))));
			}).ElseIf(n.y.lessThan(-0.5), () => {
				alb.assign(color('#e9e4dc'));
			}).Else(() => {
				const wallCol = color('#e2d9cb').toVar();
				// 巾木
				wallCol.assign(mix(wallCol, color('#efe9df'), step(q.y, 0.07)));
				wallCol.mulAssign(mix(1.0, 0.82, step(0.07, q.y).mul(step(q.y, 0.08))));
				If(n.z.lessThan(-0.5), () => {
					// 奥の壁：ソファの上の額（暗い木の枠、白い余白、2 色の色面）
					const fx = q.x.sub(-1.45);
					const fy = q.y.sub(1.5);
					const inFrame = step(abs(fx), 0.5).mul(step(abs(fy), 0.35));
					const mat = step(abs(fx), 0.47).mul(step(abs(fy), 0.32));
					const art = step(abs(fx), 0.38).mul(step(abs(fy), 0.24));
					const field = mix(color('#56606a'), color('#bf8a42'), smoothstep(-0.03, 0.03, fy.add(0.02)));
					const artCol = field.mul(ripple(q.x, q.y, 40, 25).mul(0.04).add(1));
					wallCol.assign(mix(wallCol, color('#3a2c22'), inFrame));
					wallCol.assign(mix(wallCol, color('#efeae2'), mat));
					wallCol.assign(mix(wallCol, artCol, art));
					// ソファの背の上の、壁に落ちる影
					ao.mulAssign(mix(0.62, 1.0, smoothstep(0.0, 0.28, rectDist(q.xy, -2.55, -0.35, 0.0, 0.84))));
					ao.mulAssign(mix(0.6, 1.0, smoothstep(0.0, 0.2, rectDist(q.xy, 0.55, 2.55, 0.0, 2.05))));
				}).ElseIf(n.x.lessThan(-0.5), () => {
					// 右の壁：廊下への出入り口（奥は暗く、夜は奥からかすかに灯る）
					const door = step(RZ0 + 1.3, q.z).mul(step(q.z, RZ0 + 2.15)).mul(step(q.y, 2.05));
					const hall = color('#2a2520').add(LAMP_COL.mul(0.05).mul(U.lamp).mul(smoothstep(0.0, 2.0, q.y).oneMinus().add(0.3)));
					wallCol.assign(mix(wallCol, hall, door));
				});
				alb.assign(wallCol);
			});
		}).ElseIf(id.lessThan(4.5), () => {
			// ソファ（生成りのリネン）。座面の継ぎ目
			const weave = ripple(q.x.add(q.z), q.y, 90, 60).mul(0.03).add(0.98);
			const seam = mix(0.7, 1.0, smoothstep(0.004, 0.012, abs(q.x.add(1.45))));
			alb.assign(color('#b4a690').mul(weave).mul(seam).mul(mix(0.68, 1.0, edge)));
			ao.assign(mix(0.62, 1.0, smoothstep(0.08, 0.4, q.y)));
		}).ElseIf(id.lessThan(6.5), () => {
			const c = mix(color('#985b3e'), color('#7a836c'), step(5.5, id));
			alb.assign(c.mul(mix(0.6, 1.0, edge)));
		}).ElseIf(id.lessThan(8.5), () => {
			const grain = ripple(q.z.add(q.y), q.x, 40, 4).mul(0.08).add(1);
			alb.assign(mix(color('#5b3e2c'), color('#3d2a1f'), step(7.5, id)).mul(grain).mul(mix(0.7, 1.0, edge)));
			ao.assign(mix(0.7, 1.0, smoothstep(0.0, 0.25, q.y)));
		}).ElseIf(id.lessThan(9.5), () => {
			// 本棚：前の面は棚板と本、横と上は木
			const woodCol = color('#6e4f37').mul(ripple(q.x.add(q.z), q.y, 40, 3).mul(0.07).add(1));
			alb.assign(woodCol.mul(mix(0.75, 1.0, edge)));
			If(n.z.lessThan(-0.5), () => {
				const u = q.x.sub(0.55);
				const frame = step(u, 0.03).add(step(1.97, u)).add(step(2.02, q.y)).add(step(abs(u.sub(1.0)), 0.015));
				const rowH = 0.41;
				const row = floor(q.y.div(rowH));
				const fv = fract(q.y.div(rowH)).mul(rowH);
				const shelf = step(fv, 0.022);
				const bk = floor(q.x.div(0.032).add(row.mul(0.37)).add(100.0));
				const bh = hash(bk.mul(1.7)).mul(0.15).add(0.22);
				const gaps = hash(row.mul(2.3).add(step(1.0, u).mul(5.0)));
				const present = step(gaps.mul(0.55).add(0.08), hash(bk.mul(3.1).add(row)));
				const isBook = present.mul(step(fv, bh.add(0.022)));
				const spine = bookColor(hash(bk.mul(5.3))).mul(hash(bk.mul(9.7)).mul(0.25).add(0.8));
				const split = smoothstep(0.0, 0.12, fract(q.x.div(0.032).add(row.mul(0.37))));
				const band = mix(1.0, 1.25, step(abs(fv.sub(bh.sub(0.02))), 0.008));
				const back = color('#4f3a2a').mul(mix(0.45, 0.85, smoothstep(rowH, rowH * 0.45, fv)));
				const cell = mix(back, spine.mul(split.mul(0.35).add(0.65)).mul(band), isBook);
				alb.assign(mix(cell, woodCol, clamp(frame.add(shelf), 0, 1)));
			});
		}).ElseIf(id.lessThan(10.5), () => {
			alb.assign(color('#2a2724'));
		}).Else(() => {
			// 灯りの笠（生成りの布の筒）。夜は中から灯る。正面ほど明るく、上下の縁は少し暗い
			const drum = abs(dot(n, d)).mul(0.3).add(0.7);
			const rim = smoothstep(1.38, 1.41, q.y).mul(smoothstep(1.72, 1.69, q.y)).mul(0.25).add(0.75);
			alb.assign(color('#ede2cf'));
			glow.assign(color('#ffcf98').mul(1.25).mul(U.lamp).mul(drum).mul(rim).mul(smoothstep(1.72, 1.38, q.y).mul(0.25).add(0.75)));
		});

		// 夜：床置きの灯り（笠は上下へ多く漏らす）と、奥の壁の上の間接照明と、部屋じゅうの照り返し
		const toL = LAMP_POS.sub(q);
		const dl = length(toL);
		const Ld = toL.div(dl);
		const shadeDir = mix(0.45, 1.0, smoothstep(0.2, 0.75, abs(Ld.y)));
		const lampE = LAMP_COL.mul(1.3).mul(shadeDir).mul(max(dot(n, Ld), 0).mul(0.8).add(0.2)).div(dl.mul(dl).mul(1.3).add(0.45));
		const dc = length(vec2(float(ROOM_H - 0.04).sub(q.y), float(RZ1 - 0.06).sub(q.z)));
		const coveE = COVE_COL.mul(0.26).div(dc.mul(dc).mul(2.2).add(0.16));
		const night = lampE.add(coveE).add(LAMP_COL.mul(0.045)).mul(U.lamp);
		// 昼：ガラス戸からの光（窓ぎわの床ほど明るい）
		const nearWin = smoothstep(2.8, 0.0, q.z.sub(RZ0));
		const inBeam = smoothstep(OPEN_HALF + 1.0, OPEN_HALF - 0.4, abs(q.x));
		const wf = select(n.y.greaterThan(0.5), nearWin.mul(inBeam).mul(0.7).add(0.3), select(n.z.lessThan(-0.5), float(0.55), select(n.y.lessThan(-0.5), nearWin.mul(0.25).add(0.25), nearWin.mul(0.35).add(0.25))));
		const lightE = night.add(U.day.mul(wf)).mul(U.interior);
		const room = alb.mul(lightE).mul(ao).add(glow.mul(U.interior)).mul(vec3(0.93, 0.97, 0.96));
		const { col, R } = glassOverlay(p);
		return mix(room, col, R);
	})();
	const glass = new THREE.Mesh(new THREE.PlaneGeometry(OPEN_HALF * 2, DOOR_H), glassMat);
	glass.rotation.y = Math.PI;
	glass.position.set(0, DOOR_H / 2, zb + GLASS_DZ);
	group.add(glass);

	// ── カーテン（厚手は両脇に寄せ、レースは半分引いてある）。1 つの形にまとめて 1 回で描く ──
	const panels = [];
	for (const [x0, x1] of LACE) panels.push({ x0, x1, kind: 0, k: 2 * Math.PI / 0.09, amp: 0.018, y0: 0.03 });
	for (const [x0, x1] of HEAVY) panels.push({ x0, x1, kind: 1, k: 2 * Math.PI / 0.14, amp: 0.042, y0: 0.012 });
	const top = DOOR_H - 0.02;
	const curtainGeos = panels.map((c, i) => {
		const w = c.x1 - c.x0;
		const h = top - c.y0;
		const g = new THREE.PlaneGeometry(w, h, Math.ceil(w / 0.012), 8);
		g.rotateY(Math.PI);
		g.translate((c.x0 + c.x1) / 2, c.y0 + h / 2, zb + CURTAIN_DZ);
		const n = g.attributes.position.count;
		const a = new Float32Array(n * 4);
		for (let j = 0; j < n; j++) a.set([c.kind, c.k, c.amp, i * 1.7 + 0.4], j * 4);
		g.setAttribute('aCurtain', new THREE.BufferAttribute(a, 4));
		return g;
	});
	const curtainMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	const aC = attribute('aCurtain', 'vec4');
	const fold = x => {
		const ph = x.mul(aC.y).add(aC.w);
		const theta = ph.add(sin(ph.mul(0.37).add(aC.w.mul(1.7))).mul(0.6)).add(sin(ph.mul(0.13).add(aC.w.mul(2.9))).mul(1.1));
		const dTheta = aC.y.mul(cos(ph.mul(0.37).add(aC.w.mul(1.7))).mul(0.6 * 0.37).add(cos(ph.mul(0.13).add(aC.w.mul(2.9))).mul(1.1 * 0.13)).add(1));
		return { theta, dTheta, amp: aC.z.mul(mix(1.0, 0.72, uv().y)) };
	};
	curtainMat.positionNode = Fn(() => {
		const p = positionLocal;
		const f = fold(p.x);
		const below = float(1).sub(uv().y);
		const sway = sin(U.time.mul(0.55).add(p.x.mul(1.3)).add(aC.w)).mul(0.006).mul(below.mul(below)).mul(mix(1.0, 0.35, aC.x));
		return vec3(p.x, p.y, p.z.add(sin(f.theta).mul(f.amp)).add(sway));
	})();
	curtainMat.colorNode = Fn(() => {
		const pw = positionWorld;
		const x = positionGeometry.x;
		const f = fold(x);
		const n = normalize(vec3(f.amp.mul(cos(f.theta)).mul(f.dTheta), 0, -1));
		const ndv = abs(dot(n, normalize(cameraPosition.sub(pw))));
		const heavy = aC.x;
		const v = uv().y;
		// 布：レースは白っぽく、厚手は落ち着いたオリーブのリネン（織りのむら）
		const weave = ripple(x, pw.y, 70, 9).mul(0.06).add(1);
		const albedo = mix(color('#ece6da'), color('#5c5843').mul(weave), heavy);
		// ひだの奥は暗い
		const valley = mix(1.0, 0.72, sin(f.theta).mul(0.5).add(0.5).mul(mix(0.4, 1.0, heavy)));
		const front = outdoorLit(albedo, n, pw).mul(valley);
		// 部屋の側の光が透ける（レースはよく透け、厚手はふちだけ少し）
		const backE = LAMP_COL.mul(0.5).mul(U.lamp).add(U.day.mul(0.6)).mul(U.interior).mul(mix(0.8, 0.1, heavy)).mul(ndv.mul(0.45).add(0.55));
		const cloth = front.add(mix(albedo, vec3(1), 0.5).mul(backE));
		// レースの網目と、裾の波の縁取り
		const mesh = smoothstep(0.35, 0.5, abs(fract(x.mul(85)).sub(0.5))).mul(smoothstep(0.35, 0.5, abs(fract(pw.y.mul(85)).sub(0.5))));
		const scallop = step(abs(fract(x.mul(6.0)).sub(0.5)).mul(0.17).add(v.mul(2.4)), 0.12);
		const laceA = clamp(float(0.36).add(float(1).sub(ndv).mul(0.32)).add(mesh.mul(0.1)).add(scallop.mul(0.25)), 0, 0.9);
		const alpha = mix(laceA, float(1), heavy);
		const { col, R } = glassOverlay(pw);
		return vec4(mix(cloth, col, R), alpha);
	})();
	const curtains = new THREE.Mesh(mergeGeometries(curtainGeos), curtainMat);
	curtains.frustumCulled = false; // 頂点を動かすので、箱で外さない
	group.add(curtains);

	// ── 床にこぼれる光（ガラス戸の前の床に、加算で重ねる板） ──
	const spillMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	spillMat.colorNode = Fn(() => {
		const f = positionWorld;
		/** 光源 s から床の f へ、ガラス戸を抜けて届く割合（枠・框・桟・カーテンでさえぎる） */
		const through = (s, size) => {
			const w = f.add(s.sub(f).mul(float(ZR).sub(f.z).div(s.z.sub(f.z))));
			const soft = float(0.015).add(float(zb).sub(f.z).mul(size));
			// a から b へ（a < b）なめらかに 0→1
			const edge = (a, x) => smoothstep(soft.negate().add(a), soft.add(a), x);
			const inX = float(1).sub(edge(OPEN_HALF - FRAME, abs(w.x)));
			const inY = float(1).sub(edge(sy1 - 0.05, w.y)).mul(edge(sy0 + 0.075, w.y));
			const bar = smoothstep(0.011, 0.021, abs(w.y.sub(1.95)).add(soft.mul(0.3)));
			const st = min(min(abs(w.x.add(sw - 0.015)), abs(w.x.sub(sw - 0.015))), abs(w.x));
			const stile = edge(0.06, st);
			const heavy = edge(2.08, abs(w.x));
			const lace = edge(LACE[0][0], w.x).mul(float(1).sub(edge(LACE[0][1], w.x))).add(edge(LACE[1][0], w.x).mul(float(1).sub(edge(LACE[1][1], w.x))));
			return inX.mul(inY).mul(bar).mul(stile).mul(float(1).sub(heavy)).mul(float(1).sub(lace.mul(0.5)));
		};
		const cove = v3(0, ROOM_H - 0.1, RZ1 - 0.3);
		const e1 = LAMP_POS.sub(f);
		const d1 = length(e1);
		const e2 = cove.sub(f);
		const d2 = length(e2);
		const lamp = LAMP_COL.mul(4.0).mul(e1.y.div(d1)).div(d1.mul(d1).add(0.3)).mul(through(LAMP_POS, 0.02));
		const coveL = COVE_COL.mul(2.4).mul(e2.y.div(d2)).div(d2.mul(d2).add(0.3)).mul(through(cove, 0.06));
		// 灯った部屋そのもの（ガラス戸の面ぜんたい）が、広い明かりとして前の床を照らす。離れるほど弱く、横へ少し広がる
		const dz = float(ZR).sub(f.z);
		const wide = smoothstep(dz.mul(0.9).add(OPEN_HALF + 0.3), float(OPEN_HALF - 0.2), abs(f.x));
		const wash = COVE_COL.mul(0.24).mul(wide).div(dz.mul(dz).mul(1.6).add(1));
		return lamp.add(coveL).add(wash).mul(vec3(0.34, 0.22, 0.15)).mul(U.spill).mul(U.interior);
	})();
	const spill = new THREE.Mesh(new THREE.PlaneGeometry(OPEN_HALF * 2 + 1.6, 2.6), spillMat);
	spill.rotation.x = -Math.PI / 2;
	spill.position.set(0, 0.004, zb - 1.3);
	group.add(spill);

	// ── 毎コマ ──
	const tmp = new THREE.Color();
	const warmBounce = new THREE.Color('#6a5444');
	const fireCol = new THREE.Color('#ff9a4a');
	const warm = new THREE.Color(1.0, 0.62, 0.32);
	const concrete = new THREE.Color('#a29e97');
	const deck = new THREE.Color('#5a3d28');
	const leftConcrete = new THREE.Color('#7d7a74');
	const nightWarm = new THREE.Color(1.0, 0.6, 0.3);
	let t = 0;
	return {
		group,
		staticMeshes,
		update(dtMs, ctx) {
			const s = ctx.sky;
			const day = s.capsuleDay ?? 0;
			const lv = roomLight({ day, overcast: s.overcast ?? 0 });
			U.interior.value = lv.interior;
			U.reflect.value = lv.reflect;
			U.spill.value = lv.spill;
			U.lamp.value = 1 - smooth(0.35, 0.75, day);
			t += dtMs / 1000;
			U.time.value = t;
			// 半球光（sky.js と同じ式）と、日・月の光
			tmp.setRGB(s.ambient[0], s.ambient[1], s.ambient[2], THREE.SRGBColorSpace);
			const hi = (0.25 + s.ambientIntensity * 1.1) / Math.PI;
			U.sky.value.copy(tmp).multiplyScalar(hi);
			U.ground.value.copy(tmp).multiplyScalar(0.55).lerp(warmBounce, 0.35).multiplyScalar(hi);
			const light = ctx.celestial?.light;
			if (light) {
				U.sunDir.value.copy(light.dir);
				U.sun.value.copy(light.color).multiplyScalar(light.intensity / Math.PI);
			}
			// 焚き火（fire.js の明かりと同じ強さの式。ゆらぎは控えめに）
			const flick = 0.93 + 0.07 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1.1);
			const glowF = s.fireGlow ?? 0;
			U.fire.value.copy(fireCol).multiplyScalar(((1 + 3.2 * glowF) * (1 + 0.35 * (ctx.stoke ?? 0)) * flick) / Math.PI);
			U.fireRefl.value.copy(fireCol).multiplyScalar(1.4 * glowF * flick);
			// 部屋の灯りが開口の脇を照らす
			U.roomWarm.value.copy(warm).multiplyScalar(0.18 * lv.spill * lv.interior);
			// 昼に部屋へ入る光（地平の空の色。曇りは弱い）
			setColor(U.day, s.skyHorizon);
			U.day.value.multiplyScalar(0.55 * day * (1 - 0.4 * (s.overcast ?? 0)));
			// 映り込みの色
			setColor(U.refTop, s.skyTop);
			setColor(U.refHorizon, s.skyHorizon);
			setColor(U.refSea, s.sea);
			const night = 1 - day;
			U.refCeil.value.copy(concrete).multiply(tmp.copy(U.ground.value).multiplyScalar(Math.PI * 0.8)).add(tmp.copy(nightWarm).multiplyScalar(0.12 * night));
			U.refFloor.value.copy(deck).multiply(tmp.copy(U.sky.value).multiplyScalar(Math.PI * 0.5)).add(tmp.copy(fireCol).multiplyScalar(0.03 * glowF));
			U.cityWarm.value.copy(nightWarm).multiplyScalar(0.05 * (s.cityLights ?? 0));
			U.refWall.value.copy(leftConcrete).multiply(tmp.copy(U.sky.value).multiplyScalar(Math.PI * 0.35)).add(tmp.copy(nightWarm).multiplyScalar(0.04 * night));
		},
	};
}
