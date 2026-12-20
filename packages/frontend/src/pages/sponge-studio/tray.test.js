// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { World } from './physics.js';
import { makeMold } from './mold.js';
import { brush, prepareMold } from './image.js';

const tray = (options = {}) => new World(makeMold(), { floor: 'empty', ...options });
const ticks = (w, count) => {
	for (let i = 0; i < count; i++) w.step(1 / 90);
};
const sum = (w) => {
	const t = w.totals();
	return t.water + t.floor + t.air;
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' ≠ ' + b);
const moment = (w, axis) => w.floor.points.reduce((s, p) => s + p.m * p[axis], 0) / w.totals().floor;

test('水場は任意。開いた工房の水たまりと滴はスポンジに触れるまで残る', () => {
	const bare = new World(makeMold());
	assert.equal(bare.pour(-2, 0, 1), 0);
	assert.equal(sum(bare), 0);
	const w = tray({ floor: true }),
		q = sum(w);
	assert.ok(w.floor.points.some((p) => p.m < 0.01) && q > 1);
	ticks(w, 90);
	assert.ok(w.sleeping);
	close(w.totals().floor, q);
	close(w.totals().water, 0);
	assert.ok(w.pour(12, 1, 1) === 0 && w.pour(1, NaN, 2) === 0);
});

test('浮いている間は吸わず、着地した区画だけが徐々に吸って重心が寄る', () => {
	const w = tray({ pos: [0, 0, 1] });
	const q = w.pour(1.5, 0, 1.9);
	close(q, 1.9);
	ticks(w, 15);
	close(w.totals().water, 0);
	let first,
		impact = false;
	for (let i = 0; i < 140; i++) {
		ticks(w, 1);
		close(sum(w), q);
		if (!first && w.totals().water) first = w.totals().water;
		if (w.floor.waves.length && w.events.some((e) => e.type === 'impact')) impact = true;
	}
	assert.ok(impact && first > 0 && first < w.totals().water && w.totals().water > 0.3);
	assert.ok(w.pieces()[0].center[0] > 0.02);
	assert.ok(w.cols.filter((c) => c.x < -0.5).every((c) => c.water < 1e-8));
});

test('写真の穴にある水も横の水も投影した影からは吸わない', () => {
	const m = makeMold({ width: 96, height: 96 });
	for (let j = 25; j < 71; j++) for (let i = 25; i < 71; i++) m.mask[j * 96 + i] = 0;
	const w = new World(m, { floor: 'empty' });
	const q = w.pour(0, 0, 0.65) + w.pour(2.95, 0, 0.35);
	ticks(w, 120);
	close(w.totals().floor, q);
	close(w.totals().water, 0);
});

test('小穴の中央では滴を吸いも押しもせず、縁を重ねてから吸う', () => {
	const m = makeMold({ width: 960, height: 600, radius: 0, kind: 'photo', thickness: 0.87 });
	brush(m, { x: 479.5, y: 299.5, radius: m.width * 0.035, tool: 'erase' });
	for (const face of [1, -1]) {
		const w = new World(prepareMold(m), { floor: 'empty' });
		const yaw = face === 1 ? 0 : 0.7,
			cs = Math.cos(yaw),
			sn = Math.sin(yaw);
		for (const n of w.nodes) {
			n.x = n.px = n.rx * cs - face * n.ry * sn;
			n.y = n.py = n.rx * sn + face * n.ry * cs;
			n.z = n.pz = (face === 1 ? n.rz : m.thickness - n.rz) + 0.012;
		}
		ticks(w, 75);
		const amount = w.pour(0, 0, face === 1 ? 0.072 : 0.008),
			p = w.floor.points[0];
		const id = w.at(0.615, 0.485),
			layer = face === 1 ? 2 : 0,
			start = w.position(id, layer);
		for (let i = 0; i < 36; i++) {
			ticks(w, 1);
			close(w.totals().floor, amount);
			close(w.totals().water, 0);
			assert.equal(p.node, null);
		}
		w.grab(1, id, layer);
		for (let i = 1; i <= 90; i++) {
			const d = i / 90;
			w.move(1, [start[0] + 0.52 * d * cs, start[1] + 0.52 * d * sn, start[2] - 0.04 * d]);
			ticks(w, 1);
			close(sum(w), amount);
			if (i <= 4) {
				close(w.totals().water, 0);
				assert.equal(p.node, null);
			}
		}
		w.release(1);
		ticks(w, 29);
		assert.ok(w.totals().water > amount * 0.5);
		close(sum(w), amount);
	}
});

test('飽和したスポンジでも、輪郭の外で触れていない滴に速度を渡さない', () => {
	const w = new World(makeMold({ radius: 0 }), { floor: 'empty', water: 1e3 });
	ticks(w, 75);
	const p = w.floor.add(w.mold.sx / 2 + 0.046, 0, 0.001);
	for (const n of w.nodes) n.py -= 0.009;
	w.floor.step(w, 1 / 90);
	assert.equal(p.vy, 0);
	assert.equal(p.node, null);
});

test('一列しかない細い輪郭では、真下の滴だけを吸う', () => {
	const m = makeMold({ width: 960, height: 600, kind: 'photo' });
	m.mask.fill(0);
	for (let y = 0; y < m.height; y++) m.mask.fill(255, y * m.width + 492, y * m.width + 508);
	const w = new World(m, { floor: 'empty' });
	ticks(w, 75);
	const x = w.position(w.at(0.52, 0.5), 0)[0];
	const gap = w.floor.add(x + 0.13, 0, 0.008),
		on = w.floor.add(x, 0.5, 0.008);
	w.awake();
	ticks(w, 28);
	assert.equal(gap.m, 0.008);
	assert.equal(gap.node, null);
	assert.equal(on.m, 0);
	close(sum(w), 0.016);
});

test('裏返した時は上の層から、横倒しなら側面から吸う', () => {
	for (const flipped of [true, false]) {
		const w = tray();
		for (const n of w.nodes) {
			n.y = n.py = flipped ? -n.ry : n.rz - 0.58;
			n.z = n.pz = flipped ? 1.16 - n.rz : 1.375 - w.dy / 2 - n.ry;
		}
		const q = w.pour(0, 0, 0.15);
		ticks(w, 6);
		close(sum(w), q);
		assert.ok(w.totals().water > 0.01 && w.cols.some((c) => c.water > 0 && w.nodes[c.n + (flipped ? 2 : 1)].z < 0.012));
	}
});

test('飽和していても水を押し分ける。接地面の速度で小さな滴も動く', () => {
	for (const q of [0.008, 0.85]) {
		const w = tray({ water: 1e4 });
		w.pour(0.12, 0, q);
		const before = moment(w, 'x');
		const id = w.at(0.5, 0.5),
			p = w.position(id);
		w.grab(1, id);
		for (let i = 1; i <= 30; i++) {
			w.move(1, [p[0] + i * 0.018, p[1], p[2] - 0.12]);
			ticks(w, 1);
		}
		close(w.totals().water, w.totals().cap);
		close(w.totals().floor, q);
		assert.ok(moment(w, 'x') - before > 0.07);
	}
});

test('押している間は吸い戻さず、離すと実際の床から戻る', () => {
	const w = tray();
	ticks(w, 65);
	const id = w.at(0.11, 0.74),
		q = w.wet(id, 6, 0.82);
	w.press(1, id, 0.98);
	let air = 0;
	for (let i = 0; i < 90; i++) {
		ticks(w, 1);
		const t = w.totals();
		close(sum(w), q);
		close(t.water + t.released, q);
		air = Math.max(air, t.air);
	}
	const t = w.totals();
	assert.ok(t.floor > 0.2 && air > 0.01);
	assert.ok(
		w.floor.points.some((p) => p.x < -2.19 || p.y < -1.37),
		'縁の外まで出る',
	);
	w.release(1);
	ticks(w, 315);
	close(sum(w), q);
	assert.ok(w.totals().water > t.water + 0.05);
	assert.ok(w.sleeping);
	close(w.totals().air, 0);
});

test('一方の切れ端だけが吸う。時間が経っても全ての水を保つ', () => {
	const w = tray();
	w.tearBetween(w.cols[w.at(0.2, 0.5)], w.cols[w.at(0.8, 0.5)]);
	const q = w.pour(-1.4, 0, 0.7);
	ticks(w, 90);
	const pieces = w.pieces().sort((a, b) => a.center[0] - b.center[0]);
	assert.ok(pieces[0].water > 0.2);
	close(pieces[1].water, 0);
	ticks(w, 45);
	close(sum(w), q);
});

test('二点の絞りと着水は位置別。器用の世界は回収後に拾えない', () => {
	for (const cut of [false, true]) {
		const w = tray({ floor: 'catch', water: 43 });
		const a = w.at(0.18, 0.5),
			b = w.at(0.82, 0.5);
		if (cut) w.tearBetween(w.cols[a], w.cols[b]);
		w.press(1, a, 0.95);
		w.press(2, b, 0.92);
		ticks(w, 65);
		const drops = w.events.filter((e) => e.type === 'drop');
		assert.ok(
			drops.some((e) => e.p[0] < -1) && drops.some((e) => e.p[0] > 1) && drops.every((e) => Math.abs(e.p[0]) > 0.61),
		);
		assert.ok(w.totals().air > 0);
		w.release(1);
		w.release(2);
		ticks(w, 145);
		const landed = w.events.filter((e) => e.type === 'land');
		assert.ok(landed.some((e) => e.p[0] < -1) && landed.some((e) => e.p[0] > 1));
		assert.equal(new Set(landed.map((e) => e.part)).size, cut ? 2 : 1);
		close(
			landed.reduce((s, e) => s + e.amount, 0),
			w.totals().released,
		);
		close(sum(w) + w.totals().released, 43);
		close(w.totals().floor, 0);
	}
});

test('上空で絞った水は下へ落ち、傾けると水たまりもトレー内を流れる', () => {
	const w = tray({ pos: [0, 0, 1.8], water: 54 });
	w.press(1, w.at(0.28, 0.5), 1);
	ticks(w, 9);
	assert.ok(w.totals().air > 0.03);
	close(w.totals().floor, 0);
	w.release(1);
	ticks(w, 95);
	close(sum(w), 54);
	close(w.totals().air, 0);
	const t = tray();
	t.pour(-2.9, -1.8, 0.85);
	ticks(t, 75);
	const before = moment(t, 'x');
	t.tilt = [0.7, 0];
	ticks(t, 70);
	assert.ok(moment(t, 'x') > before + 0.4);
	assert.ok(t.floor.points.every((p) => Math.abs(p.x) <= t.bounds.x && Math.abs(p.y) <= t.bounds.y));
});

test('上限で給水だけが止まり、長く混ぜても全水量が保存される', { timeout: 30000 }, () => {
	const levels = [];
	for (const rate of [20, 60, 120]) {
		const w = tray({ floor: true }),
			start = sum(w),
			dry = w.totals().dry;
		const q = w.pour(-2.8, 0, 10000);
		assert.ok(q > 2 && q < 250);
		close(w.pour(1, 1, 9), 0);
		let error = 0;
		for (let i = 0; i < rate * 6; i++) {
			if (i % rate === 0) {
				w.press(1, w.at(0.17, 0.57), 0.96);
				w.tilt = [i % (rate * 2) ? -0.45 : 0.45, -0.27];
			}
			if (i % rate === rate / 2) w.release(1);
			w.step(1 / rate);
			if (rate === 60) w.events.length = 0;
			error = Math.max(error, Math.abs(sum(w) - start - q));
		}
		close(error, 0);
		close(w.totals().dry, dry);
		assert.ok(w.cols.every((c) => c.water >= -1e-9 && c.water <= c.cap + 1e-9));
		levels.push(w.totals().water);
	}
	close(levels[0], levels[1]);
	close(levels[0], levels[2]);
});

test('最後の一滴がなくなれば、波も収まり工房の更新が止まる', () => {
	const w = tray();
	const q = w.pour(0, 0, 0.006);
	ticks(w, 150);
	close(q, w.totals().water);
	assert.equal(w.floor.points.length, 0);
	assert.ok(w.sleeping && !w.floor.active);
});

test('押して中央が浮いても、すぐ隣で接地していれば縁から水が流れ出す', () => {
	const w = tray(),
		id = w.at(0.12, 0.72);
	ticks(w, 60);
	const q = w.wet(id, 6, 0.74);
	w.press(1, id, 1);
	ticks(w, 76);
	const bottom = w.nodes[w.cols[id].n];
	assert.ok(bottom.z > 0.054 && w.nodes.some((n) => n.z < 0.006 && Math.hypot(n.x - bottom.x, n.y - bottom.y) < 1.1));
	const outside = w.floor.points.filter((p) => p.x < -2.27 || p.y < -1.45).reduce((a, p) => a + p.m, 0);
	assert.ok(outside > w.totals().released * 0.22, '外に出た水 ' + outside + ' / ' + w.totals().released);
	close(sum(w), q);
});

test('床が満水でも絞り出した水は残り、繰り返し濡らしても給水には上限がある', () => {
	const w = tray({ water: 1e3 });
	const q = w.totals().cap + w.pour(-2.8, -1, 1e3);
	const id = w.at(0.73, 0.57);
	for (let i = 0; i < 3; i++) {
		w.press(1, id, 0.9);
		ticks(w, 45);
		assert.equal(w.wet(id, 9), 0);
		close(sum(w), q);
		w.release(1);
		ticks(w, 42);
		close(sum(w), q);
	}
	assert.ok(w.totals().floor > 52);
});

test('着水前に描画イベントの上限を越えても回収とこぼれを全て計上', () => {
	const w = tray({ floor: 'catch', water: 39 });
	for (let i = 0; i < 520; i++) w.emit({ type: 'wet' });
	w.press('hand', w.at(0.29, 0.62), 1);
	ticks(w, 80);
	w.release('hand');
	ticks(w, 75);
	const landed = w.events.filter((e) => e.type === 'land').reduce((s, e) => s + e.amount, 0);
	assert.ok(landed > 1);
	close(sum(w) + landed, 39);
});

test('横倒しの側面で隣り合う二層の中間も吸い、飽和時は横へ押す', () => {
	for (const [h, y, saturated] of [
		[1.16, 0.29, false],
		[2.24, -0.56, false],
		[1.16, 0.29, true],
	]) {
		const w = new World(makeMold({ thickness: h }), { floor: 'empty', water: saturated ? 1e3 : 0 });
		for (const n of w.nodes) {
			n.y = n.py = n.rz - h * 0.5;
			n.z = n.pz = 1.375 - w.dy / 2 - n.ry;
			if (saturated) n.px -= 0.028;
		}
		const before = sum(w);
		w.pour(0, y, 0.008);
		ticks(w, 10);
		close(sum(w), before + 0.008);
		if (saturated) {
			close(w.totals().floor, 0.008);
			assert.ok(moment(w, 'x') > 0.01);
		} else close(w.totals().water, 0.008);
	}
});

test('浮いた中間層を飛び越えず、隣の区画や別片との間も吸わない', () => {
	const w = tray();
	w.tearBetween(w.cols[w.at(0.2, 0.5)], w.cols[w.at(0.8, 0.5)]);
	for (const n of w.nodes) n.z = n.pz = 1;
	const a = w.cols[w.at(0.27, 0.5)],
		b = w.cols[w.at(0.73, 0.5)];
	for (const [id, x, y] of [
		[a.n, -0.58, -0.58],
		[a.n + 2, -0.58, 0.58],
		[b.n, 0.58, 0.58],
		[a.n + 3, 0.58, -0.58],
	]) {
		Object.assign(w.nodes[id], { x, y, z: 0, px: x, py: y, pz: 0 });
	}
	for (const [x, y] of [
		[-0.58, 0],
		[0, 0.58],
		[0, -0.58],
	]) w.pour(x, y, 0.008);
	w.floor.step(w, 1 / 90);
	close(w.totals().water, 0);
	close(w.totals().floor, 0.024);
});

test('絞り元を押したままでも別の切れ端と同じ片の離れた区画なら待った後に吸える', () => {
	for (const split of [true, false]) {
		const w = tray();
		if (split) w.tearBetween(w.cols[w.at(0.2, 0.5)], w.cols[w.at(0.8, 0.5)]);
		ticks(w, 75);
		const a = w.at(0.38, 0.5),
			b = w.at(0.78, 0.5),
			source = w.cols[a];
		w.wet(a, 3, 0.74);
		w.press(1, a, 0.96);
		ticks(w, 43);
		const [x, y] = w.position(b, 0),
			before = sum(w);
		const drop = w.floor.add(x, y, 0.035, 0, 0, 0.35, source);
		ticks(w, 17);
		assert.ok(w.floor.points.includes(drop) && drop.m >= 0.035 && drop.hold > 0);
		ticks(w, 33);
		assert.ok(source.press > 0.9 && w.cols[b].water > 0.02);
		assert.ok(!w.floor.points.includes(drop));
		close(sum(w), before + 0.035);
	}
});

test('合流した床の水まで絞り元の待ち時間を引き継がない', () => {
	const w = tray(),
		a = w.at(0.25, 0.5),
		b = w.at(0.78, 0.5);
	ticks(w, 60);
	w.press(1, a, 0.96);
	ticks(w, 28);
	const [x, y] = w.position(b, 0);
	w.floor.add(x, y, 0.035, 0, 0, 0.35, w.cols[a]);
	w.floor.add(x + 0.01, y, 0.012);
	ticks(w, 5);
	close(sum(w), 0.047);
	assert.ok(w.cols[b].water > 0.008 && w.totals().floor >= 0.035);
});
