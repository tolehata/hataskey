/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 新年のあいさつに結ぶ水引（あわじ結び）。
// 1 本のひもの道を左右対称に作り、交わる所を上・下・上…と順に組む。

type Point = [x: number, y: number];
export type Knot = {
	/** ひもの中心線。長さで等間隔に並ぶ */
	line: Point[];
	/** 隣の点までの長さ */
	step: number;
	/** ひもが上を通る交わりの、中心線の番号 */
	over: number[];
};
export type CordPath = { kind: 'gap' | 'red' | 'edge' | 'white'; d: string; width: number };

const LEFT: Point[] = [
	[-6, 0.2], [-4.3, 0.2], [-2.8, 0.3], [-1.35, 0.86], [0, 1.62], [1.7, 2.42], [3.6, 2.12], [4.45, 0.55], [3.55, -1.02],
	[1.8, -1.12], [0.25, -0.02], [-0.95, 1], [-1.95, 1.32], [-2.55, 0.55], [-2.3, -0.95], [-1.35, -2.15],
];
const PATH: Point[] = [...LEFT, [0, -2.55], ...LEFT.map(([x, y]): Point => [-x, y]).reverse()];
const POINTS = 640;
const STRANDS = 5;

function smooth(points: Point[], count: number): Point[] {
	const out: Point[] = [];
	for (let i = 0; i < points.length - 1; i++) {
		const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
		for (let k = 0; k < count; k++) {
			const t = k / count;
			const at = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
			out.push([at(0), at(1)]);
		}
	}
	out.push(points[points.length - 1]);
	return out;
}

/** 点を長さで等間隔に置き直す（結ぶ速さと、上に重ねる幅をそろえるため） */
function even(points: Point[]): Pick<Knot, 'line' | 'step'> {
	const lengths = [0];
	for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
	const step = lengths[lengths.length - 1] / POINTS;
	const line: Point[] = [];
	for (let i = 0, k = 0; i <= POINTS; i++) {
		while (k < points.length - 2 && lengths[k + 1] < step * i) k++;
		const t = (step * i - lengths[k]) / (lengths[k + 1] - lengths[k] || 1);
		line.push([points[k][0] + (points[k + 1][0] - points[k][0]) * t, points[k][1] + (points[k + 1][1] - points[k][1]) * t]);
	}
	return { line, step };
}

function crossings(line: Point[]): number[] {
	const hits: number[] = [];
	for (let i = 0; i < line.length - 1; i++) {
		const a = line[i], b = line[i + 1], rx = b[0] - a[0], ry = b[1] - a[1];
		for (let j = i + 3; j < line.length - 1; j++) {
			const c = line[j], d = line[j + 1], sx = d[0] - c[0], sy = d[1] - c[1], cross = rx * sy - ry * sx;
			if (Math.abs(cross) < 1e-9) continue;
			const qx = c[0] - a[0], qy = c[1] - a[1], t = (qx * sy - qy * sx) / cross, u = (qx * ry - qy * rx) / cross;
			if (t >= 0 && t < 1 && u >= 0 && u < 1) hits.push(i, j);
		}
	}
	return hits.sort((a, b) => a - b);
}

/** scale: 結びの大きさ。reach: 中心から端までの長さ（scale の何倍か）。loose: 0 で締まり、1 でゆるい */
export function awajiKnot(scale: number, reach: number, loose = 0): Knot {
	const shaped = PATH.map(([x, y], i): Point => i === 0 || i === PATH.length - 1 ? [x, y] : [x * (1 + loose * 0.13), y * (1 + loose * 0.4)]);
	const end = Math.max(reach, 6.1);
	const path: Point[] = [[-end, 0.2], ...smooth(shaped, 26), [end, 0.2]];
	const { line, step } = even(path.map(([x, y]): Point => [x * scale, -y * scale]));
	return { line, step, over: crossings(line).filter((_, i) => i % 2 === 0) };
}

/** 中心線から offset だけ横にずらした 1 筋（from 番から to 番の手前まで） */
export function strand(line: Point[], offset: number, from = 0, to = line.length): string {
	let d = '';
	for (let i = Math.max(0, from); i < Math.min(line.length, to); i++) {
		const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		d += `${d ? 'L' : 'M'}${(line[i][0] - (b[1] - a[1]) / length * offset).toFixed(2)} ${(line[i][1] + (b[0] - a[0]) / length * offset).toFixed(2)}`;
	}
	return d;
}

/**
 * 水引を描く線の並び（下から順）。
 * tied: 0 でまだ無く、両端から伸びて 1 で結ばれる。paper: この幅の内側だけ、交わりの下に紙の色のすき間を入れる
 */
export function cordPaths({ scale, gauge, reach, paper, tied, loose }: { scale: number; gauge: number; reach: number; paper: number; tied: number; loose: number }): CordPath[] {
	if (tied <= 0) return [];
	const { line, step, over } = awajiKnot(scale, reach, loose);
	const out: CordPath[] = [];
	const lay = (from: number, to: number) => {
		for (let i = 0; i < STRANDS; i++) {
			const d = strand(line, (i - (STRANDS - 1) / 2) * gauge, from, to);
			if (i % 2 === 1) out.push({ kind: 'edge', d, width: gauge * 0.86 }, { kind: 'white', d, width: gauge * 0.5 });
			else out.push({ kind: 'red', d, width: gauge * 0.86 });
		}
	};
	const grown = Math.round(line.length / 2 * tied) + 1, half = Math.ceil(STRANDS * gauge * 0.95 / step);
	if (tied >= 1) {
		lay(0, line.length);
	} else {
		lay(0, grown + 1);
		lay(line.length - grown - 1, line.length);
	}
	const reached = (i: number) => tied >= 1 || i <= grown || i >= line.length - grown;
	for (const i of over) {
		const from = Math.max(0, i - half), to = Math.min(line.length, i + half + 2);
		if (!reached(from) || !reached(to - 1)) continue;
		if (Math.abs(line[i][0]) < paper / 2) out.push({ kind: 'gap', d: strand(line, 0, from + 1, to - 1), width: STRANDS * gauge + 5 });
		lay(from, to);
	}
	return out;
}
