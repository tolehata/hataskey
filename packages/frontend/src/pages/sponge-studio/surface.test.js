// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { makeMold } from './mold.js';
import { World } from './physics.js';
import { hasSurface, makeSurface } from './surface.js';

function closed(s) {
	const edges = new Map();
	for (let k = 0; k < s.index.length; k += 3) {
		const a = s.index[k],
			b = s.index[k + 1],
			c = s.index[k + 2];
		assert.equal(s.part[a], s.part[b]);
		assert.equal(s.part[a], s.part[c]);
		for (const [i, j] of [
			[a, b],
			[b, c],
			[c, a],
		]) {
			const key = i * s.part.length + j;
			edges.set(key, (edges.get(key) || 0) + 1);
		}
	}
	for (const [key, n] of edges) {
		assert.equal(n, 1);
		assert.equal(edges.get((key % s.part.length) * s.part.length + Math.floor(key / s.part.length)), 1);
	}
}

test('曲面の表裏と側面が閉じ、押した場所の素材座標が変わらない', () => {
	const w = new World(makeMold()),
		s = makeSurface(w);
	closed(s);
	const uv = s.uv.slice();
	let center = -1;
	for (let i = 0; i < s.part.length; i++) {
		if (Math.hypot(s.uv[2 * i] - 0.5, s.uv[2 * i + 1] - 0.5) < 0.01 && s.rest[3 * i + 2] > 1) center = i;
	}
	assert.ok(center >= 0);
	w.wet(w.at(0.5, 0.5), 4);
	w.press(0, w.at(0.5, 0.5), 1);
	for (let i = 0; i < 12; i++) w.step(1 / 60);
	s.update();
	assert.ok(s.position[3 * center + 2] < 0.8);
	assert.ok(s.state[2 * center] > 0.1);
	assert.deepEqual(s.uv, uv);
});
test('穴、隆起、切り口を保ち、切れ端を動かしても別の塊を引かない', () => {
	const m = makeMold({ kind: 'photo' });
	for (let i = 0; i < m.mask.length; i++) {
		const u = ((i % m.width) + 0.5) / m.width,
			v = (Math.floor(i / m.width) + 0.5) / m.height;
		if (Math.hypot(u - 0.5, v - 0.5) < 0.14) m.mask[i] = 0;
		if (Math.hypot(u - 0.25, v - 0.5) < 0.1) m.relief[i] = 1.6;
	}
	const w = new World(m);
	assert.ok(w.tearBetween(w.cols[w.at(0.2, 0.45)], w.cols[w.at(0.8, 0.55)]));
	const s = makeSurface(w);
	closed(s);
	const before = s.position.slice();
	for (const n of w.nodes) if (n.col.part === 1) n.x += 2;
	s.update();
	assert.ok(s.position.some((v, i) => i % 3 === 2 && v > 1.7));
	for (let i = 0; i < s.part.length; i++) {
		assert.ok(Math.hypot(s.uv[2 * i] - 0.5, s.uv[2 * i + 1] - 0.5) > 0.12);
		assert.ok(Math.abs(s.position[3 * i] - before[3 * i] - (s.part[i] === 1 ? 2 : 0)) < 1e-4);
	}
});

test('繰り返し裂いても交点を閉じ、離れた部分の微細な凹凸を動かさない', () => {
	const w = new World(makeMold());

	function patch(s) {
		const result = [];
		for (let i = 0; i < s.part.length; i++) {
			const u = s.uv[i * 2],
				v = s.uv[i * 2 + 1];
			if (u > 0.22 && u < 0.27 && v > 0.72 && v < 0.77 && s.rest[3 * i + 2] > 1) result.push(s.rest[3 * i + 2]);
		}
		return result.sort();
	}

	const before = patch(makeSurface(w));
	assert.ok(before.length > 0);
	for (const [u, v, x, y] of [
		[0.22, 0.5, 0.78, 0.5],
		[0.25, 0.25, 0.25, 0.75],
		[0.75, 0.25, 0.75, 0.75],
	]) {
		assert.ok(w.tearBetween(w.cols[w.at(u, v)], w.cols[w.at(x, y)]));
	}
	const s = makeSurface(w);
	closed(s);
	assert.equal(new Set(s.part).size, 4);
	assert.deepEqual(patch(s), before);
});

test('折り返した時、表の法線が世界座標の下を向く', () => {
	const w = new World(makeMold()),
		s = makeSurface(w);
	const i = s.part.findIndex(
		(_, i) => s.rest[i * 3 + 2] > 1 && Math.abs(s.rest[i * 3]) < 0.03 && Math.abs(s.rest[i * 3 + 1]) < 0.03,
	);
	assert.ok(i >= 0);
	assert.ok(s.normal[3 * i + 2] > 0.96);
	for (const n of w.nodes) {
		n.y = -n.y;
		n.z = 2 - n.z;
	}
	s.update();
	assert.ok(s.normal[3 * i + 2] < -0.96);
	assert.ok(s.normal.every(Number.isFinite));
});

test('公開時と同じく実寸へ換算してから物理24分割・表面144分割の短辺を丸める', () => {
	// ピクセル比を先に掛けると22.5→23になる。工房と公開検査では両方とも22になる。
	const full = (width, height) => new World(makeMold({ width, height, kind: 'photo', radius: 0, thickness: 0.87 }));
	assert.equal(full(16, 15).ny, 22);
	const mesh = makeSurface(full(32, 5));
	const centers = new Set();
	for (let i = 0; i < mesh.uv.length; i += 2) {
		if (mesh.uv[i] > 0.45 && mesh.uv[i] < 0.55 && mesh.uv[i + 1] > 0.01 && mesh.uv[i + 1] < 0.99) centers.add(mesh.uv[i + 1]);
	}
	assert.equal(centers.size, 22);
});

test('物理の全区画に残る市松模様も描画面がなければ拒否し、1点でも残れば閉じた立体にできる', () => {
	const mask = new Uint8Array(288 * 288);
	for (let i = 0; i < mask.length; i++) {
		if ((i + Math.floor(i / 288)) % 2 === 0) mask[i] = 255;
	}
	const make = () => new World(makeMold({ width: 288, height: 288, mask, kind: 'photo' }));
	const empty = make();
	assert.equal(empty.cols.length, 24 * 24);
	assert.equal(hasSurface(empty.mold), false);
	assert.throws(() => makeSurface(empty), { code: 'photoTooThin' });
	// 最後のサンプルだけが閾値以上。走査が最終行・最終列に届くことも確かめる。
	mask[mask.length - 2] = 255;
	const visible = make();
	assert.equal(hasSurface(visible.mold), true);
	const surface = makeSurface(visible);
	assert.ok(surface.index.length > 0);
	assert.ok(surface.position.every(Number.isFinite));
	closed(surface);
});
