/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// バルコニー（床・ガラスの手すり・天井・壁・家具・オリーブの木）。
// 木やコンクリートの模様はコードで作る。右側は角部屋として開け、右を向いたときに海が見えるようにする。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec3, float, mix, smoothstep, floor, fract, hash, sin, positionWorld, color, mx_noise_float, length, vec2, max, step, uv, sqrt, clamp, pow, normalize, cameraPosition } from 'three/tsl';
import { setColor } from './sky.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeChair, makeCushion, teakMaterial } from './chair.js';
import { SEATS, seatYaw } from '../logic/seats.js';
import { createOlive } from './olive.js';
import { mergeStatic } from './merge-static.js';
import { createRoomFacade } from './room-facade.js';

const X0 = -4;
const X1 = 4;
const Z_FRONT = -2.2;
const Z_BACK = 5.6; // 部屋のガラス戸。設計の 1.8 より奥まで床を伸ばす（右を向いたときに床が切れないように）
const CEIL_Y = 2.8;
const WALL_X = 4.1;
/** 形の寸法（日の差し込み・光の回り込みの計算に使う）。EAVE_Z は天井のひさしの先、OPEN_X は右の開いた側の天井の端 */
export const BALCONY = { WALL_X, Z_FRONT, Z_BACK, CEIL_Y, EAVE_Z: Z_FRONT - 0.4, OPEN_X: WALL_X + 0.2 };

// ── 光の回り込み ──
// 空の明るさ（半球光）は、ひさしの下では開いた口からしか届かない。口から離れるほど・隅ほど暗くする。
// d は開いた口までの距離、H は口の高さ。縦の口から見える空の割合の近似
const openness = (d, H) => float(0.5).mul(float(1).sub(d.div(sqrt(d.mul(d).add(H * H)))));
const frontD = p => max(p.z.sub(Z_FRONT), 0);
const sideD = p => max(float(WALL_X).sub(p.x), 0);
/** 床：前と右が開いている。左の壁ぎわは隅で暗い */
const floorAO = Fn(() => {
	const p = positionWorld;
	const vis = clamp(openness(frontD(p), CEIL_Y).add(openness(sideD(p), CEIL_Y)).mul(2), 0, 1);
	const crease = smoothstep(0.0, 0.7, p.x.add(WALL_X));
	return mix(0.26, 1.0, vis).mul(mix(0.5, 1.0, crease));
});
/** 左の壁：前の口が見えるほど明るい。床と天井との隅は暗い */
const wallAO = Fn(() => {
	const p = positionWorld;
	const vis = clamp(openness(frontD(p), CEIL_Y).mul(2.2).add(0.1), 0, 1);
	const crease = smoothstep(0.0, 0.55, p.y).mul(smoothstep(0.0, 0.45, float(CEIL_Y).sub(p.y)));
	return mix(0.3, 1.0, vis).mul(mix(0.5, 1.0, crease));
});
/** 天井：床からの照り返しが主。奥と壁ぎわは暗い */
const ceilAO = Fn(() => {
	const p = positionWorld;
	const vis = clamp(openness(frontD(p), CEIL_Y).add(openness(sideD(p), CEIL_Y)).mul(2), 0, 1);
	const crease = smoothstep(0.0, 0.6, p.x.add(WALL_X));
	return mix(0.34, 1.0, vis).mul(mix(0.55, 1.0, crease));
});

/** 床のその場所に日が差しているか（天井のひさしを越えて届くか）。照り返しの見積もりに使う。L は光の向き、soft はぼかしの幅（m、数） */
function sunlitFloor(q, L, soft) {
	const t = float(CEIL_Y).div(max(L.y, 0.08));
	const hit = q.add(vec2(L.x, L.z).mul(t));
	const front = smoothstep(Z_FRONT - 0.4 + soft, Z_FRONT - 0.4 - soft, hit.y);
	const side = smoothstep(WALL_X + 0.2 - soft, WALL_X + 0.2 + soft, hit.x);
	return max(front, side).mul(step(-WALL_X, q.x));
}

function box(w, h, d, mat, x, y, z, parent) {
	const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
	m.position.set(x, y, z);
	parent.add(m);
	return m;
}

function rbox(w, h, d, r, mat, x, y, z, parent) {
	const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
	m.position.set(x, y, z);
	parent.add(m);
	return m;
}

function makeWood(uWet, L) {
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 });
	// オイル仕上げのデッキ。板ごとに艶が少し違う。雨の間は、手すりに近い床ほど濡れて艶が出る
	const plankR = hash(floor(positionWorld.x.div(0.18)).add(1017));
	const wetHere = uWet.mul(smoothstep(-0.4, -2.2, positionWorld.z));
	m.roughnessNode = mix(mix(float(0.48), float(0.7), plankR), float(0.16), wetHere);
	m.aoNode = floorAO();
	// 開いた口の明るさが、床に柔らかく映り込む（ひさしの下の奥には映らない）
	m.emissiveNode = Fn(() => {
		const p = positionWorld;
		const V = normalize(cameraPosition.sub(p));
		const R = vec3(V.x.negate(), V.y, V.z.negate());
		const rough = mix(mix(float(0.48), float(0.7), plankR), float(0.16), wetHere);
		const tF = float(Z_FRONT - 0.4).sub(p.z).div(R.z.min(-0.001));
		const yF = R.y.mul(tF);
		const xF = p.x.add(R.x.mul(tF));
		const b = rough.mul(tF).mul(0.35).add(0.2);
		const front = step(R.z, 0).mul(smoothstep(float(CEIL_Y), float(CEIL_Y).sub(b.mul(2)), yF)).mul(smoothstep(float(-WALL_X).sub(b), float(-WALL_X).add(b), xF));
		const tS = float(WALL_X + 0.2).sub(p.x).div(R.x.max(0.001));
		const side = step(0, R.x).mul(smoothstep(float(CEIL_Y), float(CEIL_Y).sub(b.mul(2)), R.y.mul(tS)));
		const escape = max(front, side);
		const sky = mix(L.horizon, L.top, smoothstep(0.05, 0.7, R.y)).mul(mix(0.8, 1.0, step(1.1, yF)));
		const F = float(0.04).add(pow(float(1).sub(clamp(V.y, 0, 1)), 5).mul(0.96));
		const gloss = mix(float(0.22), float(1.0), wetHere).mul(mix(1.0, 0.7, plankR));
		return sky.mul(escape).mul(F).mul(gloss);
	})();
	m.colorNode = Fn(() => {
		const p = positionWorld;
		const W = 0.18;
		const idx = floor(p.x.div(W));
		const r = hash(idx.add(1017));
		const across = fract(p.x.div(W));
		const seam = smoothstep(0.0, 0.035, across).mul(smoothstep(1.0, 0.965, across));
		const runLen = 2.4;
		const along = fract(p.z.add(r.mul(runLen)).div(runLen));
		const butt = smoothstep(0.0, 0.006, along).mul(smoothstep(1.0, 0.994, along));
		const grain = sin(p.z.mul(9).add(sin(p.z.mul(2.3).add(r.mul(30))).mul(2)).add(across.mul(4))).mul(0.5).add(0.5);
		const n = mx_noise_float(vec3(p.x.mul(30), p.z.mul(3), 0)).mul(0.5).add(0.5);
		const base = mix(color('#5a3a26'), color('#9b6b45'), r.mul(0.55).add(grain.mul(0.25)).add(n.mul(0.2)));
		return base.mul(mix(0.3, 1.0, seam.mul(butt)));
	})();
	return m;
}

function makeConcrete(tint = '#8d8a84', formwork = false, ao = null) {
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
	if (ao) m.aoNode = ao();
	m.colorNode = Fn(() => {
		const p = positionWorld;
		const n1 = mx_noise_float(p.mul(1.7)).mul(0.5).add(0.5);
		const n2 = mx_noise_float(p.mul(9.0)).mul(0.5).add(0.5);
		const pores = step(0.82, hash(floor(p.mul(140)).dot(vec3(1, 57, 113)).add(200000)));
		const base = color(tint).mul(n1.mul(0.18).add(0.86)).mul(n2.mul(0.1).add(0.95)).mul(float(1).sub(pores.mul(0.15))).toVar();
		if (formwork) {
			// 打ちっぱなしの型枠の目地（1.8m×0.9m）と、セパ穴
			const fx = fract(p.x.div(1.8));
			const fz = fract(p.z.div(0.9));
			const joint = float(1).sub(smoothstep(0.0, 0.006, fx).mul(smoothstep(1.0, 0.994, fx)).mul(smoothstep(0.0, 0.012, fz)).mul(smoothstep(1.0, 0.988, fz)));
			const hx = fract(p.x.div(0.6)).sub(0.5);
			const hz = fz.sub(0.5);
			const hole = smoothstep(0.03, 0.015, length(vec2(hx.mul(0.6), hz.mul(0.9))));
			const panel = hash(floor(p.x.div(1.8)).add(floor(p.z.div(0.9)).mul(13)).add(1000));
			base.mulAssign(panel.mul(0.08).add(0.96));
			base.mulAssign(float(1).sub(joint.mul(0.25)).sub(hole.mul(0.35)));
		}
		return base;
	})();
	return m;
}

export function createBalcony(scene, quality, opts = {}) {
	const root = new THREE.Group();
	root.name = 'balcony';
	scene.add(root);

	const uWet = uniform(0);
	// 光の情報（毎フレーム sky から写す）
	const L = {
		horizon: uniform(new THREE.Color()),
		top: uniform(new THREE.Color()),
		dir: uniform(new THREE.Vector3(0, 1, 0)),
		color: uniform(new THREE.Color()),
		intensity: uniform(0),
	};
	// 日なたの床からの照り返し：真下（壁なら壁ぎわ）の床に日が差していれば、温かい光がぼんやり返る
	const bounceAt = q => sunlitFloor(q, L.dir, 0.9).mul(L.intensity).mul(L.color).mul(vec3(0.62, 0.42, 0.28)).mul(0.065);
	const wood = makeWood(uWet, L);
	const concrete = makeConcrete('#a29e97', true, ceilAO);
	concrete.emissiveNode = Fn(() => bounceAt(positionWorld.xz))();
	const darkConcrete = makeConcrete('#5f5d5a');
	const metal = new THREE.MeshStandardNodeMaterial({ color: '#1d1f22', roughness: 0.4, metalness: 0.8 });
	metal.roughnessNode = mix(float(0.4), float(0.15), uWet);
	const glass = new THREE.MeshStandardNodeMaterial({ color: '#bfe8ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
	const terracotta = new THREE.MeshStandardNodeMaterial({ color: '#b2603e', roughness: 0.9 });
	const teak = teakMaterial();

	// 床（ウッドデッキ）
	const deckW = WALL_X * 2 + 0.2;
	const deckD = Z_BACK - Z_FRONT;
	const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.1, deckD), wood);
	floorMesh.position.set(0, -0.05, (Z_FRONT + Z_BACK) / 2);
	root.add(floorMesh);
	// 床の下の建物の縁（海側から見える厚み）
	box(deckW + 0.2, 0.35, 0.25, darkConcrete, 0, -0.27, Z_FRONT - 0.05, root);

	// 焚き火台の下の石の円
	const stoneMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
	stoneMat.colorNode = Fn(() => {
		const p = positionWorld;
		const n = mx_noise_float(p.mul(6)).mul(0.5).add(0.5);
		return mix(color('#4a4744'), color('#6d6863'), n);
	})();
	const stone = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.02, 48), stoneMat);
	stone.position.set(0, 0.01, -0.6);
	root.add(stone);

	// ガラスの手すり（海側と右側）
	const RAIL_H = 1.1;
	function railing(len, axis, fixed) {
		const g = new THREE.Group();
		const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, RAIL_H - 0.08), glass);
		pane.position.y = (RAIL_H - 0.08) / 2 + 0.02;
		pane.renderOrder = 5;
		g.add(pane);
		box(len + 0.04, 0.05, 0.07, metal, 0, RAIL_H, 0, g);
		box(len, 0.03, 0.04, metal, 0, 0.03, 0, g);
		const posts = Math.round(len / 1.6);
		for (let i = 0; i <= posts; i++) box(0.04, RAIL_H, 0.05, metal, -len / 2 + (len * i) / posts, RAIL_H / 2, 0, g);
		if (axis === 'x') g.position.set(0, 0, fixed);
		else {
			g.rotation.y = -Math.PI / 2;
			g.position.set(fixed, 0, 0);
		}
		root.add(g);
		return g;
	}
	railing(WALL_X * 2, 'x', Z_FRONT);
	const side = railing(deckD, 'z', WALL_X);
	side.position.z = (Z_FRONT + Z_BACK) / 2;

	// 天井（上の階の床の裏）
	const ceil = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.4, 0.32, Z_BACK - Z_FRONT + 0.4), concrete);
	ceil.position.set(0, CEIL_Y + 0.16, (Z_FRONT + Z_BACK) / 2 - 0.2);
	root.add(ceil);
	// 天井の縁（海側に見える上の階の床の厚み）
	box(deckW + 0.4, 0.42, 0.12, darkConcrete, 0, CEIL_Y + 0.12, Z_FRONT - 0.4, root);

	// 左の壁（コンクリート）と、壁の灯り（明かりのにじみは壁の模様で作る）
	const wallMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
	const uSconce = uniform(1);
	wallMat.colorNode = makeConcrete('#7d7a74').colorNode;
	wallMat.aoNode = wallAO();
	// 打ちっぱなしの壁の、ゆるい艶むら（光の当たり方に表情が出る）
	wallMat.roughnessNode = mx_noise_float(positionWorld.mul(0.9)).mul(0.08).add(0.86);
	wallMat.emissiveNode = Fn(() => {
		const p = positionWorld;
		// 壁ぎわの床が日なたなら、下ほど強く照り返す
		const bounce = bounceAt(vec2(p.x.add(0.5), p.z)).mul(smoothstep(2.4, 0.0, p.y).mul(0.8).add(0.2));
		const d1 = length(vec2(p.z.sub(-0.9), p.y.sub(1.9)).mul(vec2(1, 0.7)));
		const d2 = length(vec2(p.z.sub(2.6), p.y.sub(1.9)).mul(vec2(1, 0.7)));
		const glow = max(smoothstep(1.3, 0.0, d1), smoothstep(1.3, 0.0, d2));
		return vec3(1.0, 0.62, 0.32).mul(glow.mul(glow)).mul(0.35).mul(uSconce).add(bounce);
	})();
	const wall = new THREE.Mesh(new THREE.BoxGeometry(0.2, CEIL_Y, deckD), wallMat);
	wall.position.set(-WALL_X - 0.1, CEIL_Y / 2, (Z_FRONT + Z_BACK) / 2);
	root.add(wall);
	const lampMat = new THREE.MeshBasicNodeMaterial({ color: '#ffd9a0' });
	for (const z of [-0.9, 2.6]) {
		box(0.06, 0.28, 0.12, metal, -WALL_X + 0.03, 1.9, z, root);
		box(0.03, 0.22, 0.08, lampMat, -WALL_X + 0.07, 1.9, z, root);
	}

	// ラウンジチェア 2 脚（火の右手前・左手前。一緒に火を囲む人が来ると、ここから座る）
	const fixedChairs = SEATS.filter(seat => seat.fixed).map((seat, i) => {
		const c = makeChair({ pillow: i, blanket: seat.x < 0 });
		c.group.position.set(seat.x, 0, seat.z);
		c.group.rotation.y = seatYaw(seat);
		c.setGrow(1);
		root.add(c.group);
		return { seat, chair: c };
	});

	// サイドテーブルと小さなランタン
	const sideTable = new THREE.Group();
	const top = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 32), teak);
	top.position.y = 0.48;
	sideTable.add(top);
	const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.47, 12), metal);
	stem.position.y = 0.235;
	sideTable.add(stem);
	const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 16), new THREE.MeshBasicNodeMaterial({ color: '#ffc477' }));
	lantern.position.y = 0.57;
	sideTable.add(lantern);
	sideTable.position.set(-2.05, 0, 0.35);
	root.add(sideTable);

	// デイベッド（右側）
	const daybed = new THREE.Group();
	const teakP = teakMaterial();
	rbox(1.2, 0.08, 2.0, 0.03, teakP, 0, 0.26, 0, daybed);
	for (const [lx, lz] of [[-0.54, -0.92], [0.54, -0.92], [-0.54, 0.92], [0.54, 0.92]]) rbox(0.07, 0.24, 0.07, 0.015, teakP, lx, 0.12, lz, daybed);
	const mattress = makeCushion(1.12, 0.16, 1.92, 0.025);
	mattress.position.set(0, 0.38, 0);
	daybed.add(mattress);
	const backrest = makeCushion(0.18, 0.5, 1.8, 0.02);
	backrest.position.set(0.5, 0.66, 0);
	// 背は手すり側（+x）へ少し倒す（座る人は火の側 −x を向く）
	backrest.rotation.z = -0.12;
	daybed.add(backrest);
	const daybedPillows = [];
	for (const [pz, which, rot] of [[-0.55, 1, 0.1], [-0.12, 0, -0.08], [0.32, 3, 0.15]]) {
		const p = makeCushion(0.12, 0.34, 0.42, 0.035, which);
		daybedPillows.push(p);
		p.rotation.set(rot, 0, -0.32);
		p.position.set(0.32, 0.62, pz);
		daybed.add(p);
	}
	daybed.position.set(3.2, 0, 0.9);
	root.add(daybed);


	// 床に落ちる、ぼんやりした影（家具の足もと）
	const shadowMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	shadowMat.colorNode = vec3(0, 0, 0);
	shadowMat.opacityNode = Fn(() => {
		const d = length(uv().sub(0.5)).mul(2);
		return smoothstep(1.0, 0.2, d).mul(0.3);
	})();
	for (const [x, z, sx, sz] of [[3.2, 0.9, 1.6, 2.4], [3.5, -1.6, 0.9, 0.9], [0, -0.6, 1.5, 1.5], [-2.05, 0.35, 0.6, 0.6]]) {
		const s = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), shadowMat);
		s.rotation.x = -Math.PI / 2;
		s.position.set(x, 0.022, z);
		s.renderOrder = 1;
		root.add(s);
	}

	// 影：家具・植物・手すりの枠・天井のひさし・壁が影を落とし、床・壁・天井が受ける。ガラスは影を落とさない
	root.traverse(o => {
		if (!o.isMesh) return;
		o.receiveShadow = true;
		o.castShadow = o.material !== glass && o.material !== shadowMat && o !== floorMesh && o !== stone;
	});

	// 鉢植えのオリーブの木（季節の装いつき）。影の設定は木の側で決める
	const olive = createOlive(quality, { now: opts.now });
	olive.group.position.set(3.5, 0, -1.6);
	root.add(olive.group);

	// 部屋の側（外壁・ガラス戸・奥の部屋・カーテン・床にこぼれる光）。影は落とさず受けもしないので、影の設定のあとで足す
	const facade = createRoomFacade({ balcony: BALCONY });
	root.add(facade.group);
	const facadeMoving = [];
	facade.group.traverse(o => { if (o.isMesh && !facade.staticMeshes.includes(o)) facadeMoving.push(o); });

	// 動かない部品を素材ごとにまとめる。残すもの: 人が座る椅子・装いが変わる木・ほかで使う床と石・
	// 布の模様を部品の座標（positionLocal）で決めるクッション（まとめると模様の向きが変わるため）・
	// 部屋の側のガラスとカーテンと床の光（外壁と枠はまとめる）
	const merged = mergeStatic(root, {
		keep: new Set([...fixedChairs.map(f => f.chair.group), olive.group, floorMesh, stone, mattress, backrest, ...daybedPillows, ...facadeMoving]),
	});

	return {
		root,
		/** いつも置いてある 2 脚（一緒に火を囲む人が座る） */
		fixedChairs,
		/** オリーブの木（季節の装いの切り替えに使う） */
		olive,
		/** 部屋の側（main が parts に入れて、毎コマ update を呼ぶ） */
		facade,
		/** まとめる前と後のメッシュの数（確認用） */
		merged,
		update(dtMs, ctx) {
			// 壁の灯りは夜ほど目立つ（昼は消えたように見える）
			uSconce.value = 1 - 0.85 * ctx.sky.capsuleDay;
			setColor(L.horizon, ctx.sky.skyHorizon);
			setColor(L.top, ctx.sky.skyTop);
			const light = ctx.celestial?.light;
			if (light) {
				L.dir.value.copy(light.dir);
				L.color.value.copy(light.color);
				L.intensity.value = light.intensity;
			}
			const w = ctx.weather;
			const rain = w.kind === 'rainLight' ? w.intensity * 0.6 : w.kind === 'rainHeavy' ? w.intensity : 0;
			uWet.value += (rain - uWet.value) * Math.min(1, dtMs / 6000);
			olive.update(dtMs, ctx);
		},
		setQuality(q) {
			olive.setQuality(q);
		},
	};
}
