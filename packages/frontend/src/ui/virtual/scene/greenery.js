/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 床に置く植物。バルコニーを緑で満たし、スカスカに見えないようにする（真ん中の、火の向こうの海は空けておく）。
//   手すりの前のプランター（冬の穂の草・ローズマリー・シクラメン・ビオラ・手前へこぼれるアイビー）
//   左の壁ぎわ：大きなモンステラ（葉の切れ込みと穴）と、小鉢を並べたチークのはしご棚（多肉・グリーンネックレス・小さなポトス）
//   左の奥：籐のかごに入れたケンチャヤシ。右の奥：ストレリチア（極楽鳥花）とサンスベリア。サイドテーブルにはスイカペペロミア
// 葉は置き場所ごとにまとめ、頂点ごとに「揺れの支点・支点からの長さ・しなりやすさ」を持たせて、風で揺らす。
// 鉢は動かないので、別の1つの形にまとめる。

import * as THREE from 'three/webgpu';
import { Fn, If, uniform, vec3, float, mix, sin, cos, time, attribute, positionLocal, positionWorld, smoothstep, fract, uv, step, color, abs, texture, normalWorld, vec2, clamp, length, max, min, floor, hash, select, frontFacing, atan } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withIndex } from './geometry-index.js';
import { createRng, between } from '../logic/rng.js';
import { surfaceField } from './surface-field.js';
import { teakMaterial } from './chair.js';

// 葉の種類（色・艶・切れ込みの出し分けに使う）
const K = { stem: 0, monstera: 1, grass: 2, needle: 3, ivy: 4, snake: 5, palm: 6, succulent: 7, pearl: 8, round: 9, strelitzia: 10, cyclamenLeaf: 11, cyclamen: 12, violaLeaf: 13, viola: 14 };
// 鉢の種類
const P = { ceramic: 0, terracotta: 1, basket: 2, cement: 3, soil: 4 };

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);
const _m = new THREE.Matrix4();

/** 形を置く。形の +y を dir へ、+z（葉の表）をなるべく face へ向けて、at へ動かす */
function orient(g, at, dir, face, roll = 0) {
	const Y = dir.clone().normalize();
	let X = new THREE.Vector3().crossVectors(Y, face);
	if (X.lengthSq() < 1e-6) X = new THREE.Vector3().crossVectors(Y, V3(1, 0, 0));
	X.normalize();
	const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
	if (roll) {
		X.applyAxisAngle(Y, roll);
		Z.applyAxisAngle(Y, roll);
	}
	_m.makeBasis(X, Y, Z).setPosition(at);
	return g.applyMatrix4(_m);
}

/**
 * 葉の網目。+y が付け根から先、+z が表。uv は x が真ん中の筋からの左右（-1〜1）、y が付け根から先（0〜1）。
 * 小さな葉は中央の筋から両縁まで一直線。幅の途中の分割は、切れ込みを施す大きな葉などに使う。
 * width(v) は半分の幅、notch は付け根のハート形のくぼみ、fold は筋に沿った谷折り、curl は先の反り
 */
function leafGrid({ L, width, rows = 8, cols = 2, notch = 0, fold = 0.2, curl = 0 }) {
	const pos = [];
	const uvs = [];
	for (let i = 0; i <= rows; i++) {
		const v = i / rows;
		const w = width(v);
		for (let j = 0; j <= cols; j++) {
			const u = (j / cols) * 2 - 1;
			const au = Math.abs(u);
			pos.push(u * w, v * L - notch * L * au * (1 - v) ** 3, -au * w * fold - curl * L * v * v);
			uvs.push(u, v);
		}
	}
	const idx = [];
	for (let i = 0; i < rows; i++) {
		for (let j = 0; j < cols; j++) {
			const a = i * (cols + 1) + j;
			const b = a + cols + 1;
			idx.push(a, b, a + 1, a + 1, b, b + 1);
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	g.setIndex(idx);
	g.computeVertexNormals();
	return g;
}

/** 細い管（茎・葉柄・葉軸） */
const tube = (pts, r, segs = 10, radial = 4) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segs, r, radial, false);

/** 揺れと色分けの印を付け、まとめられる形にそろえる。index は外さない（plants.js の onlyKeep と同じ。2026-12-10） */
function stamp(g, { base, phase, stiff, kind, seed }) {
	const ng = withIndex(g);
	for (const name of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(name)) ng.deleteAttribute(name);
	const n = ng.attributes.position.count;
	if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
	const b = new Float32Array(n * 3);
	for (let i = 0; i < n; i++) b.set([base.x, base.y, base.z], i * 3);
	ng.setAttribute('aBase', new THREE.BufferAttribute(b, 3));
	ng.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(n).fill(phase), 1));
	ng.setAttribute('aStiff', new THREE.BufferAttribute(new Float32Array(n).fill(stiff), 1));
	ng.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
	ng.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n).fill(seed), 1));
	return ng;
}

/** 鉢の印（色と種類） */
function potStamp(g, col, type) {
	const ng = withIndex(g);
	for (const name of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(name)) ng.deleteAttribute(name);
	const n = ng.attributes.position.count;
	if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
	const c = new THREE.Color(col);
	const arr = new Float32Array(n * 3);
	for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
	ng.setAttribute('aPotCol', new THREE.BufferAttribute(arr, 3));
	ng.setAttribute('aPotType', new THREE.BufferAttribute(new Float32Array(n).fill(type), 1));
	return ng;
}

/** 回転体の鉢。profile は [半径, 高さ] の並び（外側を下から上、縁で折り返して内側へ） */
function lathePot(profile, at, segs = 28) {
	const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs);
	g.translate(at.x, at.y, at.z);
	return g;
}
const soilDisc = (r, at) => {
	const g = new THREE.CircleGeometry(r, 20);
	g.rotateX(-Math.PI / 2);
	g.translate(at.x, at.y, at.z);
	return g;
};

export function createGreenery(scene, quality, visibility = null) {
	const rng = createRng(20261203);
	const dense = quality.particles < 0.5 ? 0.55 : quality.particles < 0.8 ? 0.8 : 1;
	const leaves = [];
	const pots = [];
	const add = (g, o) => leaves.push(stamp(g, o));

	// ── 手すりの前のプランター（左右2つ。真ん中は空けて、火の向こうの海を見せる） ──
	const PLANTER_Z = -1.92;
	const PLANTER_H = 0.42;
	const planters = [[-3.82, -1.3], [1.3, 2.98]];
	for (const [x0, x1] of planters) {
		const w = x1 - x0;
		const cx = (x0 + x1) / 2;
		const box = new RoundedBoxGeometry(w, PLANTER_H, 0.36, 3, 0.03);
		box.translate(cx, PLANTER_H / 2, PLANTER_Z);
		pots.push(potStamp(box, '#69655e', P.cement));
		const soil = new THREE.PlaneGeometry(w - 0.06, 0.3);
		soil.rotateX(-Math.PI / 2);
		soil.translate(cx, PLANTER_H - 0.03, PLANTER_Z);
		pots.push(potStamp(soil, '#3a2a1e', P.soil));
		const soilY = PLANTER_H - 0.03;

		// 奥の列（手すり側）：冬の穂の草とローズマリーを交互に。手前の列：シクラメンとビオラ（冬の寄せ植え）
		const slots = Math.max(2, Math.round(w / 0.4));
		for (let s = 0; s < slots; s++) {
			const x = x0 + (w * (s + 0.5)) / slots + between(rng, -0.04, 0.04);
			const zb = PLANTER_Z - 0.07 + between(rng, -0.02, 0.02);
			if (s % 2 === 0) grassClump(V3(x, soilY, zb), between(rng, 0.55, 0.85));
			else rosemary(V3(x, soilY, zb));
		}
		const fronts = Math.max(2, Math.round(w / 0.27));
		for (let s = 0; s < fronts; s++) {
			const x = x0 + (w * (s + 0.5)) / fronts + between(rng, -0.03, 0.03);
			const zf = PLANTER_Z + 0.08 + between(rng, -0.015, 0.015);
			if (s % 2 === 0) cyclamen(V3(x, soilY, zf), [0.08, 0.5, 0.92][s % 3]);
			else viola(V3(x, soilY, zf), rng());
		}
		// アイビー：手前（見る人の側）の縁からこぼれて垂れる
		const strands = Math.round(w / 0.28);
		for (let s = 0; s < strands; s++) {
			const x = x0 + 0.1 + (w - 0.2) * ((s + rng() * 0.6) / strands);
			ivyStrand(V3(x, soilY, PLANTER_Z + 0.12), between(rng, 0.25, 0.48));
		}
	}

	// ── 左の壁ぎわ：モンステラ ──
	{
		const at = V3(-3.5, 0, 0.55);
		pots.push(potStamp(lathePot([[0.17, 0], [0.2, 0.04], [0.23, 0.3], [0.235, 0.42], [0.22, 0.43], [0.215, 0.4], [0, 0.4]], at), '#e7e1d4', P.ceramic));
		pots.push(potStamp(soilDisc(0.21, V3(at.x, 0.39, at.z)), '#33251a', P.soil));
		monstera(V3(at.x, 0.39, at.z));
	}

	// ── 左の壁ぎわ：チークのはしご棚と小鉢 ──
	const ladderParts = [];
	{
		const z0 = 1.35;
		const z1 = 2.05;
		const xWall = -4.0;
		const lean = 0.3;
		for (const z of [z0, z1]) {
			const rail = new THREE.BoxGeometry(0.035, 1.5, 0.045);
			rail.rotateZ(-Math.atan2(lean, 1.5));
			rail.translate(xWall + 0.06 + lean / 2, 0.75, z);
			ladderParts.push(rail);
		}
		const shelves = [[0.32, 0.36], [0.75, 0.27], [1.15, 0.18]];
		for (const [y, d] of shelves) {
			const x = xWall + 0.06 + lean * (1 - y / 1.5) - d / 2 + 0.02;
			const sh = new THREE.BoxGeometry(d, 0.022, z1 - z0 + 0.06);
			sh.translate(x + d / 2 - 0.02, y, (z0 + z1) / 2);
			ladderParts.push(sh);
		}
		// 棚ごとの小鉢
		const smallPot = (x, y, z, r, h, col, type) => {
			pots.push(potStamp(lathePot([[r * 0.78, 0], [r, h * 0.85], [r * 1.06, h], [r * 0.98, h], [0, h * 0.92]], V3(x, y, z), 18), col, type));
			return V3(x, y + h * 0.92, z);
		};
		const x1 = xWall + 0.06 + lean * (1 - 0.32 / 1.5) - 0.36 / 2 + 0.02 + 0.16;
		const x2 = xWall + 0.06 + lean * (1 - 0.75 / 1.5) - 0.27 / 2 + 0.02 + 0.12;
		const x3 = xWall + 0.06 + lean * (1 - 1.15 / 1.5) - 0.18 / 2 + 0.02 + 0.08;
		succulent(smallPot(x1, 0.331, 1.5, 0.07, 0.09, '#b5653f', P.terracotta), 0.9);
		pearls(smallPot(x1, 0.331, 1.9, 0.075, 0.1, '#e9e5dc', P.ceramic));
		smallPothos(smallPot(x2, 0.761, 1.62, 0.065, 0.1, '#9cab8f', P.ceramic));
		succulent(smallPot(x2, 0.761, 1.88, 0.055, 0.07, '#c77a52', P.terracotta), 0.7);
		pearls(smallPot(x3, 1.161, 1.7, 0.055, 0.08, '#b5653f', P.terracotta));
	}

	// ── 左の奥：籐のかごのケンチャヤシ ──
	{
		const at = V3(-3.45, 0, 3.55);
		pots.push(potStamp(lathePot([[0.2, 0], [0.24, 0.05], [0.27, 0.36], [0.28, 0.44], [0.26, 0.45], [0.255, 0.42], [0, 0.42]], at, 36), '#b48a58', P.basket));
		pots.push(potStamp(soilDisc(0.25, V3(at.x, 0.41, at.z)), '#33251a', P.soil));
		palm(V3(at.x, 0.41, at.z));
	}

	// ── 右の奥：ストレリチアとサンスベリア ──
	{
		const at = V3(3.55, 0, 3.2);
		pots.push(potStamp(lathePot([[0.17, 0], [0.2, 0.05], [0.24, 0.44], [0.255, 0.5], [0.24, 0.51], [0.235, 0.48], [0, 0.48]], at), '#a85a3a', P.terracotta));
		pots.push(potStamp(soilDisc(0.23, V3(at.x, 0.47, at.z)), '#33251a', P.soil));
		strelitzia(V3(at.x, 0.47, at.z));
		const sn = V3(3.62, 0, 2.35);
		pots.push(potStamp(lathePot([[0.13, 0], [0.135, 0.3], [0.13, 0.31], [0.125, 0.29], [0, 0.29]], sn, 24), '#8f8b84', P.cement));
		pots.push(potStamp(soilDisc(0.125, V3(sn.x, 0.28, sn.z)), '#33251a', P.soil));
		snakePlant(V3(sn.x, 0.28, sn.z));
	}

	// ── サイドテーブルのスイカペペロミア ──
	{
		const at = V3(-2.17, 0.495, 0.25);
		pots.push(potStamp(lathePot([[0.035, 0], [0.045, 0.06], [0.048, 0.07], [0.044, 0.07], [0, 0.065]], at, 18), '#f1ede6', P.ceramic));
		peperomia(V3(at.x, at.y + 0.065, at.z));
	}

	// ────────── 植物の作り方 ──────────

	function grassClump(base, h) {
		const blades = Math.round(130 * dense);
		const phase = rng() * 6.28;
		for (let b = 0; b < blades; b++) {
			const a = rng() * Math.PI * 2;
			const out = V3(Math.cos(a), 0, Math.sin(a));
			const r0 = Math.sqrt(rng()) * 0.08;
			const p0 = base.clone().addScaledVector(out, r0);
			const H = h * between(rng, 0.6, 1.1);
			const lean = between(rng, 0.25, 0.75);
			const segs = 4;
			const w0 = between(rng, 0.006, 0.011);
			const pos = [];
			const uvs = [];
			const side = V3(-out.z, 0, out.x);
			for (let i = 0; i <= segs; i++) {
				const t = i / segs;
				// 立ち上がってから外へしなる
				const c = p0.clone().addScaledVector(out, lean * H * t ** 1.8).addScaledVector(UP, H * t - lean * H * 0.35 * t ** 2.4);
				const w = w0 * (1 - t * 0.92);
				pos.push(c.x - side.x * w, c.y, c.z - side.z * w, c.x + side.x * w, c.y, c.z + side.z * w);
				uvs.push(-1, t, 1, t);
			}
			const idx = [];
			for (let i = 0; i < segs; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
			const g = new THREE.BufferGeometry();
			g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
			g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
			g.setIndex(idx);
			g.computeVertexNormals();
			add(g, { base: p0, phase: phase + rng(), stiff: 1.5, kind: K.grass, seed: rng() });
		}
	}

	function rosemary(base) {
		const sprigs = Math.round(24 * dense);
		const phase = rng() * 6.28;
		const needle = new THREE.PlaneGeometry(0.0055, 0.026);
		needle.translate(0, 0.013, 0);
		for (let s = 0; s < sprigs; s++) {
			const a = rng() * Math.PI * 2;
			const out = V3(Math.cos(a), 0, Math.sin(a));
			const H = between(rng, 0.22, 0.42);
			const p0 = base.clone().addScaledVector(out, rng() * 0.05);
			const tip = p0.clone().addScaledVector(out, H * between(rng, 0.15, 0.45)).addScaledVector(UP, H);
			const mid = p0.clone().lerp(tip, 0.5).addScaledVector(out, -0.02);
			const curve = new THREE.CatmullRomCurve3([p0, mid, tip]);
			add(new THREE.TubeGeometry(curve, 5, 0.0022, 3, false), { base, phase, stiff: 0.8, kind: K.stem, seed: 0.3 });
			const n = 22;
			for (let i = 2; i < n; i++) {
				const t = i / n;
				const at = curve.getPointAt(t);
				const tan = curve.getTangentAt(t);
				for (const sg of [1, -1]) {
					const g = needle.clone();
					const sideV = new THREE.Vector3().crossVectors(tan, UP).normalize().multiplyScalar(sg);
					const dir = sideV.addScaledVector(tan, 1.1).normalize();
					orient(g, at, dir, UP, (i * 1.7 + sg) % 3.14);
					add(g, { base, phase, stiff: 0.8, kind: K.needle, seed: rng() });
				}
			}
		}
	}

	function ivyStrand(lip, len) {
		const phase = rng() * 6.28;
		const toward = V3(between(rng, -0.25, 0.25), 0, 1).normalize();
		const pts = [lip.clone().addScaledVector(toward, -0.06).add(V3(0, 0.02, 0)), lip.clone().add(V3(0, 0.03, 0)), lip.clone().addScaledVector(toward, 0.06).add(V3(0, -0.03, 0))];
		const steps = 5;
		for (let i = 1; i <= steps; i++) pts.push(lip.clone().addScaledVector(toward, 0.07 + 0.015 * i).add(V3(Math.sin(i + phase) * 0.02, -len * (i / steps), 0)));
		const curve = new THREE.CatmullRomCurve3(pts);
		add(new THREE.TubeGeometry(curve, 16, 0.002, 3, false), { base: lip, phase, stiff: 0.6, kind: K.stem, seed: 0.1 });
		const leaf = leafGrid({ L: 0.045, width: v => 0.026 * Math.sin(Math.PI * (v * 0.82 + 0.18)) ** 0.6 * (1 + 0.22 * Math.sin(v * Math.PI * 3)), rows: 4, notch: 0.25, fold: 0.15, curl: 0.1 });
		const n = Math.round(len / 0.035) + 4;
		for (let i = 0; i < n; i++) {
			const t = (i + 0.5) / n;
			const at = curve.getPointAt(t);
			const s = between(rng, 0.75, 1.15) * (1.1 - 0.35 * t);
			const g = leaf.clone();
			g.scale(s, s, s);
			const sg = i % 2 ? 1 : -1;
			// 葉は見る人の側（+z）へ表を向け、少し下へ垂れる
			const dir = V3(sg * between(rng, 0.4, 0.9), between(rng, -0.6, 0.1), 0.3).normalize();
			orient(g, at, dir, V3(0, 0.3, 1), between(rng, -0.3, 0.3));
			add(g, { base: lip, phase, stiff: 0.6, kind: K.ivy, seed: rng() });
		}
	}

	/** シクラメン：銀の模様のハート形の葉が低く茂り、上へ反り返った花びらの花がいくつも立つ。hue は 0 赤・0.5 桃・1 白 */
	function cyclamen(base, hue) {
		const phase = rng() * 6.28;
		const leaf = leafGrid({ L: 0.05, width: v => 0.026 * Math.sin(Math.PI * (v * 0.85 + 0.15)) ** 0.6, rows: 4, notch: 0.3, fold: 0.12, curl: 0.15 });
		for (let i = 0; i < 11; i++) {
			const a = (i / 11) * Math.PI * 2 + rng() * 0.4;
			const out = V3(Math.cos(a), 0, Math.sin(a));
			const top = base.clone().addScaledVector(out, between(rng, 0.03, 0.08)).addScaledVector(UP, between(rng, 0.03, 0.07));
			add(tube([base.clone(), base.clone().addScaledVector(out, 0.02).addScaledVector(UP, 0.03), top], 0.0018, 5, 3), { base, phase, stiff: 0.3, kind: K.stem, seed: 0.9 });
			const g = leaf.clone();
			orient(g, top, out.clone().addScaledVector(UP, 0.2).normalize(), UP.clone().addScaledVector(out, 0.3), between(rng, -0.3, 0.3));
			add(g, { base, phase, stiff: 0.3, kind: K.cyclamenLeaf, seed: rng() });
		}
		const petal = leafGrid({ L: 0.046, width: v => 0.013 * Math.sin(Math.PI * (v * 0.85 + 0.12)) ** 0.6, rows: 5, cols: 2, fold: 0.2, curl: -0.2 });
		const flowers = 5 + Math.floor(rng() * 3);
		for (let f = 0; f < flowers; f++) {
			const a = rng() * Math.PI * 2;
			const out = V3(Math.cos(a), 0, Math.sin(a) * 0.6 + 0.4).normalize();
			const H = between(rng, 0.15, 0.24);
			const head = base.clone().addScaledVector(out, between(rng, 0.0, 0.05)).addScaledVector(UP, H);
			// 花の首は、うつむくように少し曲がる
			add(tube([base.clone(), base.clone().addScaledVector(UP, H * 0.6), head.clone().add(V3(0, 0.012, 0)), head], 0.0016, 8, 3), { base, phase, stiff: 1.0, kind: K.stem, seed: 0.75 });
			for (let k = 0; k < 5; k++) {
				const pa = (k / 5) * Math.PI * 2 + rng() * 0.3;
				const po = V3(Math.cos(pa), 0, Math.sin(pa));
				const g = petal.clone();
				orient(g, head, UP.clone().addScaledVector(po, 0.38).normalize(), po, 0.5);
				add(g, { base, phase, stiff: 1.0, kind: K.cyclamen, seed: hue * 0.9 + rng() * 0.08 });
			}
		}
	}

	/** ビオラ：丸い葉のこんもりした株に、見る人の側を向いた小さな花。tone は 0〜0.5 紫、0.5〜1 白に紫 */
	function viola(base, tone) {
		const phase = rng() * 6.28;
		const leaf = leafGrid({ L: 0.03, width: v => 0.014 * Math.sin(Math.PI * (v * 0.9 + 0.08)) ** 0.55, rows: 4, fold: 0.15, curl: 0.15 });
		for (let i = 0; i < 16; i++) {
			const a = rng() * Math.PI * 2;
			const out = V3(Math.cos(a), 0, Math.sin(a));
			const g = leaf.clone();
			orient(g, base.clone().addScaledVector(out, between(rng, 0.01, 0.06)).addScaledVector(UP, between(rng, 0.01, 0.06)), out.clone().addScaledVector(UP, 0.4).normalize(), UP, rng());
			add(g, { base, phase, stiff: 0.2, kind: K.violaLeaf, seed: rng() });
		}
		const petal = leafGrid({ L: 0.025, width: v => 0.016 * Math.sin(Math.PI * (v * 0.8 + 0.2)) ** 0.5, rows: 4, fold: 0.05, curl: -0.1 });
		const flowers = 6 + Math.floor(rng() * 4);
		for (let f = 0; f < flowers; f++) {
			const a = rng() * Math.PI * 2;
			const out = V3(Math.cos(a), 0, Math.sin(a));
			const head = base.clone().addScaledVector(out, between(rng, 0.0, 0.06)).addScaledVector(UP, between(rng, 0.06, 0.1));
			const face = V3(between(rng, -0.3, 0.3), 0.55, 1).normalize();
			const right = new THREE.Vector3().crossVectors(UP, face).normalize();
			const up2 = new THREE.Vector3().crossVectors(face, right).normalize();
			// 上に2枚、横に2枚、下に大きめの1枚
			for (const [ang, sc] of [[1.25, 1], [1.9, 1], [0.35, 0.95], [2.8, 0.95], [-1.57, 1.2]]) {
				const dir = right.clone().multiplyScalar(Math.cos(ang)).addScaledVector(up2, Math.sin(ang));
				const g = petal.clone();
				g.scale(sc, sc, sc);
				orient(g, head, dir, face);
				add(g, { base, phase, stiff: 0.25, kind: K.viola, seed: tone });
			}
		}
	}

	function monstera(base) {
		const phase = rng() * 6.28;
		// 大きな葉：ハート形で、成長した葉ほど縁から切れ込みと穴が入る（切れ込みは色づけの側で抜く）
		const count = 9;
		for (let i = 0; i < count; i++) {
			const a = (i / count) * Math.PI * 2 + between(rng, -0.3, 0.3);
			// 壁（-x）の側へは伸ばさない
			const out = V3(Math.cos(a) * 0.55 + 0.45, 0, Math.sin(a)).normalize();
			const h = between(rng, 0.5, 1.15);
			const r = between(rng, 0.22, 0.5);
			const s0 = base.clone().addScaledVector(out, 0.03);
			const top = s0.clone().addScaledVector(out, r).addScaledVector(UP, h);
			const mid = s0.clone().addScaledVector(out, r * 0.25).addScaledVector(UP, h * 0.7);
			add(tube([s0, mid, top], 0.008, 12, 5), { base, phase, stiff: 0.22, kind: K.stem, seed: 0.6 });
			const L = between(rng, 0.36, 0.55);
			const leaf = leafGrid({ L, width: v => 0.52 * L * Math.sin(Math.PI * (v * 0.88 + 0.12)) ** 0.5, rows: 16, cols: 8, notch: 0.14, fold: 0.1, curl: 0.16 });
			const dir = out.clone().addScaledVector(UP, between(rng, -0.45, 0.05)).normalize();
			orient(leaf, top, dir, UP.clone().addScaledVector(out, 0.25), between(rng, -0.35, 0.35));
			// 種：小さい葉（0.25 未満）は切れ込みなし、大きいほど穴が多い
			add(leaf, { base, phase, stiff: 0.22, kind: K.monstera, seed: Math.min(0.99, (L - 0.33) / 0.24 + rng() * 0.15) });
		}
	}

	function palm(base) {
		const phase = rng() * 6.28;
		const fronds = 8;
		for (let f = 0; f < fronds; f++) {
			const a = (f / fronds) * Math.PI * 2 + between(rng, -0.25, 0.25);
			const out = V3(Math.cos(a) * 0.6 + 0.4, 0, Math.sin(a)).normalize();
			const H = between(rng, 0.9, 1.45);
			const p0 = base.clone().addScaledVector(out, 0.03);
			const p1 = p0.clone().addScaledVector(out, H * 0.12).addScaledVector(UP, H * 0.55);
			const p2 = p0.clone().addScaledVector(out, H * 0.45).addScaledVector(UP, H * 0.9);
			const p3 = p0.clone().addScaledVector(out, H * 0.8).addScaledVector(UP, H * 0.78);
			const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
			add(new THREE.TubeGeometry(curve, 18, 0.006, 4, false), { base, phase, stiff: 0.32, kind: K.stem, seed: 0.5 });
			const n = Math.round(30 * dense);
			const leaflet = leafGrid({ L: 1, width: v => 0.06 * Math.sin(Math.PI * Math.min(1, v * 1.1)) ** 0.5, rows: 3, fold: 0.5, curl: 0.12 });
			for (let i = 3; i < n; i++) {
				const t = 0.18 + 0.82 * (i / n);
				const at = curve.getPointAt(t);
				const tan = curve.getTangentAt(t);
				const sideV0 = new THREE.Vector3().crossVectors(tan, UP).normalize();
				const len = 0.3 * Math.sin(Math.PI * Math.min(1, (t - 0.18) / 0.82 * 0.95 + 0.05)) ** 0.6 + 0.05;
				for (const sg of [1, -1]) {
					const g = leaflet.clone();
					g.scale(len * 0.22, len, len * 0.3);
					const dir = sideV0.clone().multiplyScalar(sg).addScaledVector(tan, 0.45).add(V3(0, -0.55, 0)).normalize();
					orient(g, at, dir, UP);
					add(g, { base, phase, stiff: 0.32, kind: K.palm, seed: rng() });
				}
			}
		}
	}

	function strelitzia(base) {
		const phase = rng() * 6.28;
		for (let i = 0; i < 8; i++) {
			const a = (i / 8) * Math.PI * 2 + between(rng, -0.3, 0.3);
			const out = V3(Math.cos(a) * 0.6 - 0.3, 0, Math.sin(a)).normalize();
			const h = between(rng, 0.55, 1.0);
			const s0 = base.clone().addScaledVector(out, 0.03);
			const top = s0.clone().addScaledVector(out, h * 0.28).addScaledVector(UP, h);
			add(tube([s0, s0.clone().addScaledVector(UP, h * 0.5).addScaledVector(out, h * 0.06), top], 0.007, 10, 5), { base, phase, stiff: 0.2, kind: K.stem, seed: 0.45 });
			const L = between(rng, 0.38, 0.55);
			const leaf = leafGrid({ L, width: v => 0.17 * L * Math.sin(Math.PI * (v * 0.94 + 0.03)) ** 0.45, rows: 9, cols: 4, fold: 0.25, curl: 0.08 });
			const dir = out.clone().multiplyScalar(0.45).addScaledVector(UP, 1).normalize();
			orient(leaf, top, dir, out.clone().negate().addScaledVector(V3(-1, 0, 0.3), 0.4), between(rng, -0.6, 0.6));
			add(leaf, { base, phase, stiff: 0.2, kind: K.strelitzia, seed: rng() });
		}
	}

	function snakePlant(base) {
		const phase = rng() * 6.28;
		const n = 11;
		for (let i = 0; i < n; i++) {
			const a = rng() * Math.PI * 2;
			const out = V3(Math.cos(a), 0, Math.sin(a));
			const H = between(rng, 0.45, 0.85);
			const W = between(rng, 0.028, 0.04);
			const rows = 10;
			const pos = [];
			const uvs = [];
			const tw = between(rng, -0.8, 0.8);
			for (let r = 0; r <= rows; r++) {
				const v = r / rows;
				const w = W * Math.sin(Math.PI * Math.min(1, v * 0.98 + 0.02)) ** 0.25 * (1 - v ** 3);
				const ang = a + Math.PI / 2 + tw * v;
				const sx = Math.cos(ang);
				const sz = Math.sin(ang);
				const c = base.clone().addScaledVector(out, 0.02 + v * H * 0.12).addScaledVector(UP, v * H);
				for (const u of [-1, 0, 1]) {
					// 断面は浅い V 字
					const back = Math.abs(u) * w * 0.35;
					pos.push(c.x + sx * u * w - Math.cos(a) * back, c.y, c.z + sz * u * w - Math.sin(a) * back);
					uvs.push(u, v);
				}
			}
			const idx = [];
			for (let r = 0; r < rows; r++) {
				for (let j = 0; j < 2; j++) {
					const p = r * 3 + j;
					idx.push(p, p + 3, p + 1, p + 1, p + 3, p + 4);
				}
			}
			const g = new THREE.BufferGeometry();
			g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
			g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
			g.setIndex(idx);
			g.computeVertexNormals();
			add(g, { base, phase, stiff: 0.05, kind: K.snake, seed: rng() });
		}
	}

	function succulent(base, s = 1) {
		const phase = rng() * 6.28;
		const leaf = leafGrid({ L: 0.04, width: v => 0.017 * Math.sin(Math.PI * (v * 0.75 + 0.12)) ** 0.7, rows: 4, fold: 0.45, curl: -0.25 });
		for (let ring = 0; ring < 3; ring++) {
			const n = 7 + ring * 2;
			for (let i = 0; i < n; i++) {
				const a = (i / n) * Math.PI * 2 + ring * 0.4;
				const out = V3(Math.cos(a), 0, Math.sin(a));
				const g = leaf.clone();
				const k = s * (0.65 + ring * 0.25);
				g.scale(k, k, k);
				const lift = 1.3 - ring * 0.45;
				orient(g, base.clone().add(V3(0, 0.008 * (2 - ring), 0)), out.clone().addScaledVector(UP, lift).normalize(), UP);
				add(g, { base, phase, stiff: 0.02, kind: K.succulent, seed: rng() });
			}
		}
	}

	function pearls(base) {
		const phase = rng() * 6.28;
		const bead = new THREE.SphereGeometry(0.0065, 6, 4);
		const strands = 5;
		for (let s = 0; s < strands; s++) {
			const a = (s / strands) * Math.PI * 2 + rng();
			// 壁と反対側（+x）と手前へ垂らす
			const out = V3(Math.abs(Math.cos(a)) * 0.8 + 0.2, 0, Math.sin(a)).normalize();
			const lip = base.clone().addScaledVector(out, 0.07);
			const len = between(rng, 0.18, 0.42);
			const n = Math.round(len / 0.02);
			for (let i = 0; i < n; i++) {
				const t = i / n;
				const g = bead.clone();
				g.translate(lip.x + out.x * (0.015 + Math.sin(t * 5 + s) * 0.008), lip.y - t * len, lip.z + out.z * 0.015 + Math.cos(t * 4 + s) * 0.008);
				add(g, { base: lip, phase, stiff: 1.0, kind: K.pearl, seed: rng() });
			}
		}
	}

	function smallPothos(base) {
		const phase = rng() * 6.28;
		const leaf = leafGrid({ L: 0.055, width: v => 0.024 * Math.sin(Math.PI * (v * 0.85 + 0.15)) ** 0.7, rows: 4, notch: 0.12, fold: 0.25, curl: 0.12 });
		for (let s = 0; s < 4; s++) {
			const out = V3(0.7 + rng() * 0.3, 0, between(rng, -0.7, 0.7)).normalize();
			const len = between(rng, 0.15, 0.4);
			const pts = [base.clone(), base.clone().addScaledVector(out, 0.08).add(V3(0, 0.02, 0)), base.clone().addScaledVector(out, 0.12).add(V3(0, -len * 0.5, 0)), base.clone().addScaledVector(out, 0.14).add(V3(0, -len, 0))];
			const curve = new THREE.CatmullRomCurve3(pts);
			add(new THREE.TubeGeometry(curve, 10, 0.002, 3, false), { base, phase, stiff: 0.7, kind: K.stem, seed: 0.2 });
			const n = Math.round(len / 0.04) + 3;
			for (let i = 0; i < n; i++) {
				const t = (i + 0.4) / n;
				const g = leaf.clone();
				const k = 1.15 - 0.4 * t;
				g.scale(k, k, k);
				const sg = i % 2 ? 1 : -1;
				orient(g, curve.getPointAt(t), V3(sg * 0.5, -0.8, 0.4).normalize(), V3(0.4, 0.2, 1), sg * 0.3);
				add(g, { base, phase, stiff: 0.7, kind: K.ivy, seed: 0.3 + rng() * 0.2 });
			}
		}
	}

	function peperomia(base) {
		const phase = rng() * 6.28;
		const leaf = leafGrid({ L: 0.052, width: v => 0.03 * Math.sin(Math.PI * (v * 0.9 + 0.08)) ** 0.55, rows: 4, fold: 0.12, curl: 0.12 });
		for (let i = 0; i < 13; i++) {
			const a = rng() * Math.PI * 2;
			const out = V3(Math.cos(a), 0, Math.sin(a));
			const h = between(rng, 0.05, 0.12);
			const top = base.clone().addScaledVector(out, between(rng, 0.02, 0.06)).addScaledVector(UP, h);
			add(tube([base.clone(), base.clone().addScaledVector(UP, h * 0.6), top], 0.0025, 6, 3), { base, phase, stiff: 0.05, kind: K.stem, seed: 0.85 });
			const g = leaf.clone();
			orient(g, top, out.clone().addScaledVector(UP, between(rng, 0.1, 0.7)).normalize(), UP.clone().addScaledVector(out, 0.4), between(rng, -0.4, 0.4));
			add(g, { base, phase, stiff: 0.05, kind: K.round, seed: rng() });
		}
	}

	// ────────── 揺れ ──────────
	const uWind = uniform(0.2);
	const uWindDir = uniform(new THREE.Vector2(0, 1));
	const uSway = uniform(quality.plantSway ? 1 : 0.15);
	const uWet = uniform(0);
	const sway = Fn(() => {
		const base = attribute('aBase', 'vec3');
		const ph = attribute('aPhase', 'float');
		const stiff = attribute('aStiff', 'float');
		const arm = positionLocal.sub(base);
		const lever = length(arm);
		const l2 = lever.mul(lever).mul(stiff);
		const t = time;
		const gust = sin(t.mul(0.41).add(ph)).mul(0.5).add(0.5);
		const k = uWind.mul(uSway).mul(gust.mul(0.65).add(0.35));
		const ox = sin(t.mul(1.5).add(ph)).mul(0.05).add(uWindDir.x.mul(0.07)).mul(l2).mul(k);
		const oz = cos(t.mul(1.13).add(ph.mul(1.6))).mul(0.04).add(uWindDir.y.mul(0.06)).mul(l2).mul(k);
		// 風がないときも、ほんのわずかに息をする
		const idle = sin(t.mul(0.7).add(ph)).mul(0.004).mul(lever).mul(clamp(stiff, 0, 1));
		// 長さを保つよう、揺れたぶんだけ少し下がる
		const sag = ox.mul(ox).add(oz.mul(oz)).div(max(lever, 0.05).mul(2));
		return positionLocal.add(vec3(ox.add(idle), sag.negate(), oz));
	});

	// ────────── 葉の色・艶・切れ込み ──────────
	// 葉の種類ごとに、その種類の色と切れ込みだけを計算する（ほかの種類の計算、特にノイズをしない）。
	// 1 枚の葉の中は同じ種類なので、分かれ道は揃って進み、見た目は全部計算して選ぶのと同じ
	const kindA = attribute('aKind', 'float');
	const seedA = attribute('aSeed', 'float');
	const is = n => step(n - 0.5, kindA).mul(step(kindA, n + 0.5));
	const isK = n => kindA.greaterThanEqual(n - 0.5).and(kindA.lessThanEqual(n + 0.5));
	const skyFill = uniform(0.17);
	const cells = texture(surfaceField(), uv().mul(vec2(0.297, 0.612)).add(seedA.mul(1.723)));
	const leafColor = Fn(() => {
		const q = uv();
		const u = q.x;
		const v = q.y;
		const au = abs(u);
		const s = seedA;
		const mid = smoothstep(0.05, 0.0, au);
		const col = mix(color('#4b5a2e'), color('#6a6a3c'), s).toVar();
		If(isK(K.monstera), () => {
			// モンステラ：濃く艶のある緑。筋は少し明るく
			const lat = fract(v.sub(au.mul(0.32)).mul(6.5));
			const latLine = smoothstep(0.07, 0.0, min(lat, float(1).sub(lat)));
			col.assign(mix(color('#1c4420'), color('#2c6229'), s).add(vec3(0.1, 0.16, 0.06).mul(latLine.mul(0.5).add(mid.mul(0.8)))));
		}).ElseIf(isK(K.grass), () => {
			// 冬の穂の草：根元は緑、先は麦わら色
			col.assign(mix(mix(color('#4d6a32'), color('#6f7e3c'), s), mix(color('#c8ac72'), color('#e0caa0'), s), smoothstep(0.15, 1.0, v).mul(mix(0.5, 1.0, s))));
		}).ElseIf(isK(K.needle), () => {
			col.assign(mix(color('#2e4a34'), color('#46604a'), s));
		}).ElseIf(isK(K.ivy), () => {
			// アイビー：濃い緑に白っぽい筋
			const ivyVein = smoothstep(0.06, 0.0, abs(au.sub(v.mul(0.75)))).mul(0.6).add(mid.mul(0.5));
			col.assign(mix(mix(color('#1d3a1d'), color('#2f5428'), s), color('#a7b78e'), ivyVein.mul(0.45)));
		}).ElseIf(isK(K.snake), () => {
			// サンスベリア：濃い緑に灰緑の横縞、縁は黄色
			const band = smoothstep(0.2, 0.85, sin(v.mul(46).add(cells.r.mul(5.4))));
			col.assign(mix(mix(color('#1f3a26'), color('#6f8a60'), band.mul(0.55)), color('#cfc35a'), smoothstep(0.78, 0.9, au)));
		}).ElseIf(isK(K.palm), () => {
			col.assign(mix(color('#355f28'), color('#5c8a39'), v.mul(0.6).add(s.mul(0.4))).add(vec3(0.06, 0.08, 0.02).mul(mid)));
		}).ElseIf(isK(K.succulent), () => {
			// 多肉：粉をふいた青緑、先がほんのり紅い
			col.assign(mix(mix(color('#7fa497'), color('#9bb8a4'), s), color('#c98682'), smoothstep(0.72, 1.0, v).mul(0.6)));
		}).ElseIf(isK(K.pearl), () => {
			col.assign(mix(color('#6f9f58'), color('#93c17a'), s));
		}).ElseIf(isK(K.round), () => {
			// スイカペペロミア：濃い緑に、筋に沿った銀色の帯
			const ang = atan(u, v.add(0.15));
			const silver = smoothstep(0.35, 0.85, sin(ang.mul(9))).mul(smoothstep(0.0, 0.25, v));
			col.assign(mix(color('#1d3b22'), color('#b8c4b0'), silver.mul(0.7)));
		}).ElseIf(isK(K.strelitzia), () => {
			const pleat = sin(v.mul(109).sub(au.mul(15)).add(cells.r.mul(1.16)));
			const fold = pleat.mul(0.092).add(cells.g.mul(0.21)).add(0.831);
			const veins = smoothstep(0.79, 0.975, pleat).mul(0.137).add(mid.mul(step(0.05, v)));
			const blade = mix(color('#194234'), color('#557b3c'), v.mul(0.36).add(s.mul(0.64))).mul(fold);
			col.assign(mix(blade, color('#b3ba73'), veins));
		}).ElseIf(isK(K.cyclamenLeaf), () => {
			// シクラメンの葉：濃い緑に、縁の内側を巡る銀の模様
			const marble = smoothstep(0.45, 0.75, cells.g).mul(smoothstep(0.25, 0.55, au.add(v.mul(0.4)))).mul(smoothstep(1.0, 0.75, au));
			col.assign(mix(mix(color('#1e3a20'), color('#2a4a28'), s), color('#a9b5a2'), marble.mul(0.75)));
		}).ElseIf(isK(K.cyclamen), () => {
			// シクラメンの花：赤・桃・白。付け根は濃い紅
			const cyc = mix(mix(color('#c2162f'), color('#e5679a'), smoothstep(0.25, 0.55, s)), color('#f4eef0'), smoothstep(0.7, 0.85, s));
			col.assign(mix(color('#6e0d24'), cyc, smoothstep(0.0, 0.25, v)));
		}).ElseIf(isK(K.violaLeaf), () => {
			col.assign(mix(color('#2f5a2a'), color('#4b7a38'), s));
		}).ElseIf(isK(K.viola), () => {
			// ビオラ：真ん中は黄色に黒い筋、外は紫（白の株は先だけ紫）
			const rays = smoothstep(0.6, 0.95, sin(u.mul(18))).mul(smoothstep(0.32, 0.05, v));
			const outer = mix(color('#4c2380'), mix(color('#f3efe3'), color('#5a2c8c'), smoothstep(0.7, 1.0, v)), step(0.5, s));
			col.assign(mix(mix(color('#f1c22b'), outer, smoothstep(0.12, 0.3, v)), color('#20102a'), rays.mul(0.8)));
		});
		// 裏は少し白っぽく明るい
		const under = col.mul(1.11).add(vec3(0.02, 0.033, 0.019));
		return select(frontFacing, col, under).mul(cells.r.mul(0.32).add(cells.b.mul(0.21)).add(0.745));
	});
	// 切れ込み（モンステラとストレリチアだけ）。ほかの葉は切り抜かない
	const leafOpacity = Fn(() => {
		const q = uv();
		const v = q.y;
		const au = abs(q.x);
		const s = seedA;
		const cut = float(0).toVar();
		If(isK(K.monstera), () => {
			// モンステラ：縁から入る切れ込みと、筋の間の楕円の穴（大きな葉ほど多い）
			const ven = v.sub(au.mul(0.32)).mul(6.5);
			const fr = fract(ven);
			const cell = floor(ven);
			const slitW = smoothstep(0.42, 1.0, au).mul(0.07).add(0.015);
			const slit = step(mix(0.62, 0.42, s), au).mul(step(abs(fr.sub(0.5)), slitW)).mul(step(0.14, v)).mul(step(v, 0.9)).mul(step(0.25, s));
			const hole = step(abs(au.sub(0.3)), 0.05).mul(step(abs(fr.sub(0.5)), 0.085)).mul(step(0.45, hash(cell.add(s.mul(31)).add(50)))).mul(step(0.2, v)).mul(step(v, 0.84)).mul(step(0.45, s));
			cut.assign(max(slit, hole));
		}).ElseIf(isK(K.strelitzia), () => {
			// ストレリチア：縁に入る細い裂け目
			const tv = v.mul(9).sub(au.mul(0.6)).add(s.mul(3));
			cut.assign(step(0.72, au).mul(step(abs(fract(tv).sub(0.5)), 0.014)).mul(step(0.55, hash(floor(tv).add(s.mul(7)).add(80)))));
		});
		return float(1).sub(cut);
	});
	const leafRoughness = Fn(() => {
		const r = float(0.6).toVar();
		r.assign(mix(r, 0.3, is(K.monstera)));
		r.assign(mix(r, 0.72, is(K.grass)));
		r.assign(mix(r, 0.78, is(K.needle)));
		r.assign(mix(r, 0.38, is(K.ivy)));
		r.assign(mix(r, 0.42, is(K.snake)));
		r.assign(mix(r, 0.5, is(K.palm)));
		r.assign(mix(r, 0.85, is(K.succulent)));
		r.assign(mix(r, 0.32, is(K.pearl)));
		r.assign(mix(r, 0.28, is(K.round)));
		r.assign(mix(r, 0.42, is(K.strelitzia)));
		r.assign(mix(r, 0.4, is(K.cyclamenLeaf)));
		r.assign(mix(r, 0.55, is(K.cyclamen).add(is(K.viola))));
		r.assign(mix(r, 0.5, is(K.violaLeaf)));
		return mix(r.mul(0.86).add(0.079), 0.28, uWet.mul(smoothstep(-0.6, -2.2, positionWorld.z))).add(cells.g.mul(0.175));
	});
	// 切れ込みのある葉だけ切り抜きの素材にする。切り抜き（discard）があると、GPU が隠れた所を省けなくなるため。
	// ほかの葉は今も不透明度が 1 で切り抜かれていないので、分けても見た目は同じ
	const CUT_KINDS = new Set([K.monstera, K.strelitzia]);
	for (const cutout of [true, false]) {
		// 火を囲む四隅を別々に判定し、影の描画では各方向にある植栽だけを送る。
		const groups = new Map();
		for (const g of leaves) {
			if (CUT_KINDS.has(g.attributes.aKind.getX(0)) !== cutout) continue;
			const at = g.attributes.aBase;
			const key = (at.getX(0) < 0 ? 0 : 2) + (at.getZ(0) < 0 ? 0 : 1);
			if (!groups.has(key)) groups.set(key, []);
			groups.get(key).push(g);
		}
		const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: cutout ? 0.5 : 0 });
		mat.positionNode = sway();
		mat.colorNode = leafColor();
		// 薄い葉は逆光でも透ける。縁の乾きや凹凸と同じ模様で透過光の量も変える。
		mat.emissiveNode = mat.colorNode.mul(skyFill).mul(float(1.13).sub(abs(normalWorld.y).mul(0.53)));
		if (cutout) mat.opacityNode = leafOpacity();
		mat.roughnessNode = leafRoughness();
		for (const parts of groups.values()) {
			const geometry = mergeGeometries(parts);
			// 風が最も強い時（0.7）のしなりと自重による下がりを含めて判定する。
			const { position, aBase, aStiff } = geometry.attributes;
			let reach = 0;
			const p = new THREE.Vector3(), b = new THREE.Vector3();
			for (let i = 0; i < position.count; i++) {
				const l2 = p.fromBufferAttribute(position, i).distanceToSquared(b.fromBufferAttribute(aBase, i));
				reach = Math.max(reach, l2 * aStiff.getX(i));
			}
			geometry.computeBoundingSphere();
			geometry.boundingSphere.radius += 0.13 * reach + 0.025;
			const mesh = new THREE.Mesh(geometry, mat);
			visibility?.add(mesh, 0.13 * reach + 0.025);
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			scene.add(mesh);
		}
	}

	// ────────── 鉢 ──────────
	const potMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 });
	const typeA = attribute('aPotType', 'float');
	const isP = n => step(n - 0.5, typeA).mul(step(typeA, n + 0.5));
	potMat.colorNode = Fn(() => {
		const base = attribute('aPotCol', 'vec3');
		const p = positionWorld;
		const fired = texture(surfaceField(), p.xz.add(p.y.mul(vec2(0.39, 1.07))).mul(1.23));
		const n1 = fired.r;
		const n2 = fired.g;
		const col = base.mul(n2.mul(0.08).add(0.96)).toVar();
		// 素焼き：まだらと、縁の近くの白い吹き出し
		col.assign(mix(col, base.mul(mix(0.84, 1.06, n1)).add(vec3(0.12, 0.11, 0.1).mul(smoothstep(0.62, 0.9, n2).mul(0.35))), isP(P.terracotta)));
		// 籐のかご：横の編み目と縦の芯
		const q = uv();
		const rowsK = q.y.mul(46);
		const weave = sin(q.x.mul(Math.PI * 2 * 40).add(step(0.5, fract(rowsK.mul(0.5))).mul(Math.PI))).mul(0.5).add(0.5);
		const groove = smoothstep(0.0, 0.18, abs(fract(rowsK).sub(0.5)).mul(2));
		col.assign(mix(col, base.mul(mix(0.62, 1.12, weave.mul(groove))).mul(n1.mul(0.12).add(0.94)), isP(P.basket)));
		// 繊維セメント：細かい穴
		const pore = step(0.86, hash(floor(p.mul(160)).dot(vec3(1, 57, 113)).add(9000)));
		col.assign(mix(col, base.mul(n1.mul(0.14).add(0.9)).mul(float(1).sub(pore.mul(0.18))), isP(P.cement)));
		// 土：黒っぽい土に、小石
		const pebble = smoothstep(0.69, 0.89, fired.b);
		col.assign(mix(col, mix(base.mul(mix(0.7, 1.15, n2)), color('#8a8378'), pebble), isP(P.soil)));
		return col;
	})();
	potMat.roughnessNode = mix(mix(mix(float(0.62), 0.9, isP(P.terracotta).add(isP(P.cement)).add(isP(P.soil))), 0.8, isP(P.basket)), 0.25, uWet.mul(smoothstep(-0.6, -2.2, positionWorld.z)));
	const potMesh = new THREE.Mesh(mergeGeometries(pots), potMat);
	potMesh.castShadow = true;
	potMesh.receiveShadow = true;
	scene.add(potMesh);
	visibility?.add(potMesh);

	const ladder = new THREE.Mesh(mergeGeometries(ladderParts), teakMaterial());
	ladder.castShadow = true;
	ladder.receiveShadow = true;
	scene.add(ladder);

	return {
		update(dtMs, ctx) {
			const w = ctx.weather;
			skyFill.value = 0.025 + 0.401 * Math.min(1, ctx.sky.ambientIntensity ?? 0.4);
			uWind.value = w.wind.strength;
			uWindDir.value.set(Math.sin(w.wind.dir), -Math.cos(w.wind.dir));
			const rain = w.kind === 'rainLight' ? w.intensity * 0.6 : w.kind === 'rainHeavy' ? w.intensity : 0;
			uWet.value += (rain - uWet.value) * Math.min(1, dtMs / 5000);
		},
		setQuality(q) {
			uSway.value = q.plantSway ? 1 : 0.15;
		},
	};
}
