// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { makeMold } from './mold.js';
import { World } from './physics.js';

// 列ごとの上下の向きは、全体の裏返しで変わる。
// 同じ面にある隣接二辺と厚み方向の三重積なら、全体をどう回しても符号は変わらない。
function deformation(w) {
	const error = w.links
		.map(({ a, b, len }) => Math.abs(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / len - 1))
		.sort((a, b) => a - b);
	let count = 0,
		negative = 0,
		min = Infinity;
	for (const c of w.cols) for (const i of [-1, 1]) for (const j of [-1, 1]) {
				const x = w.cell(c.i + i, c.j),
					y = w.cell(c.i, c.j + j);
				if (x?.part !== c.part || y?.part !== c.part) continue;
				for (let z = 0; z < 3; z++) {
					const p = w.nodes[c.n + z],
						diff = (q) => [q.x - p.x, q.y - p.y, q.z - p.z];
					const [ax, ay, az] = diff(w.nodes[x.n + z]),
						[bx, by, bz] = diff(w.nodes[y.n + z]);
					const [cx, cy, cz] = diff(w.nodes[c.n + (z === 2 ? 0 : 2)]);
					const volume =
						(((ay * bz - az * by) * cx + (az * bx - ax * bz) * cy + (ax * by - ay * bx) * cz) *
							i *
							j *
							(z === 2 ? 1 : z === 0 ? -1 : -2)) /
						(w.dx * w.dy * c.h);
					min = Math.min(min, volume);
					if (volume <= 0) negative++;
					count++;
				}
			}
	return { inverted: negative / count, min, p90: error[Math.floor(0.9 * error.length)], max: error.at(-1) };
}

const frames = (w, n) => {
	for (let i = 0; i < n; i++) w.step(1 / 60);
};

function pull(w, a, b, { u = 0.37, angle = 0, ramp = 1, v = 0.5, layer = 2 } = {}) {
	frames(w, 70);
	const ids = [w.at(u, v), w.at(1 - u, v)];
	ids.forEach((id, i) => w.grab(i, id, layer));
	w.grips.get(0).noRip = true;
	for (let i = 1; i <= 40; i++) {
		const amount = Math.min(i / ramp, 1);
		[a, b].forEach((target, key) => {
			const start = w.grips.get(key).start;
			w.move(
				key,
				target.map((p, k) => start[k] + (p - start[k]) * amount),
			);
		});
		w.turn(1, angle * amount);
		w.step(1 / 60);
	}
	return ids;
}

function recovered(w) {
	const d = deformation(w);
	assert.ok(d.min > 0.6 && d.p90 < 0.02 && d.max < 0.08, JSON.stringify(d));
	assert.ok(w.nodes.every((n) => Number.isFinite(n.x + n.y + n.z + n.px + n.py + n.pz)));
}

for (const [label, a, b, options] of [
	['強い絞り', [-0.13, 0.02, 1.25], [0.13, 0.02, 1.25]],
	['二本指のねじり', [-0.12, -0.7, 1.25], [0.12, 0.7, 1.5]],
	['指を交差させる', [0.28, -0.78, 1.24], [-0.28, 0.78, 1.55]],
	['ゆっくり交差させる', [0.28, -0.78, 1.24], [-0.28, 0.78, 1.55], { ramp: 14 }],
	['片手でひねる', [-1.58, 0.02, 1.27], [1.7, -0.14, 1.26], { u: 0.14, angle: 3.25, ramp: 11 }],
	['片端を持ち上げてひねる', [-1.2, 0.04, 1.05], [1.2, 0.01, 2.2], { u: 0.19, angle: 1.6, ramp: 16 }],
	['裏からつかんでひねる', [0.28, -0.78, 0.5], [-0.28, 0.78, 0.5], { u: 0.34, angle: 2.7, layer: 0 }],
]) test(label + '。把持中の貫通を抑え、離して3秒以内にほどけて静止する', () => {
		const w = new World(makeMold());
		const ids = pull(w, a, b, options);
		const held = deformation(w);
		const contact = () => ids.map((id) => w.position(id, options?.layer));
		const before = contact();
		const thickness = w.thickness(w.at(0.5, 0.5));
		w.release(0);
		w.release(1);
		assert.deepEqual(contact(), before);
		frames(w, 180);
		recovered(w);
		assert.equal(w.sleeping, true);
		assert.ok(held.inverted < 0.03, JSON.stringify(held));
		if (label === '強い絞り') assert.ok(thickness < 0.8 * w.mold.thickness, String(thickness));
		if (label === '指を交差させる') {
			const [p, q] = contact();
			assert.ok(p[0] > q[0] && p[1] < q[1], '角度は解放前の回転に従う');
		}
		// 二つのつかみ位置が指に追いつき、交差を妨げない。
		[a, b].forEach((target, i) => assert.ok(Math.hypot(...target.map((q, k) => q - before[i][k])) < 0.26));
	});

test('穴と凹凸のある薄い写真を濡らして絞っても、裏返りや水量の誤差が残らない', () => {
	const m = makeMold({ kind: 'photo', thickness: 0.52 });
	for (let i = 0; i < m.mask.length; i++) {
		const u = (i % m.width) / m.width,
			v = Math.floor(i / m.width) / m.height;
		if (Math.hypot(u - 0.5, v - 0.5) < 0.115) m.mask[i] = 0;
		m.relief[i] = 1 + 0.59 * Math.sin(8 * u) * Math.cos(9 * v);
	}
	const w = new World(m, { water: 19 });
	pull(w, [-0.04, -0.42, 0.62], [0.1, 0.51, 0.77], { u: 0.31, ramp: 8 });
	w.release(0);
	w.release(1);
	frames(w, 180);
	recovered(w);
	const { water, released } = w.totals();
	assert.ok(released > 0 && Math.abs(water + released - 19) < 1e-6);
});
test('裏向きで回転した二つの切れ端が、それぞれの位置と向きで着地する', () => {
	const w = new World(makeMold());
	assert.ok(w.tearBetween(w.cols[w.at(0.2, 0.5)], w.cols[w.at(0.8, 0.5)]));
	const parts = w.pieces();
	for (const n of w.nodes) {
		const sign = n.col.part === parts[0].id ? -1 : 1;
		n.x = n.px = sign * 1.9 + n.ry * sign;
		n.y = n.py = (n.rx - 1.1 * sign) * sign;
		n.z = n.pz = 2.3 - n.rz;
	}
	frames(w, 180);
	recovered(w);
	for (const c of w.cols) assert.ok(w.nodes[c.n].z > w.nodes[c.n + 2].z);
	for (const [index, p] of w.pieces().entries()) {
		const sign = index ? 1 : -1;
		assert.ok(Math.abs(p.center[0] - sign * 1.9) < 0.1);
		const a = w.position(p.cols[0]),
			b = w.position(p.cols.at(-1));
		assert.ok((b[1] - a[1]) * sign > 0.6);
	}
});

const bearing = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const arc = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function gripBearing(w, id) {
	const c = w.cols[id];
	return bearing(w.position(w.cell(c.i - 1, c.j).id), w.position(w.cell(c.i + 1, c.j).id));
}

for (const stay of [0, 1]) test('指を交差して' + (stay ? '右' : '左') + 'だけを残しても接触面が急に回らず、離すとほどける', () => {
		const w = new World(makeMold());
		const ids = pull(w, [0.28, -0.78, 1.24], [-0.28, 0.78, 1.55], { ramp: 14 });
		const local = () => gripBearing(w, ids[stay]);
		const axis = () => bearing(w.position(w.at(0.13, 0.5), 1), w.position(w.at(0.87, 0.5), 1));
		const yaw = local(),
			initial = axis();
		w.release(1 - stay);
		for (let i = 1; i <= 90; i++) {
			w.step(1 / 60);
			assert.ok(arc(yaw, local()) < 0.45, '接触面の向きが変わりすぎた ' + i);
			if (i <= 10) assert.ok(deformation(w).inverted < 0.002);
		}
		assert.ok(arc(initial, axis()) < 0.6);
		assert.ok(deformation(w).p90 < 0.05, '片指になったらねじれは自然に緩む');
		w.release(stay);
		frames(w, 180);
		recovered(w);
		assert.ok(w.sleeping);
	});

test('交差後に別の位置をつかみ直し、支える指を交代してもつかんでいる面は飛ばない', () => {
	const w = new World(makeMold());
	const [first] = pull(w, [0.28, -0.78, 1.24], [-0.28, 0.78, 1.55], { ramp: 14 });
	const start = [...w.grips.get(0).start],
		before = gripBearing(w, first);
	w.release(1);
	const next = w.at(0.8, 0.52);
	w.grab(2, next);
	frames(w, 4);
	assert.ok(arc(before, gripBearing(w, first)) < 0.45);
	assert.deepEqual(w.grips.get(0).start, start, '移動量の起点は指を置いた場所');
	assert.ok(w.cols.every((c) => c.load === 0) && !w.tear, '置き直しただけでは絞りや切断が始まらない');
	const held = gripBearing(w, next),
		p = w.position(next);
	w.release(0);
	frames(w, 12);
	assert.ok(arc(held, gripBearing(w, next)) < 0.45);
	assert.ok(Math.hypot(...w.position(next).map((x, i) => x - p[i])) < 0.05);
	w.release(2);
	frames(w, 180);
	recovered(w);
	assert.ok(w.sleeping);
});

test('大きくひねって片側だけ離すと、残した指の下の厚み方向も徐々に戻る', () => {
	const w = new World(makeMold());
	const [, id] = pull(w, [-1.58, 0.02, 1.27], [1.7, -0.14, 1.26], { u: 0.14, angle: 3.25, ramp: 11 });
	const roll = () => Math.acos((w.position(id)[2] - w.position(id, 0)[2]) / w.thickness(id));
	const angle = roll();
	assert.ok(angle > 1.2);
	w.release(0);
	frames(w, 2);
	assert.ok(roll() > angle * 0.55);
	frames(w, 70);
	assert.ok(roll() < 0.25);
	w.release(1);
	frames(w, 180);
	recovered(w);
});
