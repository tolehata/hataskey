/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// バルコニー（床・ガラスの手すり・天井・壁・家具・オリーブの木）。
// 木やコンクリートの模様はコードで作る。右側は角部屋として開け、右を向いたときに海が見えるようにする。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec3, float, mix, smoothstep, floor, fract, hash, sin, positionWorld, normalWorld, color, texture, atan, abs, length, vec2, max, step, uv, sqrt, clamp, pow, normalize, cameraPosition } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceField } from './surface-field.js';
import { flicker } from '../logic/flicker.js';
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
	const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, r), mat);
	m.position.set(x, y, z);
	parent.add(m);
	return m;
}

function makeWood(uWet, L) {
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 });
	// オイル仕上げのデッキ。板ごとに艶が少し違う。雨の間は、手すりに近い床ほど濡れて艶が出る
	const plankR = hash(floor(positionWorld.x.div(0.18)).add(1017));
	const plankUV = vec2(positionWorld.x.mul(1.82).add(plankR), positionWorld.z.mul(0.21));
	const wood = texture(surfaceField(), plankUV);
	const tide = texture(surfaceField(), positionWorld.xz.mul(0.32));
	const wetHere = uWet.mul(float(1).sub(smoothstep(-2.45, -0.56, positionWorld.z.add(tide.r.sub(0.5).mul(0.6)))));
	const rough = mix(plankR.mul(0.17).add(0.41), float(0.16), wetHere).add(wood.g.mul(0.13));
	m.roughnessNode = rough;
	m.aoNode = floorAO();
	// 開いた口の明るさが、床に柔らかく映り込む（ひさしの下の奥には映らない）
	m.emissiveNode = Fn(() => {
		const p = positionWorld;
		const V = normalize(cameraPosition.sub(p));
		const R = vec3(V.x.negate(), V.y, V.z.negate());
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
		const across = fract(p.x.div(0.18));
		const along = fract(p.z.div(2.4).add(plankR));
		const edgeX = float(0.5).sub(abs(across.sub(0.5))).mul(0.18);
		const edgeZ = float(0.5).sub(abs(along.sub(0.5))).mul(2.4);
		const seam = smoothstep(0.0006, 0.0042, edgeX.min(edgeZ));
		const screw = length(vec2(edgeX.sub(0.028), edgeZ.sub(0.032)));
		const pin = float(1).sub(smoothstep(0.002, 0.005, screw));
		// 木目は繊維方向に長く、年輪の境で濃淡が強まる。濡れ色と艶には同じ分布を使う
		const rings = sin(across.mul(66).add(wood.r.mul(8)).add(tide.r.mul(5))).mul(0.5).add(0.5);
		const tone = wood.r.mul(0.32).add(wood.g.mul(0.25)).add(plankR.mul(0.33)).add(rings.mul(0.1));
		const base = mix(color('#40251a'), color('#ae7850'), tone);
		const dark = mix(0.18, 1.0, seam).mul(float(1).sub(pin.mul(0.69))).mul(float(1).sub(wetHere.mul(0.28)));
		const contact = smoothstep(1.034, 1.092, length(vec2(p.x, p.z.add(0.6))));
		return base.mul(dark).mul(mix(0.54, 1.0, contact));
	})();
	return m;
}

function makeConcrete(tint = '#8d8a84', formwork = false, ao = null) {
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
	if (ao) m.aoNode = ao();
	m.colorNode = Fn(() => {
		const p = positionWorld;
		const rock = texture(surfaceField(), vec2(p.x.add(p.y.mul(0.76)), p.z.sub(p.y.mul(0.51))).mul(0.52));
		const pores = smoothstep(0.72, 0.93, rock.b);
		const base = color(tint).mul(rock.r.mul(0.18).add(rock.g.mul(0.17)).add(0.82).sub(pores.mul(0.21))).toVar();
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

// 炉床は一枚の切石を中央に、外側は目地を空けた扇形の石。表の稜を斜めに削って火の光を受ける。
function hearthStone() {
	const V = (r, y) => new THREE.Vector2(r, y);
	const center = [V(1.041, -0.009), V(1.041, 0.001), V(0.525, 0.001), V(0.518, 0.01), V(0, 0.01)];
	const shapes = [new THREE.LatheGeometry(center, 48)];
	const arc = Math.PI / 8;
	for (let i = 0; i < 16; i++) {
		const h = 0.01 + 0.0012 * Math.cos(4.486 * i);
		const profile = [V(1.05, -0.009), V(1.05, h - 0.007), V(1.044, h), V(0.538, h), V(0.528, 0.002)];
		shapes.push(new THREE.LatheGeometry(profile, 3, i * arc + 0.0023, arc - 0.0046));
	}
	return mergeGeometries(shapes);
}

// 小卓。本・マグ・コースターは焼き込んだ色を共有し、金物や脚はバルコニーの材に合流する。
function readingTable(parent, metal, teak, glow) {
	const group = new THREE.Group();
	group.position.set(1.154, 0, 0.643);
	group.rotation.y = -0.262;
	const slab = new THREE.Mesh(new THREE.LatheGeometry([[0,0.361],[0.252,0.361],[0.278,0.368],
		[0.282,0.381],[0.277,0.387],[0.262,0.391],[0,0.391]].map(([x,y]) => new THREE.Vector2(x,y)), 24), teak);
	group.add(slab);
	for (let i = 0; i < 3; i++) {
		const a = i * Math.PI * 2 / 3;
		const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.012, 0.377, 8, 1, true), metal);
		leg.position.set(Math.sin(a)*0.171, 0.181, Math.cos(a)*0.171);
		leg.rotation.set(-0.175, a, 0, 'YXZ');
		group.add(leg);
	}
	const pieces = [];
	const dye = new THREE.Color();
	function add(g, tone, x, y, z) {
		g.translate(x, y, z);
		const p = g.attributes.position;
		const colors = new THREE.BufferAttribute(new Float32Array(p.count*3), 3);
		for (let i = 0; i < p.count; i++) {
			const h = p.getY(i) - y;
			if (typeof tone === 'number') dye.set(tone);
			else tone(dye, h);
			const shade = 0.64 + 0.36*THREE.MathUtils.smoothstep(p.getY(i), 0.391, 0.418);
			colors.setXYZ(i, dye.r*shade, dye.g*shade, dye.b*shade);
		}
		g.setAttribute('color', colors);
		pieces.push(g);
	}
	const pages = new THREE.BoxGeometry(0.149, 0.021, 0.209, 1, 6, 1);
	add(pages, (c,h) => c.set(0xddc596).multiplyScalar(0.887 + 0.108 * Math.cos(h * 907)), 0.089, 0.405, 0.008);
	for (const y of [0.393, 0.417]) add(new THREE.BoxGeometry(0.156, 0.0038, 0.216), 0x2e4745, 0.087, y, 0.008);
	add(new THREE.BoxGeometry(0.011, 0.024, 0.215), 0x263836, 0.012, 0.405, 0.008);
	for (const z of [-0.089, 0.105]) add(new THREE.BoxGeometry(0.137, 0.001, 0.002), 0xc49a52, 0.088, 0.419, z);
	add(new THREE.BoxGeometry(0.013, 0.0015, 0.047), 0xa83c25, 0.079, 0.403, 0.127);
	const x = -0.105, z = 0.039;
	add(new THREE.CylinderGeometry(0.076, 0.077, 0.006, 20), 0x533423, x, 0.394, z);
	const rim = [[0.026,0],[0.031,0],[0.034,0.006],[0.042,0.014],[0.044,0.043],[0.042,0.096],
		[0.041,0.099],[0.038,0.099],[0.037,0.096],[0.037,0.077]];
	const vessel = new THREE.LatheGeometry(rim.map(([r, y]) => new THREE.Vector2(r,y)), 22);
	add(vessel, (c,h) => c.set(h > 0.097 ? 0xa87639 : h < 0.007 ? 0x906f51 : 0xd9ccb1), x, 0.397, z);
	add(new THREE.TorusGeometry(0.025, 0.005, 6, 17, Math.PI * 1.24).rotateZ(-0.62 * Math.PI).scale(1,1.25,1)
		.rotateY(-Math.PI / 2), 0xc6b99f, x, 0.444, z + 0.047);
	add(new THREE.CircleGeometry(0.0377, 22).rotateX(-Math.PI/2), 0x3a1e0e, x, 0.477, z);
	const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.41 });
	const pool = smoothstep(0.393, 0.482, positionWorld.y);
	material.emissiveNode = vec3(0.088, 0.044, 0.017).mul(pool).mul(glow);
	const things = new THREE.Mesh(mergeGeometries(pieces), material);
	things.name = 'campfire / tea';
	group.add(things);
	parent.add(group);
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
	const uEmber = uniform(0);
	const metal = new THREE.MeshStandardNodeMaterial({ color: '#362f2c', roughness: 0.4, metalness: 0.63 });
	metal.roughnessNode = mix(float(0.36), float(0.2), uWet);
	// 丸い笠木の上には空の細い青、内側には火の照り返し。金物の磨かれた縁を残す。
	metal.emissiveNode = Fn(() => {
		const eye = normalize(cameraPosition.sub(positionWorld));
		const y = normalWorld.y.mul(eye.dot(normalWorld)).mul(2).sub(eye.y);
		const glint = smoothstep(-0.07, 0.09, y).mul(float(1).sub(smoothstep(0.14, 0.72, y)));
		const sky = L.horizon.mul(0.42).add(vec3(0.047, 0.062, 0.089)).mul(glint);
		const fire = vec3(0, 0.765, -0.6).sub(positionWorld);
		const warm = vec3(0.137, 0.047, 0.009).mul(uEmber).div(fire.dot(fire).add(0.79));
		return sky.add(warm.mul(normalWorld.z.mul(0.4).add(0.52)));
	})();
	// 強化ガラスは厚みのある端だけ青緑を帯びる。面全体を照明の対象にせず、
	// 見る角度と反射光線が火を横切る位置から、微かな写り込みを出す。
	const glass = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
	glass.forceSinglePass = true;
	const p = positionWorld;
	const V = normalize(cameraPosition.sub(p));
	const N = normalWorld;
	const facing = N.dot(V);
	const angle = float(1).sub(abs(facing));
	const R = N.mul(facing.mul(2)).sub(V);
	const fire = vec3(0, 0.79, -0.6).sub(p);
	const gap = fire.sub(R.mul(max(fire.dot(R), 0))).mul(vec3(3.86, 1.92, 3.86));
	const ghost = float(1).div(gap.dot(gap).add(1)).mul(uEmber);
	const edge = smoothstep(0.984, 0.999, uv().y).add(float(1).sub(smoothstep(0, 0.042, uv().y)));
	const beads = texture(surfaceField(), vec2(p.x.add(p.z), p.y.mul(0.71)).mul(1.93));
	const damp = smoothstep(0.75, 0.93, beads.b).mul(beads.g).mul(uWet);
	const tint = mix(L.horizon.mul(0.38).add(vec3(0.032, 0.078, 0.104)), vec3(0.063, 0.198, 0.208), edge);
	glass.colorNode = tint.add(vec3(0.976, 0.341, 0.056).mul(ghost.mul(ghost))).add(damp.mul(0.36));
	glass.opacityNode = angle.mul(angle).mul(0.208).add(edge.mul(0.291)).add(ghost.mul(0.084)).add(damp.mul(0.39)).add(0.037);
	const teak = teakMaterial();

	// 床（ウッドデッキ）
	const deckW = WALL_X * 2 + 0.2;
	const deckD = Z_BACK - Z_FRONT;
	const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.1, deckD), wood);
	floorMesh.position.set(0, -0.05, (Z_FRONT + Z_BACK) / 2);
	root.add(floorMesh);
	// 床の下の建物の縁（海側から見える厚み）
	box(deckW + 0.2, 0.35, 0.25, darkConcrete, 0, -0.27, Z_FRONT - 0.05, root);

	// 火床の外周に二重の真鍮の象嵌。切石の目地と、火床の足元から広がる煤
	const stoneMat = new THREE.MeshStandardNodeMaterial();
	const hearth = vec2(positionWorld.x, positionWorld.z.add(0.6));
	const radius = length(hearth);
	const slate = texture(surfaceField(), hearth.mul(0.84));
	const bronze = float(1).sub(smoothstep(0.002, 0.006, abs(abs(radius.sub(0.96)).sub(0.018))));
	stoneMat.roughnessNode = mix(slate.g.mul(0.23).add(0.64), slate.r.mul(0.153).add(0.392), bronze);
	stoneMat.metalnessNode = bronze.mul(0.45);
	stoneMat.colorNode = Fn(() => {
		const angle = atan(hearth.y, hearth.x).mul(8 / Math.PI);
		const cut = smoothstep(0.003, 0.017, abs(fract(angle.add(0.5)).sub(0.5)));
		const joint = smoothstep(0.51, 0.515, radius).mul(float(1).sub(cut));
		const veins = slate.a.mul(smoothstep(0.46, 0.8, slate.r));
		const patina = slate.r.mul(0.44).add(slate.g.mul(0.29)).add(slate.b.mul(0.13)).add(veins.mul(0.14));
		const base = mix(color('#343238'), color('#7a756e'), patina).mul(float(1).sub(joint.mul(0.54)));
		const soot = smoothstep(0.28, 0.67, radius.add(slate.g.mul(0.06)));
		return mix(base.mul(mix(0.43, 1, soot)), color('#bd8753'), bronze);
	})();
	// 縁の内側に火が落とす影と、磨かれた小口だけに届く細い映り込み。
	const pool = smoothstep(0.31, 0.59, radius);
	const heat = float(1).sub(smoothstep(0.55, 1.16, radius));
	const streak = slate.r.mul(0.38).add(slate.g.mul(0.44)).add(0.21);
	stoneMat.aoNode = pool.mul(0.67).add(0.33);
	stoneMat.emissiveNode = vec3(0.197, 0.057, 0.012).mul(heat.mul(0.51).add(bronze.mul(0.67)))
		.mul(pool).mul(streak).mul(uEmber);
	const stone = new THREE.Mesh(hearthStone(), stoneMat);
	stone.name = 'campfire / hearth';
	stone.position.set(0, 0.01, -0.6);
	root.add(stone);

	// ガラスの手すり（海側と右側）
	const RAIL_H = 1.1;
	function railing(len, axis, fixed) {
		const g = new THREE.Group();
		const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, RAIL_H - 0.066), glass);
		pane.position.y = (RAIL_H - 0.066) / 2 + 0.027;
		pane.renderOrder = 5;
		g.add(pane);
		const cap = new THREE.CylinderGeometry(0.026, 0.026, len + 0.045, 10);
		cap.scale(0.72, 1, 1.26).rotateZ(Math.PI / 2).translate(0, RAIL_H, 0);
		g.add(new THREE.Mesh(cap, metal));
		box(len, 0.03, 0.032, metal, 0, 0.03, 0, g);
		const posts = Math.round(len / 1.6);
		for (let i = 0; i <= posts; i++) {
			const x = -len / 2 + (len * i) / posts;
			box(0.023, RAIL_H - 0.026, 0.035, metal, x, RAIL_H / 2, 0, g);
			box(0.069, 0.053, 0.078, metal, x, 0.042, 0, g);
			box(0.046, 0.022, 0.055, metal, x, RAIL_H - 0.026, 0, g);
		}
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
	// 庇の軒裏。材の切れ目を空け、隙間から暗い下地を覗かせる。
	for (let i = -21; i <= 21; i++) {
		const x = i * 0.193;
		box(0.169, 0.038 + 0.009 * Math.cos(i * 2.31), 3.23, teak, x, CEIL_Y - 0.019, -0.653, root);
	}
	for (const z of [-2.256, 0.941]) box(deckW, 0.062, 0.057, metal, 0, CEIL_Y - 0.031, z, root);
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
	wallMat.roughnessNode = texture(surfaceField(), positionWorld.yz.mul(0.52)).r.mul(0.16).add(0.77);
	wallMat.emissiveNode = Fn(() => {
		const p = positionWorld;
		// 壁ぎわの床が日なたなら、下ほど強く照り返す
		const bounce = bounceAt(vec2(p.x.add(0.5), p.z)).mul(smoothstep(2.4, 0.0, p.y).mul(0.8).add(0.2));
		const d1 = length(vec2(p.z.sub(-0.9), p.y.sub(1.9)).mul(vec2(1, 0.7)));
		const d2 = length(vec2(p.z.sub(2.6), p.y.sub(1.9)).mul(vec2(1, 0.7)));
		const glow = max(smoothstep(1.3, 0.0, d1), smoothstep(1.3, 0.0, d2));
		const dz = abs(p.z.add(0.9)).min(abs(p.z.sub(2.6)));
		const width = abs(p.y.sub(1.9)).mul(0.52).add(0.055);
		const cone = float(1).sub(smoothstep(width.mul(0.68), width.mul(1.33), dz));
		return vec3(1.0, 0.55, 0.26).mul(glow.mul(glow)).mul(cone.mul(0.29).add(0.18)).mul(uSconce).add(bounce);
	})();
	const wall = new THREE.Mesh(new THREE.BoxGeometry(0.2, CEIL_Y, deckD), wallMat);
	wall.position.set(-WALL_X - 0.1, CEIL_Y / 2, (Z_FRONT + Z_BACK) / 2);
	root.add(wall);
	const lampMat = new THREE.MeshBasicNodeMaterial();
	const lanternCore = float(1).sub(smoothstep(0.03, 0.47, abs(uv().y.sub(0.47))));
	const lampGlass = mix(vec3(1.096, 0.358, 0.07), vec3(2.95, 1.56, 0.59), lanternCore);
	lampMat.colorNode = mix(color('#b79c7a'), lampGlass, uSconce);
	for (const z of [-0.9, 2.6]) {
		box(0.06, 0.28, 0.12, metal, -WALL_X + 0.03, 1.9, z, root);
		box(0.043, 0.22, 0.08, lampMat, -WALL_X + 0.074, 1.9, z, root);
		for (const y of [1.78, 2.02]) box(0.095, 0.018, 0.115, metal, -WALL_X + 0.054, y, z, root);
		for (const dz of [-0.042, 0.042]) box(0.05, 0.22, 0.008, metal, -WALL_X + 0.077, 1.9, z + dz, root);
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
	const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.057, 0.135, 16), lampMat);
	lantern.position.y = 0.581;
	sideTable.add(lantern);
	for (const [y, topR, baseR, h] of [[0.015, 0.085, 0.115, 0.03], [0.506, 0.064, 0.072, 0.022], [0.666, 0.023, 0.067, 0.042]]) {
		const cap = new THREE.Mesh(new THREE.CylinderGeometry(topR, baseR, h, 16), metal);
		cap.position.y = y;
		sideTable.add(cap);
	}
	for (let i = 0; i < 6; i++) {
		const a = i * Math.PI / 3;
		box(0.006, 0.142, 0.006, metal, 0.058 * Math.cos(a), 0.58, 0.058 * Math.sin(a), sideTable);
	}
	const handle = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.003, 4, 16, Math.PI), metal);
	handle.position.y = 0.647;
	sideTable.add(handle);
	sideTable.position.set(-2.05, 0, 0.35);
	root.add(sideTable);
	readingTable(root, metal, teak, uEmber);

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
	for (const [pz, which, rot] of [[-0.55, 1, 0.1], [-0.12, 0, -0.08], [0.32, 3, 0.15]]) {
		const p = makeCushion(0.12, 0.34, 0.42, 0.035, which);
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
	const shadowPlanes = [[1.154, 0.643, 0.925, 0.81], [-0.974, 0.627, 1.283, 0.83],
		[-0.974, 0.627, 0.89, 0.511], [0,-0.6,0.88,0.88], [3.2, 0.9, 1.6, 2.4], [3.5, -1.6, 0.9, 0.9], [0, -0.6, 1.5, 1.5], [-2.05, 0.35, 0.6, 0.6]];
	for (const [x,z] of [[-1.27,0.7],[-1.2,0.408],[-0.67,0.559],[-0.755,0.85]]) shadowPlanes.push([x,z,0.162,0.123]);
	for (let i = 0; i < 3; i++) {
		const theta = i * Math.PI * 2 / 3 - 0.262;
		shadowPlanes.push([1.154 + 0.203*Math.sin(theta), 0.643 + 0.203*Math.cos(theta), 0.138, 0.121]);
	}
	const shadows = new THREE.Mesh(mergeGeometries(shadowPlanes.map(([x, z, sx, sz]) => {
		return new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2).translate(x, 0.022, z);
	})), shadowMat);
	shadows.renderOrder = 1;
	root.add(shadows);

	// 影：家具・植物・手すりの枠・天井のひさし・壁が影を落とし、床・壁・天井が受ける。ガラスは影を落とさない
	root.traverse(o => {
		if (!o.isMesh) return;
		o.receiveShadow = true;
		o.castShadow = !o.material.transparent && o !== floorMesh && o !== stone;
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
	// デイベッドの布・枕はそれぞれの染め色を頂点に持ち、まとめて描く。残すのはほかに
	// 部屋の側のガラスとカーテンと床の光（外壁と枠はまとめる）
	const merged = mergeStatic(root, {
		keep: new Set([...fixedChairs.map(f => f.chair.group), olive.group, floorMesh, stone, ...facadeMoving]),
	});
	if (opts.visibility) {
		for (const mesh of root.children) {
			if (mesh.name.startsWith('merged:') && !mesh.material.positionNode) opts.visibility.add(mesh);
		}
	}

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
			uEmber.value = (ctx.sky.fireGlow ?? 0) * flicker(ctx.timeSec ?? 0);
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
