// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { World } from './physics.js';
import { makeMold, sample } from './mold.js';
import { makeSurface } from './surface.js';

import * as T from 'three';
import { water } from './water.js';
const game = (ml = 29) => new World(makeMold({ span: 2.8, thickness: 1.1 }), { floor: 'catch', water: ml });

// 描画直前の実際のインスタンスを調べる。過負荷試験の飛沫は z < .3 に置く。
function fixture(w) {
	const scene = new T.Scene(),
		liquid = water(scene, { floor: { material: { uniforms: { contact: { value: null } } } } });
	let surface = makeSurface(w),
		version = w.version;
	return () => {
		if (version !== w.version) {
			version = w.version;
			surface = makeSurface(w);
		} else surface.update();
		liquid.render(w, 0, true, false, surface);
		const list = [];
		for (const mesh of scene.children) if (mesh.geometry.type === 'SphereGeometry') {
				for (let i = 0; i < mesh.count; i++) {
					const m = new T.Matrix4();
					mesh.getMatrixAt(i, m);
					const [x, y, z] = new T.Vector3().setFromMatrixPosition(m).toArray();
					const [r, b, h] = new T.Vector3().setFromMatrixScale(m).toArray();
					list.push({ x, y, z, r, b, h, nz: m.elements[10] / h, m: m.elements });
				}
			}
		return list;
	};
}

// 側面や裏返した写真ではワールド座標の xy は素材座標と一致しない。
// 滴の軸で描画面を貫き、中心で交わった面の UV と所属を取得する。
function contacts(w, list) {
	const s = makeSurface(w),
		geometry = new T.BufferGeometry();
	geometry.setIndex(new T.BufferAttribute(s.index, 1));
	geometry.setAttribute('position', new T.BufferAttribute(s.position, 3));
	geometry.setAttribute('uv', new T.BufferAttribute(s.uv, 2));
	geometry.setAttribute('normal', new T.BufferAttribute(s.normal, 3));
	const foam = new T.Mesh(geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }));
	const ray = new T.Raycaster();
	return list.map((d) => {
		const n = new T.Vector3(...d.m.slice(8, 11)).normalize();
		const point = new T.Vector3(d.x, d.y, d.z);
		ray.set(point.clone().addScaledVector(n, 0.01), n.clone().negate());
		const hit = ray.intersectObject(foam).find((h) => h.point.distanceTo(point) < 1e-5);
		assert.ok(hit, '接点が描画面にない');
		const { a, b, c } = hit.face,
			{ x, y, z } = hit.barycoord;
		const from = (i) => new T.Vector3().fromArray(s.normal, 3 * i);
		const normal = from(a).multiplyScalar(x).addScaledVector(from(b), y).addScaledVector(from(c), z);
		assert.ok(normal.normalize().dot(n) > 0.9999, '滴の軸が素材の外向き法線と一致しない');
		const { x: u, y: v } = hit.uv;
		assert.ok(sample(w.mold, w.mold.mask, u, v) >= 127.99, '写真の穴');
		assert.equal(w.partAt(u, v), s.part[hit.face.a]);
		return [u, v, s.part[hit.face.a], hit.faceIndex];
	});
}

test('水運びの全面の滴は格子に揃わず、大粒・小粒・余白が残る', () => {
	for (const ml of [29, 25]) {
		const w = game(ml),
			list = fixture(w)().filter((d) => d.z > 1 && d.nz > 0.5);
		const period = (axis, pitch) => {
			const angle = (d) => (d[axis] * 2 * Math.PI) / pitch;
			return Math.hypot(...[Math.sin, Math.cos].map((f) => list.reduce((s, d) => s + f(angle(d)), 0))) / list.length;
		};
		const radii = list.map((d) => d.r).sort((a, b) => a - b);
		const p = (q) => radii[Math.floor(radii.length * q)];
		const x = period('x', w.dx),
			y = period('y', w.dy);
		const coverage = list.reduce((a, d) => a + Math.PI * d.r * d.b, 0) / (w.mold.sx * w.mold.sy);
		assert.ok(list.length > 64 && x < 0.24 && y < 0.24, '物理格子の周期が強い');
		assert.ok(p(0.9) > 3 * p(0.1) && list.some((d) => d.r > 1.15 * d.b), '径と形のばらつき');
		assert.ok(coverage > 0.016 && coverage < 0.115, '気泡を覆いすぎない');
	}
});

test('床や別の場所の飛沫が増えても表面の滴の位置・大きさ・個数は一定', () => {
	const w = game(),
		draw = fixture(w);
	const top = () => draw().filter((d) => d.z > 0.9);
	const before = top();
	for (let i = 0; i < 260; i++) w.floor.air.push({ m: 0.001, x: i / 128, y: 0, z: 0.15, vz: 0 });
	const after = top();
	assert.ok(before.length > 60);
	assert.equal(after.length, before.length);
	assert.deepEqual(after, before);
});

test('乾いていれば圧力をかけても滴は出ない。濡れと圧力で連続的に膨らむ', () => {
	const w = game(0),
		draw = fixture(w);
	const press = (f) => {
		for (const c of w.cols) c.press = f;
	};
	press(0.99);
	assert.equal(draw().length, 0);
	press(0);
	const area = () => draw().reduce((sum, d) => sum + d.r * d.b, 0);
	const cap = w.totals().cap;
	let old = 0,
		maxStep = 0;
	for (let i = 1; i <= 100; i++) {
		w.fill((cap * i) / 100);
		const size = area();
		assert.ok(size >= old);
		maxStep = Math.max(maxStep, size - old);
		old = size;
	}
	assert.ok(maxStep < old * 0.045, '一斉に切り替わらない');
	w.fill(cap * 0.43);
	const moist = area();
	press(0.76);
	const pushed = area();
	assert.ok(moist > 0 && pushed > 1.35 * moist);
	press(0);
	assert.equal(area(), moist);
	w.fill(0);
	assert.equal(draw().length, 0);
});

test('濡れた片だけに残り、写真の穴を跨がず、裏返してもその面を離れない', { timeout: 30000 }, () => {
	const m = makeMold({ kind: 'photo' });
	for (let i = 0; i < m.mask.length; i++) {
		const u = ((i % m.width) + 0.5) / m.width,
			v = (Math.floor(i / m.width) + 0.5) / m.height;
		if (Math.hypot(u - 0.26, v - 0.5) < 0.137) m.mask[i] = 0;
		m.relief[i] = 1 + 0.33 * Math.sin(8 * u) * Math.cos(12 * v);
	}
	const w = new World(m, { water: 100 }),
		draw = fixture(w);
	const before = draw();
	assert.ok(w.tearBetween(w.cols[w.at(0.18, 0.45)], w.cols[w.at(0.82, 0.55)]));
	const wet = w.partAt(0.16, 0.65);
	for (const c of w.cols) if (c.part !== wet) c.water = 0;
	for (const n of w.nodes) n.x += n.col.part === wet ? -1 : 1;
	const totals = w.totals(),
		cut = draw();
	assert.deepEqual(w.totals(), totals);
	assert.ok(cut.length > 30);
	const anchors = contacts(w, cut);
	for (const [i, d] of cut.entries()) {
		const u = (d.x + 1) / m.sx + 0.5,
			v = 0.5 - d.y / m.sy;
		assert.ok(d.x < -0.8 && Math.hypot(u - 0.26, v - 0.5) > 0.119);
		assert.equal(anchors[i][2], wet);
		if (d.nz > 0.85 && d.z > 0.5) assert.ok(Math.abs(d.z - m.thickness * sample(m, m.relief, u, v)) < 0.09);
	}
	const retained = before.filter((d) => d.x < -1.1 && d.nz > 0.8 && d.z > 0.6);
	assert.ok(retained.length > 12);
	for (const d of retained) assert.ok(cut.some((e) => Math.hypot(d.x - 1 - e.x, d.y - e.y, d.z - e.z) < 1e-5));
	for (const n of w.nodes) {
		n.y = -n.y;
		n.z = 2 - n.z;
	}
	const flipped = draw();
	assert.equal(flipped.length, cut.length);
	const moved = contacts(w, flipped);
	for (let i = 0; i < cut.length; i++) {
		const [u, v, part] = moved[i];
		assert.equal(part, wet);
		assert.ok(Math.hypot(u - anchors[i][0], v - anchors[i][1]) < 1e-5);
		assert.equal(moved[i][3], anchors[i][3], '別の面に移らない');
		if (cut[i].nz > 0.8) assert.ok(flipped[i].nz < 0);
	}
});
