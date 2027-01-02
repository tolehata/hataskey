// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { World } from './physics.js';
import { makeMold } from './mold.js';

import * as T from 'three';
import { StudioScene } from './scene.js';
import { rooms } from './rooms.js';

// GPU を使う描画だけを省き、同梱のカメラと実際の描画用形状を使う。
function fixture(width = 390, height = 844) {
	const s = Object.create(StudioScene.prototype);
	s.canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) };
	s.camera = new T.PerspectiveCamera(24, width / height, 0.07, 130);
	s.scene = new T.Scene();
	s.ray = new T.Raycaster();
	s.material = { setMold() {} };
	s.water = { clear() {} };
	s.bench = { room: { value: 0 }, floor: {}, surround: {} };
	s.resetView();
	return s;
}

function bounds(s) {
	let left = Infinity,
		right = -Infinity,
		top = Infinity,
		bottom = -Infinity;
	const p = s.mesh.geometry.attributes.position;
	for (let i = 0; i < p.count; i++) {
		const q = s.project([p.getX(i), p.getY(i), p.getZ(i)]);
		left = Math.min(left, q.x);
		right = Math.max(right, q.x);
		top = Math.min(top, q.y);
		bottom = Math.max(bottom, q.y);
	}
	return { left, right, top, bottom };
}

test('スマホで正方形の写真を作った直後と視点リセット後に全周に余白がある', () => {
	const s = fixture();
	s.setWorld(
		new World(makeMold({ width: 192, height: 192, kind: 'photo', mask: new Uint8Array(192 * 192).fill(255) })),
	);
	const start = bounds(s);
	s.view = { yaw: -0.54, pitch: -0.22, zoom: 2 };
	s.resetView();
	for (const b of [start, bounds(s)]) {
		assert.ok(b.left >= 15 && b.right <= 375 && b.top >= 80 && b.bottom <= 764, JSON.stringify(b));
		assert.ok(b.right - b.left > 315, JSON.stringify(b));
	}
});
test('標準の台所スポンジはスマホと PC で接写を維持する', () => {
	for (const [w, h, min, max] of [
		[390, 844, 0.85, 0.9],
		[1280, 800, 0.54, 0.63],
	]) {
		const s = fixture(w, h);
		s.setWorld(new World(makeMold()));
		const b = bounds(s),
			size = (b.right - b.left) / w;
		assert.ok(size >= min && size <= max, JSON.stringify(b));
	}
});
test('水平面の逆投影は平行、ほぼ平行、カメラ後方の交点を無効とする', () => {
	const s = fixture();
	// 操作では水平まで下がらないので、向きを直接置いて逆投影だけを確かめる。
	s.orientation = { yaw: 0, pitch: 0, zoom: 1 };
	s.orbit();
	assert.equal(s.plane(195, 422, 0), null);
	assert.equal(s.plane(195, 422.00001, 0), null);
	assert.equal(s.plane(195, 120, 0), null);
	const p = s.plane(195, 780, 0);
	assert.ok(p.every(Number.isFinite) && Math.abs(p[2]) < 1e-6);
	assert.ok(Math.abs(s.project(p).y - 780) < 1e-6);
});

test('画面を縦に戻しても手動の視点を保ち、撮影距離を幅に合わせる', () => {
	const s = fixture(1280, 800);
	s.setWorld(
		new World(makeMold({ width: 192, height: 192, kind: 'photo', mask: new Uint8Array(192 * 192).fill(255) })),
	);
	const view = { yaw: 0.54, pitch: 0.755, zoom: 1 };
	s.view = view;
	s.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 390, height: 844 });
	s.renderer = { setDrawingBufferSize() {} };
	s.resize();
	const b = bounds(s);
	assert.deepEqual(s.view, view);
	assert.ok(b.left >= 15 && b.right <= 375, JSON.stringify(b));
});

test('切れ端を離した原作に戻ると、角度と倍率と全頂点の投影範囲が元に戻る', () => {
	const s = fixture(1280, 800),
		original = new World(makeMold());
	s.setWorld(original);
	s.view = { yaw: 0.72, pitch: 0.49, zoom: 0.74 };
	assert.ok(original.tearBetween(original.cols[original.at(0.25, 0.5)], original.cols[original.at(0.75, 0.5)]));
	for (const n of original.nodes) n.x += n.col.part ? 1.35 : -1.35;
	s.build();
	const before = bounds(s),
		view = s.view;
	const saved = s.saveView();
	s.setWorld(new World(makeMold({ kind: 'photo', height: 192 })));
	s.view = { yaw: -0.13, pitch: 1.1, zoom: 1.45 };
	s.setWorld(original);
	s.restoreView(saved);
	assert.deepEqual(s.view, view);
	assert.deepEqual(bounds(s), before);
	assert.equal(s.customView, true);
});

test('原作を離れている間に画面比が変われば保存した向きで撮影距離を調整する', () => {
	const s = fixture(1280, 800),
		original = new World(makeMold({ kind: 'photo', height: 192 }));
	s.setWorld(original);
	const view = s.view,
		saved = s.saveView();
	s.setWorld(new World(makeMold()));
	s.view = { yaw: 1.1, pitch: 0.42, zoom: 0.75 };
	s.camera.aspect = 390 / 844;
	s.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 390, height: 844 });
	s.setWorld(original);
	s.restoreView(saved);
	assert.deepEqual(s.view, view);
	assert.equal(s.customView, false);
	const b = bounds(s);
	assert.ok(b.left >= 15 && b.right <= 375 && b.right - b.left > 315, JSON.stringify(b));
	s.resetView();
	assert.equal(s.view.yaw, 0.54);
});

test('工房は静止した後や、元の作品に戻った後も中央をつかめる', () => {
	const s = fixture(1280, 800),
		w = new World(makeMold(), { floor: true });
	s.setWorld(w);
	for (let i = 0; i < 300 && !w.sleeping; i++) w.step(1 / 60);
	assert.ok(w.sleeping);
	const choose = () => {
		const hit = s.pick(640, 400);
		assert.ok(hit && hit.id >= 0 && hit.id < w.cols.length && hit.layer === 2, '静止中のスポンジを選択');
		assert.equal(typeof s.surface.update, 'function');
	};
	choose();
	s.setWorld(new World(makeMold({ height: 192 })));
	s.setWorld(w);
	choose();
});

test('鑑賞は World や動的な表面を作らず、写真の型なしで描画してつかみを拒否する', () => {
	const s = fixture();
	const position = new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]);
	const normal = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
	const staticSurface = {
		position,
		rest: position,
		axis: normal,
		normal,
		uv: new Float32Array(6),
		index: new Uint16Array([0, 1, 2]),
		material: new Float32Array(9),
		state: new Float32Array(6),
	};
	const print = {
		kind: 'photo',
		mask: new Uint8Array([255]),
		pixels: new Uint8ClampedArray([225, 222, 221, 255]),
		width: 1,
		height: 1,
	};
	const frame = { mold: print, staticSurface, sleeping: true, cols: [], fibres: [], floor: null };
	let renders = 0;
	s.bench.shadows = () => {};
	s.renderer = {
		render() {
			renders++;
		},
	};
	s.water.render = () => {};
	s.threads = { render() {} };
	s.lens = { update() {} };
	s.setWorld(frame);
	s.render();
	s.view = { yaw: 1.2, pitch: 0.6, zoom: 1.2 };
	s.render();
	assert.equal(renders, 2);
	assert.equal(s.mesh.geometry.attributes.position.array, position);
	assert.equal(s.pick(195, 422), null);
	assert.equal(s.active, false);
});

test('狭く縦長のペインで最大まで引いても手前と奥の頂点が両方描画される', () => {
	for (const [width, height] of [[1280, 800], [280, 1400]]) {
		const s = fixture(width, height);
		s.setWorld(new World(makeMold()));
		assert.equal(s.camera.far, 130);
		s.view = { zoom: 0.45 };
		const p = s.mesh.geometry.attributes.position;
		const v = new T.Vector3();
		for (let i = 0; i < p.count; i++) {
			v.fromBufferAttribute(p, i).project(s.camera);
			assert.ok(v.z > -1 && v.z < 1, String(v.z));
		}
		if (width === 1280) assert.equal(s.camera.far, 130);
		s.resetView();
		assert.equal(s.camera.far, 130);
	}
});

test('視点は作業面より下に回らず、水平より少し上で止まる', () => {
	const s = fixture();
	for (const pitch of [-1.5, -0.3, 0, 0.05]) {
		s.view = { pitch };
		assert.equal(s.view.pitch, 0.075);
		assert.ok(s.camera.position.z > 0);
	}
	s.view = { pitch: 1.2 };
	assert.equal(s.view.pitch, 1.2);
});

test('背景ごとの初めの視点は、視点を戻したときに使う', () => {
	const s = fixture();
	for (const [index, room] of rooms.entries()) {
		s.setRoom(index);
		assert.equal(s.bench.room.value, index);
		s.view = { yaw: 2, pitch: 1.1 };
		s.resetView();
		assert.equal(s.view.pitch, room.pitch);
		assert.equal(s.customView, false);
	}
});
