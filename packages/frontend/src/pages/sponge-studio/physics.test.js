// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { makeMold } from './mold.js';
import { World, cutValue } from './physics.js';

const make = () => new World(makeMold());
const tick = (w, n = 50) => {
	for (let i = 0; i < n; i++) w.step(1 / 60);
};

function maskedWorld(contains) {
	const width = 120,
		height = 120;
	const mask = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			if (contains((x + 0.5) / width, (y + 0.5) / height)) mask[y * width + x] = 255;
		}
	return new World(makeMold({ width, height, mask }));
}

function pull(w, a, b, d = 1.65) {
	const p = w.position(a),
		q = w.position(b);
	const dx = q[0] - p[0],
		dy = q[1] - p[1],
		l = Math.hypot(dx, dy) || 1;
	w.grab(1, a);
	w.grab(2, b);
	for (let k = 1; k <= 35; k++) {
		w.move(1, [p[0] - ((dx / l) * k * d) / 35, p[1] - ((dy / l) * k * d) / 35, p[2] + 0.22]);
		w.move(2, [q[0] + ((dx / l) * k * d) / 35, q[1] + ((dy / l) * k * d) / 35, q[2] + 0.22]);
		w.step(1 / 60);
	}
	w.release(1);
	w.release(2);
	tick(w, 20);
}

test('押した場所がくぼみ、離すと反発して元の厚みに近づく', () => {
	const w = make();
	tick(w, 16);
	const c = w.at(0.5, 0.5),
		far = w.at(0.08, 0.18),
		h = w.thickness(c);
	w.press(1, c, 1);
	tick(w, 12);
	assert.ok(w.thickness(c) < 0.64 * h);
	assert.ok(w.thickness(far) > 0.85 * h);
	w.release(1);
	tick(w, 65);
	assert.ok(Math.abs(w.thickness(c) - h) < 0.08);
	assert.equal(w.pieces().length, 1);
});
test('ぬれた場所を絞るとそこから水が出る。消えたり増えたりしない', () => {
	const w = make(),
		c = w.at(0.31, 0.53);
	const input = w.wet(c, 8, 0.85);
	assert.ok(input > 4 && input <= 8);
	assert.ok(w.cols[c].water > w.cols[w.at(0.95, 0.53)].water);
	w.press(1, c, 1);
	tick(w, 40);
	w.release(1);
	const { water, released } = w.totals();
	assert.ok(released > 0.15 && water > 0);
	assert.ok(Math.abs(water + released - input) < 1e-4);
	assert.ok(w.events.some((e) => e.type === 'drop'));
});
test('二点を引くと分かれ、両方とも再度つかめる。含水と乾燥質量を分ける', () => {
	const w = make();
	const input = w.wet(w.at(0.18, 0.4), 9, 0.8),
		before = w.totals();
	pull(w, w.at(0.2, 0.51), w.at(0.8, 0.51));
	assert.equal(w.pieces().length, 2);
	const parts = w.pieces().sort((a, b) => b.water - a.water);
	assert.ok(parts[0].water > parts[1].water * 2);
	assert.ok(parts.every((p) => p.dry / before.dry >= 0.45 && p.dry / before.dry <= 0.55));
	pull(w, w.at(0.24, 0.25), w.at(0.24, 0.78));
	assert.equal(w.pieces().length, 3);
	const { dry, water, released } = w.totals();
	assert.ok(Math.abs(dry - before.dry) < 1e-4);
	assert.ok(Math.abs(water + released - input) < 1e-4);
	assert.ok(w.events.filter((e) => e.type === 'rip').length >= 2);
});
test('最初から離れた領域を別々の塊として素材座標で選べる', () => {
	const w = maskedWorld((u, v) => (u < 0.25 || u > 0.75) && v > 0.2 && v < 0.8);
	assert.equal(w.pieces().length, 2);
	assert.notEqual(w.partAt(0.15, 0.5), w.partAt(0.85, 0.5));
	for (const c of w.cols) assert.equal(w.partAt(c.u, c.v), c.part);
});
test('U字の腕を引いて分かれた三つの塊を個別に選び、投げられる', () => {
	const w = maskedWorld((u, v) => u < 0.23 || u > 0.77 || v > 0.76);
	pull(w, w.at(0.12, 0.18), w.at(0.12, 0.68));
	assert.equal(w.pieces().length, 3);
	const left = w.at(0.12, 0.18),
		right = w.at(0.88, 0.18),
		base = w.at(0.5, 0.87);
	assert.equal(new Set([left, right, base].map((id) => w.cols[id].part)).size, 3);
	for (const c of w.cols) assert.equal(w.partAt(c.u, c.v), c.part);
	const rightNode = w.nodes[w.cols[right].n],
		leftNode = w.nodes[w.cols[left].n];
	const velocityReferences = (n) => [n.px, n.py, n.pz];
	const rightBefore = velocityReferences(rightNode),
		leftBefore = velocityReferences(leftNode);
	w.grab('throw', left);
	w.release('throw', [5, 0, 0]);
	assert.notDeepEqual(velocityReferences(leftNode), leftBefore);
	assert.deepEqual(velocityReferences(rightNode), rightBefore);

	const rightPart = w.partAt(0.88, 0.18),
		basePart = w.partAt(0.5, 0.87);
	assert.ok(w.tearBetween(w.cols[w.at(0.12, 0.07)], w.cols[w.at(0.12, 0.35)]));
	assert.equal(w.pieces().length, 4);
	assert.equal(w.partAt(0.88, 0.18), rightPart);
	assert.equal(w.partAt(0.5, 0.87), basePart);
	for (const c of w.cols) assert.equal(w.partAt(c.u, c.v), c.part);
});
test('同じ物理セル内でも素材座標は曲がった切断線に沿って塊を選ぶ', () => {
	const w = make();
	assert.ok(w.tearBetween(w.cols[w.at(0.2, 0.5)], w.cols[w.at(0.8, 0.5)]));
	const [cut] = w.cuts,
		v = 0.37,
		y = (0.5 - v) * w.mold.sy;
	let lo = 0.4,
		hi = 0.6;
	for (let i = 0; i < 32; i++) {
		const mid = (lo + hi) / 2;
		if (cutValue(cut, (mid - 0.5) * w.mold.sx, y) > 0) hi = mid;
		else lo = mid;
	}
	assert.equal(Math.floor(lo * w.nx), Math.floor(hi * w.nx));
	assert.equal(w.partAt(lo, v), cut.from);
	assert.equal(w.partAt(hi, v), cut.to);
});

// 切り口を引いた状態から二片を保持し、繊維のない対照と変位を比べる。
function splitAndHold(offset, threads = true) {
	const w = make(),
		a = w.at(0.32, 0.5),
		b = w.at(0.68, 0.5);
	assert.ok(w.tearBetween(w.cols[a], w.cols[b]));
	if (!threads) w.fibres.length = 0;
	for (const n of w.nodes) n.x = n.px = n.x + Math.sign(n.rx) * offset;
	w.grab(1, a);
	w.grab(2, b);
	return w;
}

test('裂け目の中央から両端へ繊維が切れ、張力でたわんだ両片が戻る', () => {
	const w = splitAndHold(0.26),
		free = splitAndHold(0.26, false);
	const seam = w.fibres.slice();
	assert.ok(seam.length > 0);
	const gap = (world) =>
		seam.reduce((sum, f) => sum + Math.abs(world.position(f.b, 1)[0] - world.position(f.a, 1)[0]), 0) / seam.length;
	let peak = 0,
		staged = false,
		last = 0;
	for (let i = 0; i < 60; i++) {
		w.step(1 / 90);
		free.step(1 / 90);
		const held = seam.filter((f) => f.remaining === 1);
		if (held.length) last = i;
		if (held.length && held.length < seam.length && held.every((f) => Math.abs(w.cols[f.a].y) > 0.38)) {
			staged = true;
			assert.ok(held.some((f) => f.tension > 0));
		}
		peak = Math.max(peak, gap(free) - gap(w));
	}
	const final = gap(free) - gap(w);
	assert.ok(peak > 0.015 && Math.abs(final) < peak * 0.6);
	assert.ok(staged && last > 9 && last < 36);
	assert.ok(!w.fibres.length && seam.every((f) => !f.remaining));
	assert.equal(w.events.filter((e) => e.type === 'rip').length, 1);
});

test('たるんだ繊維では加速せず、張ったままでも切れ端同士で水を渡さない', () => {
	const w = splitAndHold(0),
		free = splitAndHold(0, false);
	for (let i = 0; i < 4; i++) {
		w.step(1 / 90);
		free.step(1 / 90);
	}
	assert.deepEqual(
		w.nodes.map((n) => [n.x, n.y, n.z]),
		free.nodes.map((n) => [n.x, n.y, n.z]),
	);
	const wet = splitAndHold(0.2);
	wet.wet(wet.at(0.46, 0.5), 2, 0.44);
	for (let i = 0; i < 14; i++) wet.step(1 / 90);
	assert.ok(wet.fibres.some((f) => f.tension > 0));
	assert.ok(wet.pieces().some((p) => p.water === 0));
	assert.ok(Math.abs(wet.totals().water - 2) < 1e-7);
});

test('切断線の片端が強く伸びた状態なら、その側から繊維が切れる', () => {
	const w = make(),
		a = w.at(0.32, 0.5),
		b = w.at(0.68, 0.5);
	const edge = w.cell(w.nx / 2, 1);
	for (let k = 0; k < 3; k++) {
		const n = w.nodes[edge.n + k];
		n.x = n.px = n.rx + 0.14;
	}
	assert.ok(w.tearBetween(w.cols[a], w.cols[b]));
	const fibers = w.fibres.slice();
	for (let i = 0; i < 10; i++) w.step(1 / 90);
	const near = fibers.filter((f) => f.b === edge.id);
	const far = fibers.filter((f) => w.cols[f.b].y < 0);
	assert.ok(near.length && far.length);
	assert.ok(near.every((f) => f.remaining < 1) && far.every((f) => f.remaining === 1));
});

test('急な引き離しで繊維を解放し、持ち直しと投げの後もトレー内に収まる', () => {
	const w = splitAndHold(1.34);
	w.step(1 / 90);
	assert.ok(w.fibres.every((f) => f.remaining < 1 && !f.tension));
	w.release(1, [16, 13, 3]);
	w.release(2, [-16, -13, 6]);
	w.grab(3, w.at(0.4, 0.5));
	w.turn(3, 3.4);
	tick(w, 5);
	w.release(3);
	tick(w, 60);
	assert.ok(
		!w.fibres.length &&
			w.nodes.every((n) => Math.abs(n.x) <= w.bounds.x && Math.abs(n.y) <= w.bounds.y && n.z >= 0 && n.z <= w.bounds.z),
	);
});
test('短い引っ張りはちぎれず、二本指を寄せれば絞れる', () => {
	const w = make();
	w.fill(56);
	const a = w.at(0.16, 0.5),
		b = w.at(0.84, 0.5);
	w.grab('a', a);
	w.grab('b', b);
	w.move('a', [-0.5, 0, 0.9]);
	w.move('b', [0.5, 0, 0.9]);
	tick(w, 20);
	assert.ok(w.totals().released > 0);
	w.release('b');
	assert.equal(w.grips.size, 1);
	w.cancel();
	assert.equal(w.grips.size, 0);
	tick(w, 32);
	assert.equal(w.pieces().length, 1);
});
test('ねじった両端で表の向きが変わり、放すとねじれがほどける', () => {
	const w = make();
	const a = w.at(0.14, 0.5),
		b = w.at(0.86, 0.5);
	w.grab(1, a);
	w.grab(2, b);
	w.turn(2, 1.6);
	tick(w, 24);
	const slope = (x) => w.position(w.at(x, 0.32))[2] - w.position(w.at(x, 0.68))[2];
	assert.ok(Math.abs(slope(0.86) - slope(0.14)) > 0.2);
	w.cancel();
	tick(w, 90);
	assert.ok(Math.abs(slope(0.86) - slope(0.14)) < 0.19);
});
test('投げた塊は壁と底に収まり、傾きで横に滑る', () => {
	const w = make();
	const c = w.at(0.55, 0.55);
	const x = w.position(c)[0];
	w.tilt = [0.7, 0];
	tick(w, 40);
	assert.ok(w.position(c)[0] > x + 0.12);
	w.grab(1, c);
	w.move(1, [0, 0, 2]);
	tick(w, 8);
	w.release(1, [-14, 4, 6]);
	tick(w, 90);
	assert.ok(w.events.some((e) => e.type === 'impact'));
	for (const n of w.nodes) assert.ok(Number.isFinite(n.x + n.y + n.z) && Math.abs(n.x) <= w.bounds.x + 0.001 && n.z >= -0.001);
});

function collisionParticles(w, positions) {
	assert.ok(w.tearBetween(w.cols[w.at(0.2, 0.5)], w.cols[w.at(0.8, 0.5)]));
	const [left, right] = w.pieces();
	return positions.map(([piece, index, x, y, z]) => {
		const id = (piece === 0 ? left : right).cols[index];
		return Object.assign(w.nodes[w.cols[id].n], { x, y, z });
	});
}

test('同じハッシュセルの先頭にある別の塊の粒子とも衝突する', () => {
	const w = make(),
		r = Math.min(w.dx, w.dy) * 1.08;
	const [a, b, c] = collisionParticles(w, [
		[0, 0, 0, 0, 0],
		[1, 0, 0.95 * r, 0.95 * r, 0.95 * r],
		[1, 1, 0.2 * r, 0, 0],
	]);
	w.nodes = [a, b, c];
	w.collidePieces();
	assert.ok(c.x - a.x > 0.2 * r);
	assert.deepEqual([b.x, b.y, b.z], [0.95 * r, 0.95 * r, 0.95 * r]);
});
test('別の塊の粒子が完全に重なっていても有限な距離に離れる', () => {
	const w = make();
	const [a, b] = collisionParticles(w, [
		[0, 0, 0, 0, 1],
		[1, 0, 0, 0, 1],
	]);
	w.nodes = [a, b];
	w.collidePieces();
	const gap = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
	assert.ok(Number.isFinite(gap) && gap > 0);
	assert.deepEqual([a.x + b.x, a.y + b.y, a.z + b.z], [0, 0, 2]);
});
test('不規則な刻みと中断、急な向きの変化でも発散しない', () => {
	const w = make();
	w.fill(23);
	for (let i = 0; i < 125; i++) {
		if (i % 10 === 0) w.press(2, w.at((i % 37) / 38, 0.5), 0.96);
		if (i % 10 === 7) w.cancel();
		w.tilt = [Math.cos(i), Math.sin(i)];
		w.step([0, 0.001, 0.02, 0.2, 0.012][i % 5]);
	}
	assert.ok(w.nodes.every((n) => Number.isFinite(n.x + n.y + n.z)));
	const t = w.totals();
	assert.ok(Math.abs(t.water + t.released - 23) < 1e-4);
});
