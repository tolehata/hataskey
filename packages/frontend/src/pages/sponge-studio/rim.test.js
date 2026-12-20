// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cloneMold, makeMold } from './mold.js';
import { World } from './physics.js';
import { makeSurface } from './surface.js';
import { photoField, prepareMold } from './image.js';

function ring(n) {
	const m = makeMold({
		width: n,
		height: n,
		thickness: 0.87,
		kind: 'photo',
		pixels: new Uint8ClampedArray(4 * n * n).fill(255),
	});
	for (let p = 0; p < m.mask.length; p++) {
		const r = Math.hypot((p % n) + 0.5 - n / 2, ((p / n) | 0) + 0.5 - n / 2);
		m.mask[p] = Math.max(0, Math.min(255, 255 * (0.5 + Math.min(r - 0.17 * n, 0.43 * n - r))));
		m.relief[p] = m.mask[p] >= 128 ? 1.63 : 0.31;
	}
	return m;
}

function* topEdge(s) {
	for (let k = s.wallStart + 6 * s.layers - 3; k < s.index.length; k += 6 * s.layers) yield s.index[k];
}

test('透過した外周と穴の高さが物理の厚み、乾燥質量、保水量に影響しない', () => {
	const m = ring(37),
		copy = cloneMold(m);
	for (let i = 0; i < m.mask.length; i++) if (m.mask[i] < 128) copy.relief[i] = 2;
	const w = new World(m),
		other = new World(copy);
	assert.ok(w.cols.every((c) => Math.abs(c.h - 1.63 * 0.87) < 1e-6));
	assert.deepEqual(w.totals(), other.totals());
	assert.equal(w.cell(12, 12), undefined);
});

test('切り抜きの縁と穴で、面取りと細かな粗さだけが残る', () => {
	const m = ring(960),
		s = makeSurface(new World(m));
	let outer = 0,
		inner = 0,
		max = 0;
	for (const i of topEdge(s)) {
		const r = Math.hypot(s.uv[2 * i] - 0.5, s.uv[2 * i + 1] - 0.5);
		if (Math.abs(r - 0.17) < 0.01) inner++;
		else if (Math.abs(r - 0.43) < 0.01) outer++;
		else assert.fail('輪郭が変わった');
		max = Math.max(max, Math.abs(s.rest[3 * i + 2] - (1.63 * 0.87 - 0.085)));
	}
	assert.ok(inner > 100 && outer > 300);
	assert.ok(max < 0.00401, '高さのずれ ' + max);
});

test('細い線の両端が画素の外に出ても隣の飛び地を拾わず、線に沿う勾配が残る', () => {
	const m = makeMold({ width: 960, height: 160, radius: 0 });
	for (let i = 0; i < m.mask.length; i++) {
		const x = i % 960,
			y = (i / 960) | 0;
		if (x === 123) m.relief[i] = 0.55 + (0.25 * y) / 160;
		else if (x === 127 || x === 128) m.relief[i] = 2.1;
		else if (x < 160) m.mask[i] = 0;
	}
	const s = makeSurface(new World(m));
	let left = 0,
		right = 0;
	for (const i of topEdge(s)) {
		const u = s.uv[2 * i] * 960,
			v = s.uv[2 * i + 1];
		if (u > 130 || v < 0.1 || v > 0.9) continue;
		if (u < 123) left++;
		else right++;
		const expected = (0.55 + 0.25 * v) * m.thickness - 0.085;
		assert.ok(Math.abs(s.rest[3 * i + 2] - expected) < 0.012, '縁 ' + u + ' の高さ ' + s.rest[3 * i + 2]);
	}
	assert.ok(left > 20 && right > 20);
});

test('格子の境目では残った画素の重みを正規化し、内側は線形に補間する', () => {
	const m = makeMold({ width: 8, height: 4, radius: 0, thickness: 1 });
	for (let i = 0; i < m.mask.length; i++) {
		const x = i % 8,
			y = (i / 8) | 0;
		if (x < 3) m.mask[i] = 0;
		m.relief[i] = (x === 3 ? 0.5 : 1.5) + 0.1 * y;
	}
	const w = new World(m, { grid: 8 });
	// 境目 x=3 の左右 .32 ピクセルと中心を測る。左は削除済みなので x=3 と同じ。
	assert.ok(Math.abs(w.cell(3, 2).h - (0.7 + 0.32 / 3)) < 1e-6);
	assert.ok(Math.abs(w.cell(4, 2).h - (1.7 - 0.32 / 3)) < 1e-6);
});

test('写真の縁を押してからちぎっても質量と水量が保たれ、断面の粗さだけが増す', () => {
	const w = new World(prepareMold(ring(128)), { water: 36 }),
		s = makeSurface(w);
	const before = w.totals(),
		edge = w.at(0.995, 0.5);
	const i = [...topEdge(s)].find((j) => s.uv[2 * j] > 0.99 && Math.abs(s.uv[2 * j + 1] - 0.5) < 0.015);
	assert.ok(i !== undefined);
	const z = s.position[3 * i + 2];
	w.press(1, edge, 1);
	for (let k = 0; k < 18; k++) w.step(1 / 60);
	s.update();
	assert.ok(s.position[3 * i + 2] < z - 0.3);
	w.release(1);
	assert.ok(w.tearBetween(w.cols[w.at(0.02, 0.5)], w.cols[edge]));
	const cut = makeSurface(w),
		after = w.totals();
	assert.ok(cut.position.every(Number.isFinite));
	assert.equal(after.dry, before.dry);
	assert.equal(after.cap, before.cap);
	assert.ok(Math.abs(after.water + after.released - before.water) < 1e-6);
	let rough = 0;
	for (const j of topEdge(cut)) {
		const rip = cut.material[3 * j + 1],
			noise = Math.abs(cut.rest[3 * j + 2] - (1.63 * 0.87 - (rip ? 0.025 : 0.085)));
		assert.ok(noise < (rip ? 0.01801 : 0.00401));
		if (rip && noise > 0.01) rough++;
	}
	assert.ok(rough > 10);
});

// α127の1画素は、周りのα255との補間だけで判定すると見過ごしやすい。
// 斜めの隙間では、対角に接する2画素の高さも混ざらないことを確かめる。
for (const [name, transpose, slope] of [
	['縦', false, 0],
	['横', true, 0],
	['斜め', false, 1],
]) {
	test(name + '1画素の隙間を隔てた飛び地を盛っても本体の縁が変わらない', () => {
		const width = transpose ? 160 : 960,
			height = transpose ? 960 : 160,
			rgba = new Uint8ClampedArray(width * height * 4);
		const axis = (x, y) => (transpose ? y : x - slope * y),
			gap = slope ? 122 : 124,
			end = slope ? 125 : 127;
		for (let p = 0; p < width * height; p++) {
			const d = axis(p % width, (p / width) | 0);
			rgba[4 * p + 3] = d === gap ? 127 : d <= end || d >= 160 ? 255 : 0;
		}
		const field = photoField(rgba, width, height);
		field.relief.fill(0.55);
		const before = makeSurface(new World(prepareMold(field)));
		for (let p = 0; p < width * height; p++) {
			const d = axis(p % width, (p / width) | 0);
			if (d > gap && d <= end) field.relief[p] = 2.1;
		}
		const after = makeSurface(new World(prepareMold(field)));
		let checked = 0,
			changed = 0;
		for (const i of topEdge(before)) {
			const u = before.uv[2 * i],
				v = before.uv[2 * i + 1];
			if (Math.abs(axis(u * width, v * height) - end) > 2 || Math.abs((transpose ? u : v) - 0.5) > 0.3) continue;
			checked++;
			if (before.rest[3 * i + 2] !== after.rest[3 * i + 2]) changed++;
		}
		assert.ok(checked > 20);
		assert.equal(changed, 0, checked + '点中' + changed + '点が変化');
	});
}
