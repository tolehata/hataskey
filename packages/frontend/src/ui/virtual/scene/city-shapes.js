/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 対岸の街の形（遠景の設計 5.1・5.2）。並びは logic/city-plan.js で決まり、ここでは形にして 1 つにまとめる。
// 陸（川で割れる）・護岸と川の壁・建物（箱・円・段・斜めの頂・光の輪の塔）と屋上の機械・港（倉庫・クレーン・コンテナ）・
// 並木・街灯・アーチ橋と奥の橋。素材は city.js の 1 つだけで、頂点の属性で描き分ける：
//   aFacade（壁に沿った横 m・高さ m・窓を描かない印）、aMeta（seed・glass・edge・crown）、aEdgeU、aKind（KIND）、aStyle（窓の並び）。

import * as THREE from 'three/webgpu';
import { SEA_Y, LAND_Y, LAND_X, landFrontZ, landOutline, RIVER, riverX, ARCH, ARCH_RIB_DZ, archY, INNER_BRIDGES, cityLayout, treeRow, lampRow } from '../logic/city-plan.js';
import { createRng, between } from '../logic/rng.js';

/** aKind の値 */
export const KIND = { building: 0, land: 1, wall: 2, tree: 3, bridge: 4, crane: 5, stack: 6, shed: 7, lamp: 8 };

const unitBox = (() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; })();
const tank = new THREE.CylinderGeometry(1, 1, 1, 8, 1).translate(0, 0.5, 0);

/** 壁の座標を頂点に焼き込む。横は uv.x × 面の幅、高さは足もとからの実際の高さ（yOffset は下の段から続く階） */
function facade(g, faceWidth, isRound, yOffset = 0) {
	const n = g.attributes.position.count;
	const pos = g.attributes.position, uv = g.attributes.uv, nor = g.attributes.normal;
	const fac = new Float32Array(n * 3);
	const edge = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const roof = Math.abs(nor.getY(i)) > 0.5 ? 1 : 0;
		const fw = isRound ? faceWidth : Math.abs(nor.getX(i)) > 0.5 ? faceWidth[1] : faceWidth[0];
		fac[i * 3] = uv.getX(i) * fw;
		fac[i * 3 + 1] = pos.getY(i) + yOffset;
		fac[i * 3 + 2] = roof;
		// 円い胴には角がないので、縦の光の線は引かない（2 を足して印にする）
		edge[i] = uv.getX(i) + (isRound ? 2 : 0);
	}
	g.setAttribute('aFacade', new THREE.BufferAttribute(fac, 3));
	g.setAttribute('aEdgeU', new THREE.BufferAttribute(edge, 1));
	return g;
}

/** 窓のない物の壁の座標：横は along（なければ 0）、高さは足もとから、窓を描かない印 1 */
function plain(g, along = null) {
	const n = g.attributes.position.count;
	const pos = g.attributes.position;
	const fac = new Float32Array(n * 3);
	for (let i = 0; i < n; i++) {
		fac[i * 3] = along ? along(i) : 0;
		fac[i * 3 + 1] = pos.getY(i);
		fac[i * 3 + 2] = 1;
	}
	g.setAttribute('aFacade', new THREE.BufferAttribute(fac, 3));
	return g;
}

// 壁ごとに aMeta、aKind、aStyle の配列を作らず、建物ごとの値を結合時に一度だけ展開する。
function tag(g, kind, meta = {}) {
	if (!g.attributes.normal) g.computeVertexNormals();
	return { g, kind, meta };
}

function joinCity(parts) {
	let points = 0, faces = 0;
	for (const { g } of parts) {
		points += g.attributes.position.count;
		faces += g.index.count;
	}
	const city = new THREE.BufferGeometry();
	const field = (name, size) => {
		const data = new Float32Array(points * size);
		city.setAttribute(name, new THREE.BufferAttribute(data, size));
		return data;
	};
	const positions = field('position', 3), normals = field('normal', 3);
	const facades = field('aFacade', 3), edges = field('aEdgeU', 1);
	const metadata = field('aMeta', 4), kinds = field('aKind', 1), styles = field('aStyle', 1);
	const index = points > 65535 ? new Uint32Array(faces) : new Uint16Array(faces);
	let offset = 0, cursor = 0;
	for (const { g, kind, meta } of parts) {
		const { position, normal, aFacade, aEdgeU } = g.attributes;
		const end = offset + position.count;
		positions.set(position.array, offset * 3);
		normals.set(normal.array, offset * 3);
		facades.set(aFacade.array, offset * 3);
		if (aEdgeU) edges.set(aEdgeU.array, offset);
		const { seed = 0, glass = 0, edge = 0, crown = 0, style = 0 } = meta;
		for (let i = offset * 4; i < end * 4; i += 4) {
			metadata[i] = seed;
			metadata[i + 1] = glass;
			metadata[i + 2] = edge;
			metadata[i + 3] = crown;
		}
		if (kind) kinds.fill(kind, offset, end);
		if (style) styles.fill(style, offset, end);
		const ids = g.index.array;
		for (let i = 0; i < ids.length; i++) index[cursor++] = offset + ids[i];
		offset = end;
		g.dispose();
	}
	city.setIndex(new THREE.BufferAttribute(index, 1));
	return city;
}

/** 箱を再構築せず、読み取り専用の索引と窓割り用 UV を共有する。傾斜や回転は棟ごとに独立。 */
function boxAt(w, h, d) {
	const g = new THREE.BufferGeometry();
	const p = unitBox.attributes.position.array;
	const scaled = new Float32Array(p.length);
	for (let i = 0; i < p.length; i += 3) {
		scaled[i] = p[i] * w;
		scaled[i + 1] = p[i + 1] * h;
		scaled[i + 2] = p[i + 2] * d;
	}
	g.setAttribute('position', new THREE.BufferAttribute(scaled, 3));
	g.setAttribute('normal', unitBox.attributes.normal.clone());
	g.setAttribute('uv', unitBox.attributes.uv);
	g.setIndex(unitBox.index);
	return g;
}

// 柱間の幅を面ごとに保つ八角形の外壁。上階の後退と張り出し方向は
// 棟ごとに変え、斜めの縁を受ける小口に夕日が当たるようにする。
function foldedTower(b, out, meta) {
	const { w, d, h, seed } = b;
	const bevel = Math.min(w, d) * (0.081 + 0.176 * seed);
	const half = w * 0.5, depth = d * 0.5;
	const plan = [
		[-half + bevel, depth], [half - bevel, depth], [half, depth - bevel], [half, -depth + bevel],
		[half - bevel, -depth], [-half + bevel, -depth], [-half, -depth + bevel], [-half, depth - bevel],
	];
	const taper = 0.64 + 0.29 * Math.abs(Math.cos(seed * 31));
	const dx = (1 - taper) * half * Math.sin(seed * 24);
	const p = [], ids = [], dimensions = [], edges = [];
	for (let i = 0; i < plan.length; i++) {
		const [x, z] = plan[i], [xx, zz] = plan[(i + 1) % plan.length];
		const width = Math.hypot(xx - x, zz - z);
		const k = p.length / 3;
		p.push(x, 0, z, xx, 0, zz, xx * taper + dx, h, zz * taper, x * taper + dx, h, z * taper);
		ids.push(k, k + 1, k + 2, k, k + 2, k + 3);
		dimensions.push(0, 0, 0, width, 0, 0, width, h, 0, 0, h, 0);
		edges.push(0, 1, 1, 0);
	}
	const cap = p.length / 3;
	for (const [x, z] of plan) {
		p.push(x * taper + dx, h, z * taper);
		dimensions.push(x, h, 1);
		edges.push(0);
	}
	for (let i = 1; i < 7; i++) ids.push(cap, cap + i, cap + i + 1);
	const g = new THREE.BufferGeometry();
	g.setIndex(ids);
	g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
	g.setAttribute('aFacade', new THREE.Float32BufferAttribute(dimensions, 3));
	g.setAttribute('aEdgeU', new THREE.Float32BufferAttribute(edges, 1));
	g.translate(b.x, LAND_Y, b.z);
	out.push(tag(g, KIND.building, meta));
	return { w: w * taper * 0.804, d: d * taper * 0.804, y: h, x: dx };
}

// 張り出した展望階の上下に庇の厚みを残す。円錐台の側面に沿う座標で窓を切る。
function lantern(b, out, meta, height, radius, depth, taper = 0.87) {
	const g = new THREE.CylinderGeometry(radius * taper, radius, depth, 16, 1, true);
	g.translate(0, depth / 2, 0);
	facade(g, Math.PI * 2 * radius, true);
	g.translate(b.x, LAND_Y + height, b.z);
	out.push(tag(g, KIND.building, { ...meta, crown: 0.74, style: 2 }));
}

/** 頂を斜めに切った箱（片側の上の縁を s だけ下げる） */
function slantBox(w, h, d, s, dir) {
	const g = boxAt(w, h, d);
	const p = g.attributes.position;
	for (let i = 0; i < p.count; i++) if (p.getY(i) > h - 1e-3 && p.getX(i) * dir > 0) p.setY(i, h - s);
	g.computeVertexNormals();
	return g;
}

/** 切妻の屋根（棟は x に沿う） */
function gable(w, rise, d) {
	const g = boxAt(w, rise, d);
	const p = g.attributes.position;
	for (let i = 0; i < p.count; i++) if (p.getY(i) > rise - 1e-3) p.setZ(i, 0);
	g.computeVertexNormals();
	return g;
}

/** 2 点の間に渡した角材（xy 面の中。along は始まりからの長さ） */
function beam(x1, y1, x2, y2, z, t, s0, out) {
	const L = Math.hypot(x2 - x1, y2 - y1);
	const g = new THREE.BoxGeometry(L, t, t);
	const p = g.attributes.position;
	const along = Float32Array.from({ length: p.count }, (_, i) => s0 + p.getX(i) + L / 2);
	g.rotateZ(Math.atan2(y2 - y1, x2 - x1));
	g.translate((x1 + x2) / 2, (y1 + y2) / 2, z);
	plain(g, i => along[i]);
	out.push(tag(g, KIND.bridge));
	return L;
}

/** 折れ線に沿った縦の壁（points は外から見て左→右の順。y0〜y1） */
function wall(points, y0, y1, out) {
	const pos = [], idx = [];
	for (let i = 0; i + 1 < points.length; i++) {
		const [xa, za] = points[i], [xb, zb] = points[i + 1];
		const k = pos.length / 3;
		pos.push(xa, y0, za, xb, y0, zb, xb, y1, zb, xa, y1, za);
		idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setIndex(idx);
	g.computeVertexNormals();
	plain(g);
	out.push(tag(g, KIND.wall));
}

/** 陸の面（輪郭を三角形に分けて、LAND_Y に寝かせる） */
function land(out) {
	const shape = new THREE.Shape(landOutline().map(([x, z]) => new THREE.Vector2(x, -z)));
	const g = new THREE.ShapeGeometry(shape);
	g.rotateX(-Math.PI / 2);
	g.translate(0, LAND_Y, 0);
	plain(g);
	out.push(tag(g, KIND.land));
}

/** 護岸・岬の脇・川の両岸と奥の壁 */
function walls(out) {
	const y0 = SEA_Y - 2;
	const outline = landOutline();
	// 前の縁は輪郭のうち「奥の縁の 2 点」を除いた折れ線。川の所は岸の壁としてそのまま続く
	const edge = outline.slice(0, -2);
	wall(edge, y0, LAND_Y, out);
	// 岬の脇（右は +x を、左は −x を向く）
	wall([[LAND_X[1], landFrontZ(LAND_X[1])], [LAND_X[1], -3000]], y0, LAND_Y, out);
	wall([[LAND_X[0], -3000], [LAND_X[0], landFrontZ(LAND_X[0])]], y0, LAND_Y, out);
}

/** 建物 1 棟（屋上の機械も） */
function building(b, rng, out) {
	const meta = { seed: b.seed, glass: b.glass ? 1 : 0, edge: b.edge ? 1 : 0, style: b.style };
	const put = (g, x, y, z) => { g.translate(x, y, z); return g; };
	let roof = { w: b.w, d: b.d, y: b.h };
	if (b.kind === 'round') {
		const r = Math.min(b.w, b.d) * 0.55;
		const taper = b.layer === 'core' ? 0.723 + b.seed * 0.26 : 1;
		const g = new THREE.CylinderGeometry(r * taper, r, b.h, b.layer === 'core' ? 16 : 12, 1);
		g.translate(0, b.h / 2, 0);
		facade(g, Math.PI * 2 * r, true);
		out.push(tag(put(g, b.x, LAND_Y, b.z), KIND.building, meta));
		if (b.layer === 'core') lantern(b, out, meta, b.h - 8.4, r * taper + 2.81, 6.22, 0.924);
		roof = { w: r * taper * 1.13, d: r * taper * 1.13, y: b.h };
	} else if (b.kind === 'box' && b.layer === 'core' && b.w > 31 && b.seed < 0.72) {
		// 対岸から空の抜けが読める双塔。オフィスの高層階だけ桁で渡り、足元で基壇を共有する。
		const section = (x, y, w, h, d, face) => {
			const g = facade(boxAt(w, h, d), [w, d], false, y);
			out.push(tag(put(g, b.x + x, LAND_Y + y, b.z), KIND.building, face));
		};
		const dir = b.seed < 0.39 ? 1 : -1;
		const base = 14.4, link = Math.floor((b.h * 0.62) / 3.6) * 3.6;
		const offset = 0.262 * dir * b.w;
		section(0, 0, b.w, base, b.d, { ...meta, glass: 0, style: 1 });
		section(offset, base, 0.476 * b.w, b.h - base, b.d * 0.76, meta);
		section(-0.315 * dir * b.w, base, 0.37 * b.w, b.h * 0.84 - base, b.d * 0.93,
			{ ...meta, seed: 1 - b.seed, style: 1 });
		section(-dir * b.w * 0.053, link, b.w * 0.158, 7.2, b.d * 0.37, { ...meta, glass: 1, style: 2 });
		roof = { w: 0.476 * b.w, d: b.d * 0.76, y: b.h, x: offset };
	} else if (b.kind === 'box' && (b.layer === 'core' || (b.layer === 'mid' && b.seed > 0.668))) {
		roof = foldedTower(b, out, meta);
	} else if (b.kind === 'step') {
		const tiers = b.h > 120 ? [0.5, 0.3, 0.2] : [0.62, 0.38];
		const shrink = b.h > 120 ? 0.8 : 0.7;
		let y = 0, w = b.w, d = b.d;
		for (const f of tiers) {
			const h = b.h * f;
			const g = boxAt(w, h, d);
			facade(g, [w, d], false, y);
			out.push(tag(put(g, b.x, LAND_Y + y, b.z), KIND.building, meta));
			if (w > 19 && b.seed > 0.296) {
				const eave = facade(boxAt(w + 1.96, 2.93, d + 1.96), [w, d], false);
				out.push(tag(put(eave, b.x, LAND_Y + y + h - 2.87, b.z), KIND.building, { ...meta, crown: 0.74 }));
			}
			y += h;
			roof = { w, d, y };
			w *= shrink;
			d *= shrink;
		}
	} else if (b.kind === 'slant') {
		const s = Math.min(b.h * 0.25, b.w * 0.4);
		const g = slantBox(b.w, b.h, b.d, s, b.seed < 0.5 ? 1 : -1);
		facade(g, [b.w, b.d], false);
		out.push(tag(put(g, b.x, LAND_Y, b.z), KIND.building, meta));
		return;
	} else if (b.kind === 'spire') {
		// 高い塔：円い胴、頂に光の輪、細い先端
		const r = 15, neck = b.x < 0 ? 9.63 : b.x < 1000 ? 11.44 : 12.32;
		const body = new THREE.CylinderGeometry(neck, r, b.h, 20, 1);
		body.translate(0, b.h * 0.5, 0);
		facade(body, Math.PI * 2 * r, true);
		out.push(tag(put(body, b.x, LAND_Y, b.z), KIND.building, meta));
		lantern(b, out, meta, b.h - 14, neck + 0.124, 11.99, 16.15 / (neck + 0.124));
		if (b.x < 1000) {
			const height = b.x < 0 ? b.h * 0.52 : b.h * 0.69;
			lantern(b, out, meta, height, 17.96, 4.92);
			lantern(b, out, meta, height - 5.82, 14.01, 5.82, 1.281);
		}
		const ring = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
		ring.translate(0, 0.5, 0);
		ring.scale(r + 1.2, 7, r + 1.2);
		facade(ring, Math.PI * 2 * r, true);
		out.push(tag(put(ring, b.x, LAND_Y + b.h - 2, b.z), KIND.building, { ...meta, crown: 1 }));
		const cone = new THREE.CylinderGeometry(1.89, 16.23, 13.11, 16);
		cone.translate(0, 11.445, 0);
		facade(cone, Math.PI * 2 * r, true);
		out.push(tag(put(cone, b.x, LAND_Y + b.h, b.z), KIND.building, { ...meta, crown: 0.5 }));
		const mast = new THREE.CylinderGeometry(0.6, 1, 1, 6);
		mast.translate(0, 0.5, 0);
		mast.scale(1, 34, 1);
		facade(mast, 4, true);
		out.push(tag(put(mast, b.x, LAND_Y + b.h + 18, b.z), KIND.building, { ...meta, crown: 0.25 }));
		return;
	} else {
		const g = boxAt(b.w, b.h, b.d);
		facade(g, [b.w, b.d], false);
		out.push(tag(put(g, b.x, LAND_Y, b.z), KIND.building, meta));
	}
	// 屋上：機械の箱・給水塔（低い建物と中くらいの建物）、アンテナ（高層）
	if (b.h < 20) return;
	const onRoof = (g, w, d) => put(g, b.x + (roof.x ?? 0) + between(rng, -0.35, 0.35) * Math.max(0, roof.w - w), LAND_Y + roof.y, b.z + between(rng, -0.35, 0.35) * Math.max(0, roof.d - d));
	const boxes = 1 + Math.floor(rng() * 3);
	for (let i = 0; i < boxes; i++) {
		const w = between(rng, 2, 6), h = between(rng, 2, 4), d = between(rng, 2, 6);
		out.push(tag(plain(onRoof(boxAt(w, h, d), w, d)), KIND.building, { seed: b.seed }));
	}
	if ((b.layer === 'low' || b.layer === 'mid') && rng() < 0.3) {
		const t = tank.clone();
		t.scale(2.2, 3.5, 2.2);
		out.push(tag(plain(onRoof(t, 4.4, 4.4)), KIND.building, { seed: b.seed }));
	}
	if (b.layer === 'core' && rng() < 0.5) {
		// 高さはアンテナ自身の根元から測り、塔の頂のマスト（34 m）と同じ尺に揃える（頂の赤い灯りを同じ式で先端だけに灯す）
		const ah = between(rng, 12, 25);
		const a = plain(boxAt(1, ah, 1));
		const fy = a.attributes.aFacade;
		for (let i = 0; i < fy.count; i++) fy.setY(i, (fy.getY(i) / ah) * 34);
		out.push(tag(put(a, b.x + (roof.x ?? 0), LAND_Y + roof.y, b.z), KIND.building, { seed: b.seed, crown: 0.25 }));
	}
}

/** 港の物：倉庫・クレーン・コンテナの山 */
function portPiece(b, out) {
	// 足もとからの高さ（aFacade.y）を先に記してから置く（置いてから記すと陸の高さ −56 m がずれて、クレーンの頂の赤い灯りが点かない）
	const at = g => { g.translate(b.x, LAND_Y, b.z); return g; };
	if (b.kind === 'shed') {
		out.push(tag(at(plain(boxAt(b.w, b.h, b.d))), KIND.shed, { seed: b.seed }));
		const roof = gable(b.w, 4, b.d);
		roof.translate(0, b.h, 0);
		out.push(tag(at(plain(roof)), KIND.shed, { seed: b.seed }));
	} else if (b.kind === 'stack') {
		out.push(tag(at(plain(boxAt(b.w, b.h, b.d))), KIND.stack, { seed: b.seed }));
	} else {
		// ガントリークレーン：脚 4 本、海の上へ張り出す腕、腕の上の機械室
		const legH = b.h - 6;
		for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
			const g = boxAt(1.6, legH, 1.6);
			g.translate(sx * b.w * 0.3, 0, sz * b.d / 2);
			out.push(tag(at(plain(g)), KIND.crane, { seed: b.seed }));
		}
		const arm = boxAt(4, 4, b.d + 10 + 45);
		arm.translate(0, legH, (45 - 10) / 2);
		out.push(tag(at(plain(arm)), KIND.crane, { seed: b.seed }));
		const house = boxAt(8, 5, 8);
		house.translate(0, legH + 4, -b.d / 2 - 2);
		out.push(tag(at(plain(house)), KIND.crane, { seed: b.seed }));
	}
}

/** 河口のアーチ橋と、奥の平らな橋 2 本 */
function bridges(out) {
	const xc = (ARCH.x0 + ARCH.x1) / 2, half = (ARCH.x1 - ARCH.x0) / 2;
	const deckT = 2.5;
	// 桁（両岸に 10 m ずつ掛かる）と、両側の取り付けの坂（60 m で陸の高さから桁の高さへ）
	const deck = boxAt(ARCH.x1 - ARCH.x0 + 20, deckT, 20);
	deck.translate(xc, ARCH.deckY - deckT, ARCH.z);
	out.push(tag(plain(deck), KIND.bridge));
	for (const side of [-1, 1]) {
		const g = boxAt(60, ARCH.deckY - LAND_Y, 20);
		const p = g.attributes.position;
		// 外側の上の縁を陸の高さまで下げる
		for (let i = 0; i < p.count; i++) if (p.getY(i) > 1e-3 && p.getX(i) * side > 0) p.setY(i, 0.3);
		g.computeVertexNormals();
		g.translate(side > 0 ? ARCH.x1 + 10 + 30 : ARCH.x0 - 10 - 30, LAND_Y, ARCH.z);
		out.push(tag(plain(g), KIND.bridge));
	}
	// アーチ 2 本（放物線を 16 区切りの角材で）と吊り材
	for (const dz of [-ARCH_RIB_DZ, ARCH_RIB_DZ]) {
		const z = ARCH.z + dz;
		const y = archY;
		let s = 0;
		const N = 16;
		for (let i = 0; i < N; i++) {
			const xa = ARCH.x0 + (2 * half * i) / N, xb = ARCH.x0 + (2 * half * (i + 1)) / N;
			s += beam(xa, y(xa), xb, y(xb), z, 1.6, s, out);
		}
		for (let x = ARCH.x0 + 10; x < ARCH.x1 - 5; x += 10) {
			const g = boxAt(0.4, y(x) - ARCH.deckY, 0.4);
			g.translate(x, ARCH.deckY, z);
			out.push(tag(plain(g), KIND.bridge));
		}
	}
	// 奥の平らな橋
	for (const z of INNER_BRIDGES) {
		const cx = riverX(z);
		const g = boxAt(2 * RIVER.half + 10, 2, 18);
		g.translate(cx, LAND_Y - 1.5, z);
		out.push(tag(plain(g), KIND.bridge));
	}
}

/** 街の形をすべて組んで 1 つにまとめる。ms は組むのにかかった時間 */
export function buildCityGeometry() {
	const t0 = performance.now();
	const out = [];
	const rng = createRng(77);
	land(out);
	walls(out);
	for (const b of cityLayout()) {
		if (b.layer === 'port') portPiece(b, out);
		else building(b, rng, out);
	}
	const crown = new THREE.SphereGeometry(1, 5, 3);
	for (const t of treeRow()) {
		const g = crown.clone();
		g.scale(t.r, t.h / 2, t.r);
		g.translate(t.x, LAND_Y + t.h / 2 + 1, t.z);
		plain(g);
		out.push(tag(g, KIND.tree, { seed: t.seed }));
	}
	for (const l of lampRow()) {
		const g = boxAt(0.4, 6, 0.4);
		g.translate(l.x, LAND_Y, l.z);
		plain(g);
		out.push(tag(g, KIND.lamp));
	}
	bridges(out);
	// 建物と港の物の足もとの高さ（aFacade.y）は物ごとのローカルな値のまま（並木と街灯は置いてから記すが、高さは使わない）。まとめる
	const geometry = joinCity(out);
	return { geometry, ms: performance.now() - t0 };
}
