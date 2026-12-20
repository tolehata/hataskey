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
import { Fn, vec3, float, mix, smoothstep, color, texture, attribute, positionWorld, normalWorld, cameraPosition, normalize, positionLocal, uv, fract, step, max, length, vec2, sin, abs, fwidth } from 'three/tsl';
import { mergeStatic } from './merge-static.js';
import { surfaceField } from './surface-field.js';

let kit = null;

function makeTeak() {
	const m = new THREE.MeshStandardNodeMaterial();
	const p = positionLocal;
	const grain = texture(surfaceField(), vec2(p.y.add(p.x.mul(0.71)).mul(2.2), p.z.mul(0.32).sub(p.x.mul(0.26))));
	const vein = sin(p.y.add(p.x.mul(0.71)).mul(417).add(grain.r.mul(13.7)).add(grain.g.mul(3.66))).mul(0.067);
	const tone = grain.r.mul(0.49).add(grain.g.mul(0.31)).add(grain.b.mul(0.1)).add(vein).add(0.049);
	m.colorNode = mix(color('#422012'), color('#ad7344'), tone);
	m.roughnessNode = grain.g.mul(0.26).add(0.287);
	// 肘掛けの上面は磨かれ、弧に沿って淡い蜂蜜色の照りが走る。
	const top = smoothstep(0.6, 0.96, normalWorld.y);
	const eye = normalize(cameraPosition.sub(positionWorld));
	const polish = float(1).sub(smoothstep(0.19, 0.71, abs(eye.dot(normalWorld))));
	m.emissiveNode = vec3(0.072, 0.038, 0.017).mul(polish).mul(top).mul(grain.r.mul(0.7).add(0.37));
	return m;
}

function makeFabric() {
	const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
	const p = positionLocal;
	const yarn = texture(surfaceField(), vec2(p.x.add(p.y.mul(0.41)), p.z.sub(p.y.mul(0.84))).mul(1.85));
	const dye = attribute('aFabric', 'vec4');
	const fuzz = attribute('aNap', 'vec4');
	const view = normalize(cameraPosition.sub(positionWorld));
	const silk = float(1).sub(smoothstep(0.0, 0.74, normalWorld.dot(view).abs()));
	// 綾織りの太い糸は近距離だけ描く。シワと縁の影は整形時に焼き込む。
	const thread = p.x.add(p.y.mul(0.734)).sub(p.z.mul(0.497)).mul(1437);
	const weave = sin(thread.add(yarn.r.mul(3.41))).mul(float(1).sub(smoothstep(1.45, 3.12, fwidth(thread))));
	const fiber = yarn.g.mul(0.228).add(yarn.b.mul(0.28)).add(0.738).add(weave.mul(0.066));
	const surface = fiber.mul(dye.a).mul(fuzz.a);
	m.colorNode = mix(dye.rgb, fuzz.rgb, silk.mul(0.103)).mul(surface);
	// 空に向く繊維の青い縁と、床から下側へ回り込む火の色。
	const edge = normalWorld.y.mul(0.5).add(0.5);
	const fill = mix(vec3(0.071, 0.032, 0.012), vec3(0.059, 0.069, 0.102), edge);
	m.emissiveNode = fuzz.rgb.mul(fill.add(silk.mul(0.076))).mul(surface);
	m.roughnessNode = yarn.g.mul(0.167).add(0.766);
	return m;
}

// 仕立ての違いは頂点色で残す。肌触りの違う座・背・縁・小さな枕を一度で描ける。
function upholstered(g, [hex, sheen]) {
	for (const [key, tint] of [['aFabric', hex], ['aNap', sheen]]) {
		const c = new THREE.Color(tint);
		const bytes = new Uint8Array(g.attributes.position.count * 4);
		for (let i = 0; i < bytes.length; i += 4) {
			bytes[i] = Math.round(c.r * 255);
			bytes[i + 1] = Math.round(c.g * 255);
			bytes[i + 2] = Math.round(c.b * 255);
			bytes[i + 3] = key === 'aNap' ? g.attributes.crease?.getX(i/4) ?? 255 : 255;
		}
		g.setAttribute(key, new THREE.BufferAttribute(bytes, 4, true));
	}
	g.deleteAttribute('crease');
	return new THREE.Mesh(g, getKit().cloth);
}

function makePlaid() {
	const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.95, sheen: 0.52, sheenRoughness: 0.6, sheenColor: new THREE.Color('#fff1dd'), side: THREE.DoubleSide });
	m.colorNode = Fn(() => {
		const u = uv();
		const sx = fract(u.x.mul(5));
		const sy = fract(u.y.mul(9));
		const wide = max(step(sx, 0.16), step(sy, 0.12));
		const thin = max(step(0.52, sx).mul(step(sx, 0.56)), step(0.6, sy).mul(step(sy, 0.63)));
		const c = mix(color('#e9dfcb'), color('#b4552d'), wide.mul(0.85)).toVar();
		c.assign(mix(c, color('#2f2a28'), thin));
		const knit = texture(surfaceField(), u.mul(vec2(1.1, 2.7)));
		const hem = smoothstep(0.007, 0.011, u.y).mul(float(1).sub(smoothstep(0.016, 0.023, u.y)));
		return mix(c, color('#edbb83'), hem).mul(knit.g.mul(0.23).add(knit.b.mul(0.13)).add(0.8));
	})();
	return m;
}

function getKit() {
	if (kit) return kit;
	const contact = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	contact.colorNode = vec3(0, 0, 0);
	contact.opacityNode = Fn(() => {
		const d = length(uv().sub(0.5).mul(2));
		const feet = length(vec2(uv().x.sub(0.5).abs().sub(0.36), uv().y.sub(0.467).abs().sub(0.347)));
		return float(1).sub(smoothstep(0.18, 1, d)).mul(0.48).add(float(1).sub(smoothstep(0.01, 0.125, feet)).mul(0.54));
	})();
	kit = {
		teak: makeTeak(),
		cloth: makeFabric(),
		linen: ['#d8ccb6', '#fff6e6'],
		piping: ['#a89a84', '#efe3cf'],
		pillows: [['#c4793e', '#ffd2a2'], ['#46685f', '#bfe3d6'], ['#8c3f35', '#ffc0b0'], ['#d6b45a', '#fff0b8']],
		plaid: makePlaid(),
		contact,
	};
	return kit;
}

/** 縁まで均等に下地を分割して、中央のふくらみと縫い目に集まる細い皺を作る。 */
function pillow(w, h, d, bulge, r = Math.min(w, h, d) * 0.35) {
	const upright = w < h;
	let g = new THREE.BoxGeometry(2, 2, 2, upright ? 4 : 12, upright ? 12 : 4, d > 1 ? 16 : 12);
	g.deleteAttribute('uv');
	g.deleteAttribute('normal');
	g = mergeVertices(g, 1e-4);
	const p = g.attributes.position;
	const shade = new Uint8Array(p.count);
	const limit = (a, b) => Math.max(-b + r, Math.min(b - r, a));
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i) * w / 2;
		const y = p.getY(i) * h / 2;
		const z = p.getZ(i) * d / 2;
		const cx = limit(x, w / 2), cy = limit(y, h / 2), cz = limit(z, d / 2);
		const k = r / Math.hypot(x - cx, y - cy, z - cz);
		const u = upright ? p.getY(i) : p.getX(i);
		const v = p.getZ(i);
		const t = upright ? p.getX(i) : p.getY(i);
		const puff = (1 - u * u) * (1 - v * v);
		const tuck = Math.sin(18 * u + 3 * v) * Math.cos(14 * v - u * 5);
		// 縁で生地が縫い絞られて短い襞が入る。中央には左右非対称の張りを残す。
		const edge = Math.min(1 - Math.abs(u), 1 - Math.abs(v));
		const crease = Math.exp(-edge * 7.1);
		const fold = Math.max(0, Math.cos(14.3*u + 18.4*v + Math.sin(9*u - 3*v)))**4 * crease;
		const offset = t * (bulge * puff * (1 + 0.17*u - 0.089*v) + 0.0058 * tuck * Math.sin(Math.PI * Math.sqrt(puff)) - 0.0083 * fold);
		const underside = upright ? 1 - 0.35 * Math.max(0, -u)**4 : 1 - 0.26 * Math.max(0, -t);
		shade[i] = Math.round(255 * underside * (0.968 - 0.11 * crease - 0.19 * fold + 0.03 * tuck));
		p.setXYZ(i, cx + (x - cx) * k + (upright ? offset : 0), cy + (y - cy) * k + (upright ? 0 : offset), cz + (z - cz) * k);
	}
	g.setAttribute('crease', new THREE.BufferAttribute(shade, 1));
	g.computeVertexNormals();
	return g;
}

/** クッションの縁を回るパイピング（細い管） */
function piping(w, d, r, y, radius = 0.007) {
	const s = new THREE.Shape();
	const hw = w / 2 - 0.014;
	const hd = d / 2 - 0.014;
	s.moveTo(-hw + r, -hd);
	s.lineTo(hw - r, -hd);
	s.quadraticCurveTo(hw, -hd, hw, -hd + r);
	s.lineTo(hw, hd - r);
	s.quadraticCurveTo(hw, hd, hw - r, hd);
	s.lineTo(-hw + r, hd);
	s.quadraticCurveTo(-hw, hd, -hw, hd - r);
	s.lineTo(-hw, -hd + r);
	s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
	// 直線は両端だけ、角は細かく。折り返しをまたいで法線をつなぐ。
	const pts = s.getPoints(5).slice(0, -1);
	const n = pts.length;
	const positions = [], normals = [], indices = [];
	const a = new THREE.Vector2(), b = new THREE.Vector2();
	for (let i = 0; i < n; i++) {
		const point = pts[i], next = (i + 1) % n;
		a.subVectors(point, pts[(i + n - 1) % n]).normalize();
		b.subVectors(pts[next], point).normalize();
		a.add(b).normalize();
		for (let j = 0; j < 4; j++) {
			const theta = j * Math.PI / 2;
			const nx = a.y * Math.cos(theta), ny = Math.sin(theta), nz = -a.x * Math.cos(theta);
			positions.push(point.x + nx * radius, y + ny * radius, point.y + nz * radius);
			normals.push(nx, ny, nz);
			const u = i * 4 + j, v = next * 4 + j;
			const p = i * 4 + (j + 1) % 4, q = next * 4 + (j + 1) % 4;
			indices.push(u, p, v, v, p, q);
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
	geometry.setIndex(indices);
	return geometry;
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
	return new THREE.ExtrudeGeometry(s, { steps: 28, bevelEnabled: false, extrudePath: path, curveSegments: 2 });
}

function rod(from, to, w, h) {
	const len = from.distanceTo(to);
	const g = h < 0.018 ? new THREE.BoxGeometry(w, h, len) : new RoundedBoxGeometry(w, h, len, 1, Math.min(w, h) * 0.3);
	g.deleteAttribute('uv');
	const m = new THREE.Matrix4().lookAt(from, to, new THREE.Vector3(0, 1, 0));
	g.applyMatrix4(m);
	g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
	return g;
}

// どの席でも同じ 2 種類の木枠。素材と同様に形も使い回す。
const frames = new Map();
function woodFrame(lowBack, backTop, backLean) {
	if (frames.has(lowBack)) return frames.get(lowBack);

	const wood = [sideFrame(-0.36, lowBack), sideFrame(0.36, lowBack)];
	const V = (x, y, z) => new THREE.Vector3(x, y, z);
	wood.push(rod(V(-0.36, 0.27, -0.31), V(0.36, 0.27, -0.31), 0.04, 0.05));
	wood.push(rod(V(-0.36, 0.25, 0.33), V(0.36, 0.25, 0.33), 0.04, 0.05));
	for (let i = 0; i < 6; i++) {
		const x = -0.27 + i * 0.108;
		wood.push(rod(V(x, 0.29, -0.3), V(x, 0.275, 0.32), 0.07, 0.016));
	}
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
	const frame = mergeVertices(woodGeo, 1e-5);
	frames.set(lowBack, frame);
	return frame;
}

/**
 * ラウンジチェアを 1 脚作る。前は −z、背は +z。
 * fabric を渡すと、クッションの張り地をその色にする（マスコット専用の椅子など）
 * @param {{ lowBack?: boolean, pillow?: number, blanket?: boolean, fabric?: { hex: string, sheen: string, pipe: string, pipeSheen: string } }} opts
 * @returns {{ group: THREE.Group, body: THREE.Group, seatTop: THREE.Vector3, setGrow(t: number): void, setSeated(amount: number): void }}
 */
export function makeChair(opts = {}) {
	const k = getKit();
	const linen = opts.fabric ? [opts.fabric.hex, opts.fabric.sheen] : k.linen;
	const pipingColor = opts.fabric ? [opts.fabric.pipe, opts.fabric.pipeSheen] : k.piping;
	const lowBack = !!opts.lowBack;
	const group = new THREE.Group();
	const body = new THREE.Group();
	group.add(body);

	const backTop = lowBack ? 0.62 : 0.94;
	const backLean = lowBack ? 0.42 : 0.55;
	const frame = new THREE.Mesh(woodFrame(lowBack, backTop, backLean), k.teak);
	body.add(frame);

	// クッション（座と背）
	const seat = upholstered(pillow(0.66, 0.11, 0.66, 0.025), linen);
	seat.position.set(0, 0.355, 0.0);
	body.add(seat);
	const seatPipe = upholstered(mergeGeometries([piping(0.66, 0.66, 0.06, 0.05), piping(0.66, 0.66, 0.06, -0.05)]), pipingColor);
	seatPipe.position.copy(seat.position);
	body.add(seatPipe);

	const backH = lowBack ? 0.26 : 0.5;
	const backPivot = new THREE.Group();
	backPivot.position.set(0, 0.42, 0.33);
	// 背の枠と同じだけ後ろ（+z）へ倒す。x 軸まわりは正の角で、上ほど +z へ傾く
	backPivot.rotation.x = Math.atan2(backLean - 0.32, backTop - 0.27);
	body.add(backPivot);
	const back = upholstered(pillow(0.62, 0.11, backH, 0.022), linen);
	back.rotation.x = Math.PI / 2;
	back.position.set(0, backH / 2 + 0.02, -0.02);
	backPivot.add(back);
	const backPipe = upholstered(mergeGeometries([piping(0.62, backH, 0.05, 0.05), piping(0.62, backH, 0.05, -0.05)]), pipingColor);
	backPipe.rotation.copy(back.rotation);
	backPipe.position.copy(back.position);
	backPivot.add(backPipe);

	// 小さな枕
	if (opts.pillow != null) {
		const pl = upholstered(pillow(0.36, 0.09, 0.26, 0.04, 0.03), k.pillows[opts.pillow % k.pillows.length]);
		// 背のクッションにもたれる（上ほど後ろへ）
		pl.rotation.set(-(Math.PI / 2 - 0.4), 0.18, 0.05);
		pl.position.set(0.1, 0.53, 0.235);
		body.add(pl);
	}

	// ひじ掛けに掛けたブランケット（座の端からひじ掛けを越えて外へ垂れる）
	if (opts.blanket) {
		const g = new THREE.PlaneGeometry(1, 1, 20, 27);
		const p = g.attributes.position;
		for (let i = 0; i < p.count; i++) {
			const u = p.getX(i) + 0.5; // 幅（前後）
			const v = p.getY(i) + 0.5; // 掛かる向き
			let x;
			let y;
			if (v < 0.42) {
				const t = v / 0.42;
				x = -0.13 + t * 0.46;
				y = 0.437 + t ** 2.4 * 0.169;
			} else if (v < 0.56) {
				const angle = (v - 0.42) / 0.14 * Math.PI * 0.72;
				x = 0.33 + 0.061 * (1 - Math.cos(angle));
				y = 0.606 + 0.033 * Math.sin(angle);
			} else {
				const t = (v - 0.56) / 0.44;
				x = 0.43 - 0.019 * Math.sin(2 * t);
				y = 0.631 - t * (0.415 + u * 0.047);
			}
			const fold = (Math.sin(18 * u + 2 * v) + 0.42 * Math.sin(29 * u - 4.1 * v)) * 0.011;
			const drop = Math.max(0, (v - 0.56) / 0.44);
			const gather = Math.sin(22*u - 3.8*drop + Math.sin(u*11)) * drop * 0.012;
			const sag = drop * drop * (0.041 * Math.sin(4.5*u) + 0.019 * Math.cos(12*u));
			p.setXYZ(i, x + fold * v + gather, y + fold * (1 - v) + Math.cos(10 * u) * 0.004 - sag,
				-0.24 + u * 0.46 + Math.sin(v * 5) * 0.018 + drop * 0.043 * (u - 0.5));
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

	// 伸び縮みは body に残してまとめる。着席時は座の布の上だけに、柔らかい接地影が落ちる。
	mergeStatic(body);
	const { position: p, aFabric: fabric, aNap: nap } = body.getObjectByProperty('material', k.cloth).geometry.attributes;
	const contact = [];
	for (let i = 0; i < p.count; i++) {
		const dx = p.getX(i), dz = p.getZ(i) - 0.02;
		const weight = 1 - THREE.MathUtils.smoothstep(dx * dx + dz * dz, 0.002, 0.055);
		const fold = Math.exp(-((p.getY(i) - 0.423)**2 + (dz - 0.262)**2)*146);
		const pillow = opts.pillow == null ? 0 : Math.exp(-((dx - 0.094)**2*29 + (dz - 0.197)**2*79 + (p.getY(i) - 0.409)**2*221));
		nap.setW(i, nap.getW(i) * (1 - 0.41*fold - 0.43*pillow));
		if (p.getY(i) > 0.38 && p.getY(i) < 0.45 && weight > 0) contact.push({ i, weight });
	}
	let seated = 0;

	return {
		group,
		/** 伸び縮みする本体（椅子に載せるものは、ここに足すと一緒に伸びる） */
		body,
		/** アイコンを置く座面の上（椅子の中の位置） */
		seatTop: new THREE.Vector3(0, 0.47, 0.02),
		setSeated(amount) {
			if (amount === seated) return;
			seated = amount;
			for (const { i, weight } of contact) fabric.setW(i, 1 - 0.53 * weight * amount);
			fabric.needsUpdate = true;
		},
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
	const m = upholstered(pillow(w, h, d, bulge, Math.min(w, h, d) * 0.4), mat);
	m.castShadow = true;
	m.receiveShadow = true;
	return m;
}

/** チークの材質（ほかの家具でも使う） */
export function teakMaterial() {
	return getKit().teak;
}
