// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { cloneMold, makeMold, clamp } from './mold.js';
import { World } from './physics.js';
import { brush } from './image.js';

// 実際に着水した滴だけを拾う。器の内径は描画にも同じ値を渡す。
const bowl = (x, y, r, goal, tolerance) => ({ x, y, r, goal, tolerance });
export const WATER = [
	{ water: 29, bowls: [bowl(0, 1, 1.12, 10, 1)] },
	{ water: 29, bowls: [bowl(-1.72, 1, 0.98, 5, 0.8), bowl(1.72, 1, 1.05, 8, 0.8)] },
	{ water: 25, bowls: [bowl(-2.12, 0.66, 0.82, 4, 0.6), bowl(0, 1.58, 0.92, 6, 0.5), bowl(2.12, 0.36, 0.75, 3, 0.4)] },
];
export function collect(bowls, meter, event) {
	if (event.type !== 'land') return;
	const [x, y] = event.p;
	const i = bowls.findIndex((b) => (x - b.x) ** 2 + (y - b.y) ** 2 <= b.r ** 2);
	if (i < 0) meter.spilled += event.amount;
	else meter.amounts[i] += event.amount;
	return i;
}
export function draining(w) {
	// 傾けたままでも手を離せば押す力が抜ける。物体の静止は待たない。
	return !!(w.grips.size || w.floor?.air.length || w.cols.some((c) => c.press > 0.055));
}
// 表示桁に丸める前の値で、合否と過不足の方向を一緒に決める。
const statusOf = (error, tolerance) => (Math.abs(error) <= tolerance ? '' : error > 0 ? 'over' : 'under');
export function gradeWater(level, amounts) {
	const { bowls } = WATER[level];
	const errors = bowls.map((b, i) => amounts[i] - b.goal);
	const status = errors.map((e, i) => statusOf(e, bowls[i].tolerance + 1e-10));
	return { pass: bowls.length === amounts.length && status.every((label) => !label), errors, status };
}

// 絵柄も注文も、筆の座標と同じ左上基準の生地へ直接プリントする。
function print(m, ink) {
	const { width: w, height: h } = m;
	m.pixels = new Uint8ClampedArray(w * h * 4);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const i = y * w + x;
			const c = ink((x + 0.5) / w, (y + 0.5) / h, i);
			m.pixels.set([c >> 16, (c >> 8) & 255, c & 255, m.mask[i]], i * 4);
		}
	return m;
}

export function makeExam(index) {
	if (index !== 2) return new World(makeMold(), { water: index === 1 ? 49 : 0 });
	const m = makeMold({ kind: 'print', width: 384, height: 240, tag: new Uint8Array(384 * 240) });
	return new World(
		print(m, (u, v, i) => {
			const x = u - 0.64,
				y = ((v - 0.5) * m.sy) / m.sx;
			const radius = Math.hypot(x, y),
				angle = Math.atan2(y, x);
			const edge = 0.167 + 0.036 * Math.cos(angle * 7 - 0.34);
			if (radius > edge) return 0x6accbd;
			m.tag[i] = 1;
			if (radius < 0.066) return 0xffad29;
			if (radius < 0.076) return 0x994133;
			return radius > edge - 0.016 ? 0xb4414c : 0xfff5d4;
		}),
	);
}
export function gradeExam(index, w) {
	if (index === 1) {
		const water = w.totals().water;
		const status = statusOf(water - 38, 1);
		return { water, status, pass: !status };
	}
	const pieces = w.pieces();
	if (pieces.length !== 2) return { pass: false };
	const dry = pieces.map((p) => p.dry).sort((a, b) => a - b);
	const ratio = (dry[0] * 100) / (dry[0] + dry[1]);
	if (index === 0) {
		const pass = ratio >= 45 - 1e-10;
		return { ratio, dry, pass, status: pass ? '' : 'under' };
	}
	// 物理格子の中心だけでは細い花びらの端を見落とすため、実際の印の全画素を比較する。
	const { tag, width, height } = w.mold;
	if (!tag) return { ratio, dry, intact: false, pass: false };
	let first,
		intact = true;
	for (let i = 0; i < tag.length; i++) if (tag[i]) {
			const id = w.partAt(((i % width) + 0.5) / width, (((i / width) | 0) + 0.5) / height);
			first ??= id;
			if (first !== id) {
				intact = false;
				break;
			}
		}
	intact = intact && first != null;
	const status = statusOf(ratio - 30, 3 + 1e-10);
	return { ratio, dry, intact, status, pass: intact && !status };
}

const hole = (u, v, size) => ({ u, v, size });
const mark = (u, v, size, taps) => ({ u, v, size, taps });
const orderDetails = [
	{ holes: [hole(0.5, 0.5, 42)], marks: [] },
	{ holes: [hole(0.78, 0.34, 56)], marks: [mark(0.29, 0.4, 22, -2), mark(0.36, 0.65, 30, 2)] },
	{
		holes: [hole(0.305, 0.09, 25), hole(0.695, 0.09, 25)],
		marks: [mark(0.215, 0.4, 20, 2), mark(0.5, 0.25, 24, 2), mark(0.785, 0.4, 20, 2), mark(0.5, 0.665, 38, -3)],
	},
];
export function makeOrder(index) {
	const { holes, marks } = orderDetails[index];
	const source = makeMold({ kind: 'print', width: 256, height: 256, radius: 0.486, thickness: 0.78, span: 3.85 });
	print(source, (u, v) => {
		if (index === 0) {
			const d = Math.hypot(u - 0.5, v - 0.5);
			if (Math.abs(d - 0.459) < 0.007 || Math.abs(d - 0.25) < 0.007) return 0xbd493e;
			return Math.cos(4 * Math.atan2(v - 0.5, u - 0.5)) > 0.14 ? 0xfc7056 : 0xffefc6;
		}
		for (const { u: x, v: y, size, taps } of marks) if (Math.hypot(u - x, v - y) < size * 0.0045) {
				if (index === 1) return taps > 0 ? 0xff9461 : 0x593942;
				return taps > 0 ? 0xe66778 : 0xff988d;
			}
		return index === 1 ? 0xffcd46 : 0xffe6cd;
	});
	const target = cloneMold(source);
	target.features = [];
	for (const { u, v, size, taps } of [...holes, ...marks]) {
		const tool = taps == null ? 'erase' : taps > 0 ? 'raise' : 'dent';
		for (let n = 0; n < Math.abs(taps ?? 1); n++) brush(target, {
				x: u * target.width - 0.5,
				y: v * target.height - 0.5,
				radius: (size * target.width) / 200,
				tool,
			});
		const cells = [];
		const w = target.width,
			h = target.height;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
				const i = y * w + x;
				if (source.mask[i] >= 128 && (x + 0.5 - u * w) ** 2 + (y + 0.5 - v * h) ** 2 < ((size * w) / 200) ** 2) cells.push(i);
			}
		target.features.push({ u, v, size, taps, cells });
	}
	return { source, target, holes, marks };
}
export function submittedPart(world, id) {
	const m = cloneMold(world.mold);
	if (!world.cuts.length && world.pieces().length === 1 && world.cols[0].part === id) return m;
	for (let i = 0; i < m.mask.length; i++) if (m.mask[i]) {
			const u = ((i % m.width) + 0.5) / m.width,
				v = (((i / m.width) | 0) + 0.5) / m.height;
			if (world.partAt(u, v) !== id) m.mask[i] = 0;
		}
	return m;
}
export const OUTLINE = 0.92,
	RELIEF = 0.54;
export function gradeOrder(target, actual) {
	if (target.width !== actual.width || target.height !== actual.height) return { pass: false, outline: 0, relief: 0 };
	let overlap = 0,
		union = 0,
		delta = 0,
		error = 0;
	for (let i = 0; i < target.mask.length; i++) {
		const a = target.mask[i] >= 128,
			b = actual.mask[i] >= 128;
		if (a || b) union++;
		if (a && b) overlap++;
		if (!a) continue;
		// 平らな余白の多さで凹凸の点数を稼げないよう、注文の起伏量に対して誤差を測る。
		const desired = target.relief[i] - 1;
		const height = b ? (actual.relief[i] * actual.thickness) / target.thickness - 1 : 0;
		delta += Math.abs(desired);
		error += Math.abs(desired - height);
	}
	const outline = overlap / Math.max(1, union);
	const relief = clamp(1 - error / Math.max(1, delta || 0.033 * overlap));
	// 大きな凹凸だけで小さな目や指一本を省略できないよう、位置・向きも別々に測る。
	const missing = [];
	for (const { u, v, taps, cells } of target.features ?? []) {
		let need = 0,
			done = 0;
		for (const i of cells) {
			if (taps == null) {
				need++;
				if (actual.mask[i] < 128) done++;
			} else {
				const h = Math.abs(target.relief[i] - 1);
				need += h;
				if (actual.mask[i] >= 128) done += clamp((actual.relief[i] - 1) * Math.sign(taps), 0, h);
			}
		}
		const fraction = done / need;
		if (fraction < (taps == null ? 0.58 : 0.45)) missing.push({ u, v, taps, fraction });
	}
	return { pass: outline >= OUTLINE && relief >= RELIEF && !missing.length, outline, relief, missing };
}
