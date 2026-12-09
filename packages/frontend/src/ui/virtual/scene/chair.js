/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ラウンジチェア。曲げたチークの側枠（ひと続きの線に沿って押し出す）、座の板、
// ふっくらしたクッション（縁にパイピング）、布の艶（シーン）、背の低い型、ブランケット。
// 一緒に火を囲む人の椅子にも使うので、材質は 1 度だけ作って使い回す。

import * as THREE from 'three/webgpu';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Fn, vec3, float, mix, smoothstep, color, mx_noise_float, positionLocal, positionWorld, uv, fract, step, max, uniform, length, vec2 } from 'three/tsl';

let kit = null;

function makeTeak() {
	const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.45 });
	m.colorNode = Fn(() => {
		const p = positionWorld;
		const n1 = mx_noise_float(p.mul(5)).mul(0.5).add(0.5);
		const streak = mx_noise_float(p.mul(vec3(14, 70, 14))).mul(0.5).add(0.5);
		const fine = mx_noise_float(p.mul(160)).mul(0.5).add(0.5);
		return mix(color('#4e2f1a'), color('#946238'), n1.mul(0.45).add(streak.mul(0.4)).add(fine.mul(0.15)));
	})();
	return m;
}

function makeFabric(hex, sheenHex) {
	const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.92, sheen: 0.9, sheenRoughness: 0.55, sheenColor: new THREE.Color(sheenHex) });
	// わずかな色むらと、ごく細かい織り目の濃淡
	m.colorNode = Fn(() => {
		const p = positionLocal;
		const mott = mx_noise_float(p.mul(18)).mul(0.5).add(0.5);
		const weave = mx_noise_float(p.mul(vec3(260, 30, 260))).mul(0.5).add(0.5);
		return color(hex).mul(mott.mul(0.08).add(0.94)).mul(weave.mul(0.06).add(0.96));
	})();
	return m;
}

function makePlaid() {
	const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.95, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color('#fff1dd'), side: THREE.DoubleSide });
	m.colorNode = Fn(() => {
		const u = uv();
		const sx = fract(u.x.mul(5));
		const sy = fract(u.y.mul(9));
		const wide = max(step(sx, 0.16), step(sy, 0.12));
		const thin = max(step(0.52, sx).mul(step(sx, 0.56)), step(0.6, sy).mul(step(sy, 0.63)));
		const c = mix(color('#e9dfcb'), color('#b4552d'), wide.mul(0.85)).toVar();
		c.assign(mix(c, color('#2f2a28'), thin));
		const knit = mx_noise_float(vec3(u.mul(vec2(180, 320)), 0)).mul(0.5).add(0.5);
		return c.mul(knit.mul(0.1).add(0.92));
	})();
	return m;
}

function getKit() {
	if (kit) return kit;
	const contact = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	const uContact = uniform(1);
	contact.colorNode = vec3(0, 0, 0);
	contact.opacityNode = Fn(() => {
		const d = length(uv().sub(0.5).mul(2));
		return smoothstep(1.0, 0.15, d).mul(0.42).mul(uContact);
	})();
	kit = {
		teak: makeTeak(),
		linen: makeFabric('#d8ccb6', '#fff6e6'),
		piping: makeFabric('#a89a84', '#efe3cf'),
		pillows: [makeFabric('#c4793e', '#ffd2a2'), makeFabric('#46685f', '#bfe3d6'), makeFabric('#8c3f35', '#ffc0b0'), makeFabric('#d6b45a', '#fff0b8')],
		plaid: makePlaid(),
		contact,
	};
	return kit;
}

/** 角の丸い箱を、まん中がふくらんだクッションの形にする。厚みは y 方向。 */
function pillow(w, h, d, bulge, r = Math.min(w, h, d) * 0.35) {
	let g = new RoundedBoxGeometry(w, h, d, 5, r);
	g.deleteAttribute('uv');
	g.deleteAttribute('normal');
	g = mergeVertices(g, 1e-4);
	const p = g.attributes.position;
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i) / (w / 2);
		const z = p.getZ(i) / (d / 2);
		const y = p.getY(i);
		const puff = Math.max(0, 1 - x * x) * Math.max(0, 1 - z * z);
		p.setY(i, y + Math.sign(y) * puff * bulge);
		// 縁は少しつままれて細くなる
		const edge = 1 - puff;
		p.setX(i, p.getX(i) * (1 - 0.02 * edge * (1 - Math.abs(y) / (h / 2))));
	}
	g.computeVertexNormals();
	return g;
}

/** クッションの縁を回るパイピング（細い管） */
function piping(w, d, r, y, radius = 0.007) {
	const s = new THREE.Shape();
	const hw = w / 2 - 0.004;
	const hd = d / 2 - 0.004;
	s.moveTo(-hw + r, -hd);
	s.lineTo(hw - r, -hd);
	s.quadraticCurveTo(hw, -hd, hw, -hd + r);
	s.lineTo(hw, hd - r);
	s.quadraticCurveTo(hw, hd, hw - r, hd);
	s.lineTo(-hw + r, hd);
	s.quadraticCurveTo(-hw, hd, -hw, hd - r);
	s.lineTo(-hw, -hd + r);
	s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
	const pts = s.getSpacedPoints(80).map(p => new THREE.Vector3(p.x, y, p.y));
	return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 120, radius, 6, true);
}

function sideFrame(x, lowBack) {
	// 前の脚 → ひじ掛け → 後ろの脚を、ひと続きの曲げ木で
	const pts = [
		[-0.33, 0.0], [-0.345, 0.2], [-0.34, 0.42], [-0.31, 0.53], [-0.24, 0.575], [0.0, 0.585], [0.2, 0.58], [0.28, 0.55], [0.33, 0.45], [0.37, 0.22], [0.4, 0.0],
	].map(([z, y]) => new THREE.Vector3(x, lowBack ? Math.min(y, 0.5 + (y - 0.5) * 0.3) : y, z));
	const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
	const s = new THREE.Shape();
	const a = 0.024;
	const b = 0.016;
	const r = 0.008;
	s.moveTo(-a + r, -b);
	s.lineTo(a - r, -b);
	s.quadraticCurveTo(a, -b, a, -b + r);
	s.lineTo(a, b - r);
	s.quadraticCurveTo(a, b, a - r, b);
	s.lineTo(-a + r, b);
	s.quadraticCurveTo(-a, b, -a, b - r);
	s.lineTo(-a, -b + r);
	s.quadraticCurveTo(-a, -b, -a + r, -b);
	return new THREE.ExtrudeGeometry(s, { steps: 80, bevelEnabled: false, extrudePath: path, curveSegments: 3 });
}

function rod(from, to, w, h) {
	const len = from.distanceTo(to);
	const g = new RoundedBoxGeometry(w, h, len, 2, Math.min(w, h) * 0.3);
	g.deleteAttribute('uv');
	const m = new THREE.Matrix4().lookAt(from, to, new THREE.Vector3(0, 1, 0));
	g.applyMatrix4(m);
	g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
	return g;
}

// 張り地を替えた椅子の布（色ごとに 1 度だけ作る）
const fabrics = new Map();
function fabricFor({ hex, sheen, pipe, pipeSheen }) {
	const key = `${hex}/${pipe}`;
	if (!fabrics.has(key)) fabrics.set(key, { linen: makeFabric(hex, sheen), piping: makeFabric(pipe, pipeSheen) });
	return fabrics.get(key);
}

/**
 * ラウンジチェアを 1 脚作る。前は −z、背は +z。
 * fabric を渡すと、クッションの張り地をその色にする（マスコット専用の椅子など）
 * @param {{ lowBack?: boolean, pillow?: number, blanket?: boolean, fabric?: { hex: string, sheen: string, pipe: string, pipeSheen: string } }} opts
 * @returns {{ group: THREE.Group, body: THREE.Group, seatTop: THREE.Vector3, setGrow(t: number): void }}
 */
export function makeChair(opts = {}) {
	const kit0 = getKit();
	const k = opts.fabric ? { ...kit0, ...fabricFor(opts.fabric) } : kit0;
	const lowBack = !!opts.lowBack;
	const group = new THREE.Group();
	const body = new THREE.Group();
	group.add(body);

	// 木の部分はまとめて 1 つの形にする
	const wood = [sideFrame(-0.36, lowBack), sideFrame(0.36, lowBack)];
	const V = (x, y, z) => new THREE.Vector3(x, y, z);
	wood.push(rod(V(-0.36, 0.27, -0.31), V(0.36, 0.27, -0.31), 0.04, 0.05));
	wood.push(rod(V(-0.36, 0.25, 0.33), V(0.36, 0.25, 0.33), 0.04, 0.05));
	for (let i = 0; i < 6; i++) {
		const x = -0.27 + i * 0.108;
		wood.push(rod(V(x, 0.29, -0.3), V(x, 0.275, 0.32), 0.07, 0.016));
	}
	const backTop = lowBack ? 0.62 : 0.94;
	const backLean = lowBack ? 0.42 : 0.55;
	for (const x of [-0.29, 0.29]) wood.push(rod(V(x, 0.27, 0.32), V(x, backTop, backLean), 0.035, 0.04));
	wood.push(rod(V(-0.31, backTop - 0.02, backLean - 0.01), V(0.31, backTop - 0.02, backLean - 0.01), 0.06, 0.035));
	if (!lowBack) for (const t of [0.4, 0.62]) {
		const y = 0.27 + (backTop - 0.27) * t;
		const z = 0.32 + (backLean - 0.32) * t;
		wood.push(rod(V(-0.29, y, z + 0.01), V(0.29, y, z + 0.01), 0.025, 0.05));
	}
	const woodGeo = mergeGeometries(wood.map(g => {
		const ng = g.index ? g.toNonIndexed() : g;
		for (const name of Object.keys(ng.attributes)) if (name !== 'position' && name !== 'normal') ng.deleteAttribute(name);
		return ng;
	}));
	const frame = new THREE.Mesh(woodGeo, k.teak);
	body.add(frame);

	// クッション（座と背）
	const seat = new THREE.Mesh(pillow(0.66, 0.11, 0.66, 0.025), k.linen);
	seat.position.set(0, 0.355, 0.0);
	body.add(seat);
	const seatPipe = new THREE.Mesh(mergeGeometries([piping(0.66, 0.66, 0.06, 0.05), piping(0.66, 0.66, 0.06, -0.05)]), k.piping);
	seatPipe.position.copy(seat.position);
	body.add(seatPipe);

	const backH = lowBack ? 0.26 : 0.5;
	const backPivot = new THREE.Group();
	backPivot.position.set(0, 0.42, 0.33);
	// 背の枠と同じだけ後ろ（+z）へ倒す。x 軸まわりは正の角で、上ほど +z へ傾く
	backPivot.rotation.x = Math.atan2(backLean - 0.32, backTop - 0.27);
	body.add(backPivot);
	const back = new THREE.Mesh(pillow(0.62, 0.11, backH, 0.022), k.linen);
	back.rotation.x = Math.PI / 2;
	back.position.set(0, backH / 2 + 0.02, -0.02);
	backPivot.add(back);
	const backPipe = new THREE.Mesh(mergeGeometries([piping(0.62, backH, 0.05, 0.05), piping(0.62, backH, 0.05, -0.05)]), k.piping);
	backPipe.rotation.copy(back.rotation);
	backPipe.position.copy(back.position);
	backPivot.add(backPipe);

	// 小さな枕
	if (opts.pillow != null) {
		const pl = new THREE.Mesh(pillow(0.36, 0.09, 0.26, 0.04, 0.03), k.pillows[opts.pillow % k.pillows.length]);
		// 背のクッションにもたれる（上ほど後ろへ）
		pl.rotation.set(-(Math.PI / 2 - 0.4), 0.18, 0.05);
		pl.position.set(0.1, 0.53, 0.235);
		body.add(pl);
	}

	// ひじ掛けに掛けたブランケット（座の端からひじ掛けを越えて外へ垂れる）
	if (opts.blanket) {
		const g = new THREE.PlaneGeometry(1, 1, 24, 36);
		const p = g.attributes.position;
		for (let i = 0; i < p.count; i++) {
			const u = p.getX(i) + 0.5; // 幅（前後）
			const v = p.getY(i) + 0.5; // 掛かる向き
			let x;
			let y;
			if (v < 0.45) {
				const t = v / 0.45;
				x = -0.12 + t * 0.44;
				y = 0.425 + t * t * 0.17;
			} else {
				const t = (v - 0.45) / 0.55;
				x = 0.32 + Math.sin(t * Math.PI * 0.5) * 0.08 + 0.02;
				y = 0.6 - t * 0.42;
			}
			const fold = Math.sin(u * Math.PI * 4.5 + v * 2) * 0.012 * (0.4 + v);
			p.setXYZ(i, x + fold, y + Math.cos(u * Math.PI * 3) * 0.004, -0.24 + u * 0.46 + Math.sin(v * 5) * 0.01);
		}
		g.computeVertexNormals();
		const blanket = new THREE.Mesh(g, k.plaid);
		body.add(blanket);
	}

	// 足もとの、ぼんやりした接地の影
	const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.05), k.contact);
	shadow.rotation.x = -Math.PI / 2;
	shadow.position.y = 0.024;
	shadow.renderOrder = 1;
	group.add(shadow);

	body.traverse(o => {
		if (o.isMesh) {
			o.castShadow = true;
			o.receiveShadow = true;
		}
	});

	return {
		group,
		/** 伸び縮みする本体（椅子に載せるものは、ここに足すと一緒に伸びる） */
		body,
		/** アイコンを置く座面の上（椅子の中の位置） */
		seatTop: new THREE.Vector3(0, 0.47, 0.02),
		/** 0 で床の下に沈んで見えない、1 で立っている。下から伸びるように現れる */
		setGrow(t) {
			const e = t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3) + Math.sin(t * Math.PI) * 0.06;
			body.scale.set(0.9 + 0.1 * Math.min(1, e), Math.max(0.0001, e), 0.9 + 0.1 * Math.min(1, e));
			shadow.scale.setScalar(Math.max(0.0001, Math.min(1, t * 1.4)));
			group.visible = t > 0;
		},
	};
}

/** デイベッドなどのクッション。which は 'linen' か枕の番号 */
export function makeCushion(w, h, d, bulge, which = 'linen') {
	const k = getKit();
	const mat = which === 'linen' ? k.linen : k.pillows[which % k.pillows.length];
	const m = new THREE.Mesh(pillow(w, h, d, bulge, Math.min(w, h, d) * 0.4), mat);
	m.castShadow = true;
	m.receiveShadow = true;
	return m;
}

/** チークの材質（ほかの家具でも使う） */
export function teakMaterial() {
	return getKit().teak;
}
