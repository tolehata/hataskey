/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 「今回の更新内容」の題字を書くペンの字。
// 字の「骨」（点の並び）だけを持ち、下へ引くと太く、上へ抜くと細くなる輪郭を作る。書体のファイルは使わない。

type Point = [x: number, y: number];
/** 3 つ目が 1 の点では、曲線を切って折り返す */
type Bone = [x: number, y: number, corner?: 1];
type Glyph = { advance: number; strokes: Bone[][] };
/** 1 画。中心線の点と、その点での太さ */
export type PenStroke = { points: Point[]; widths: number[] };
export type PenStyle = { size: number; slant?: number; hair?: number; shade?: number; gap?: number };
export type PenLine = { text: string; style: PenStyle; x: number; y: number };

// 座標：x は右、y は上。0 が並び線、1 が小文字の高さ。傾きは最後にかける
/* eslint-disable @stylistic/array-bracket-spacing, @stylistic/comma-spacing, @stylistic/key-spacing, @stylistic/no-multi-spaces, comma-spacing, key-spacing */
const GLYPHS: Record<string, Glyph> = {
	a: { advance: 1.22, strokes: [[[0.0, 0.02], [0.45, 0.72], [0.74, 0.93], [0.5, 1.02], [0.16, 0.7], [0.1, 0.26], [0.3, 0], [0.58, 0.24], [0.84, 1, 1], [0.83, 0.35], [0.94, 0.01], [1.14, 0.13], [1.32, 0.42]]] },
	e: { advance: 0.82, strokes: [[[0, 0.04], [0.36, 0.4], [0.58, 0.8], [0.46, 1.02], [0.22, 0.78], [0.15, 0.34], [0.34, 0], [0.6, 0.1], [0.9, 0.45]]] },
	w: { advance: 1.72, strokes: [[[0, 0.05], [0.16, 0.5], [0.3, 1, 1], [0.29, 0.35], [0.42, 0.01], [0.66, 0.24], [0.88, 1, 1], [0.87, 0.35], [1, 0.01], [1.26, 0.26], [1.42, 0.86], [1.36, 1.04], [1.3, 0.9], [1.52, 0.8], [1.9, 0.95]]] },
	h: { advance: 1.28, strokes: [[[0, 0.05], [0.36, 1.1], [0.6, 1.95], [0.62, 2.4], [0.5, 2.5], [0.38, 2.15], [0.35, 1.2], [0.35, 0, 1], [0.41, 0.42], [0.68, 0.97], [0.9, 0.86], [0.9, 0.34], [1.01, 0.01], [1.2, 0.13], [1.38, 0.42]]] },
	t: { advance: 0.82, strokes: [[[0, 0.05], [0.2, 0.7], [0.42, 1.75, 1], [0.4, 0.5], [0.5, 0.01], [0.7, 0.12], [0.92, 0.42]]] },
	s: { advance: 0.8, strokes: [[[0, 0.05], [0.26, 0.6], [0.44, 1.14, 1], [0.5, 0.72], [0.6, 0.32], [0.42, 0], [0.18, 0.06], [0.2, 0.2]]] },
	N: { advance: 2.05, strokes: [[[-0.62, 0.3], [-0.5, 0.02], [-0.2, 0.02], [0.1, 0.7], [0.42, 2.42, 1], [0.62, 1.5], [1.1, -0.04, 1], [1.3, 1.2], [1.62, 2.35], [2.1, 2.7], [2.5, 2.45], [2.36, 2.2]]] },
	W: { advance: 2.5, strokes: [[[-0.62, 1.45], [-0.66, 1.95], [-0.3, 2.42], [0.1, 2.36], [0.26, 1.7], [0.3, 0.8], [0.42, -0.03, 1], [0.72, 1.1], [1.08, 2.3, 1], [1.12, 1.1], [1.22, -0.03, 1], [1.5, 1.2], [1.74, 2.1], [2.0, 2.42], [2.2, 2.3], [2.14, 2.06]]] },
	'\'': { advance: 0.3, strokes: [[[0.12, 2.5], [0.16, 2.2], [0.02, 1.86]]] },
};
/* eslint-enable */

const lerp = (from: Point, to: Point, start: number, end: number, t: number): Point => {
	const mix = (i: 0 | 1) => (from[i] * (end - t) + to[i] * (t - start)) / (end - start);
	return [mix(0), mix(1)];
};
const distance = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** 端の外側に、折り返した仮の点を置く */
const beyond = (end: Bone, inner: Bone): Point => [2 * end[0] - inner[0], 2 * end[1] - inner[1]];

/** 向心 Catmull-Rom。点の間隔が不ぞろいでも、輪や角の外へ膨らまない */
function curve(bones: Bone[]): Point[] {
	const out: Point[] = [];
	for (let i = 0; i < bones.length - 1; i++) {
		const from = bones[i], to = bones[i + 1];
		const b: Point = [from[0], from[1]], c: Point = [to[0], to[1]];
		const before = i > 0 ? bones[i - 1] : beyond(from, to), after = i + 2 < bones.length ? bones[i + 2] : beyond(to, from);
		const a: Point = [before[0], before[1]], d: Point = [after[0], after[1]];
		const span = (p: Point, q: Point) => Math.max(1e-4, Math.sqrt(distance(p, q)));
		const t1 = span(a, b), t2 = t1 + span(b, c), t3 = t2 + span(c, d);
		const count = Math.max(6, Math.ceil(distance(b, c) * 34));
		for (let k = 0; k < count; k++) {
			const t = t1 + (t2 - t1) * k / count;
			const ab = lerp(a, b, 0, t1, t), bc = lerp(b, c, t1, t2, t), cd = lerp(c, d, t2, t3, t);
			out.push(lerp(lerp(ab, bc, 0, t2, t), lerp(bc, cd, t1, t3, t), t1, t2, t));
		}
	}
	return out;
}

function trace(bones: Bone[]): Point[] {
	const out: Point[] = [];
	let segment = [bones[0]];
	for (let i = 1; i < bones.length; i++) {
		segment.push(bones[i]);
		if (bones[i][2] || i === bones.length - 1) {
			out.push(...curve(segment));
			segment = [bones[i]];
		}
	}
	const last = bones[bones.length - 1];
	out.push([last[0], last[1]]);
	return out;
}

/** 下へ引く所ほど太くし、前後をならして、画の出入りは細くする */
function pressure(points: Point[]): number[] {
	const RADIUS = 9;
	const last = points.length - 1;
	const down = points.map((_, i) => {
		const a = points[Math.max(0, i - 1)], b = points[Math.min(last, i + 1)];
		return Math.max(0, (a[1] - b[1]) / (distance(a, b) || 1)) ** 1.7;
	});
	return down.map((_, i) => {
		let total = 0, weights = 0;
		for (let k = Math.max(-RADIUS, -i); k <= Math.min(RADIUS, last - i); k++) {
			const weight = RADIUS + 1 - Math.abs(k);
			total += down[i + k] * weight;
			weights += weight;
		}
		return total / weights * Math.min(1, i / 12, (last - i) / 12 + 0.1);
	});
}

/** 文字列を画の並びにする。続く小文字は 1 画につなげる */
export function writeWord(text: string, { size, slant = 0.62, hair = 0.024, shade = 0.1, gap = 1.45 }: PenStyle): PenStroke[] {
	let x = 0;
	let live: Bone[] | null = null;
	const strokes: Bone[][] = [], crossbars: Bone[][] = [];
	for (const char of text) {
		if (char === ' ') {
			live = null;
			x += gap;
			continue;
		}
		const glyph = GLYPHS[char];
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
		if (glyph == null) throw new Error(`No pen glyph: ${char}`);
		const place = (bones: Bone[]) => bones.map(([bx, by, corner]): Bone => [bx + x, by, corner]);
		const [first, ...rest] = glyph.strokes.map(place);
		if (live && /[a-z]/.test(char)) {
			live.pop();
			live.push(...first.slice(1));
		} else {
			live = first;
			strokes.push(first, ...rest);
		}
		if (char === 't') crossbars.push([[x + 0.02, 1.2], [x + 0.4, 1.28], [x + 0.95, 1.36]]);
		// 大文字から小文字へは、H と Y だけが最後の画からつながる
		if (/['NW]/.test(char)) live = null;
		else if (/[HY]/.test(char)) live = strokes[strokes.length - 1];
		x += glyph.advance;
	}
	return [...strokes, ...crossbars].map(bones => {
		const points = trace(bones);
		return {
			points: points.map(([px, py]): Point => [(px + py * slant) * size, -py * size]),
			widths: pressure(points).map(value => (hair + shade * value) * size),
		};
	});
}

/** 画の初めから count 点までの輪郭。途中で止めると、書いている途中の形になる */
export function strokeOutline({ points, widths }: PenStroke, count = points.length): string {
	const n = Math.min(count, points.length);
	if (n < 2) return '';
	const left: Point[] = [], right: Point[] = [];
	for (let i = 0; i < n; i++) {
		const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
		const scale = widths[i] / 2 / (distance(a, b) || 1);
		const nx = -(b[1] - a[1]) * scale, ny = (b[0] - a[0]) * scale;
		left.push([points[i][0] + nx, points[i][1] + ny]);
		right.push([points[i][0] - nx, points[i][1] - ny]);
	}
	const line = (list: Point[]) => list.map(([px, py]) => `${px.toFixed(2)} ${py.toFixed(2)}`).join('L');
	const radius = (widths[n - 1] / 2).toFixed(2), tip = right[n - 1];
	return `M${line(left)}A${radius} ${radius} 0 0 0 ${tip[0].toFixed(2)} ${tip[1].toFixed(2)}L${line(right.reverse())}Z`;
}

/** SVG に字を用意し、進み具合（0〜1）を渡すとそこまで書く関数を返す。速さは画の長さで決まり、画の間で少し休む */
export function preparePen(svg: SVGSVGElement, lines: PenLine[]): (progress: number) => void {
	const REST = 9, MARGIN = 6;
	const strokes = lines.flatMap(({ text, style, x, y }) => writeWord(text, style).map(({ points, widths }): PenStroke => ({ widths, points: points.map(([px, py]): Point => [px + x, py + y]) })));
	const all = strokes.flatMap(stroke => stroke.points);
	const range = (axis: 0 | 1) => all.reduce(([min, max], point) => [Math.min(min, point[axis]), Math.max(max, point[axis])], [Infinity, -Infinity]);
	const [left, right] = range(0), [top, bottom] = range(1);
	svg.setAttribute('viewBox', [left - MARGIN, top - MARGIN, right - left + MARGIN * 2, bottom - top + MARGIN * 2].map(value => value.toFixed(1)).join(' '));
	const paths = strokes.map(() => window.document.createElementNS('http://www.w3.org/2000/svg', 'path'));
	svg.replaceChildren(...paths);
	const total = strokes.reduce((sum, stroke) => sum + stroke.points.length + REST, 0);
	const drawn = strokes.map(() => 0);
	return progress => {
		let ink = progress * total;
		strokes.forEach((stroke, i) => {
			const count = Math.min(stroke.points.length, Math.max(0, Math.ceil(ink)));
			// 書き終わった画は、そのまま残す
			if (count !== drawn[i]) paths[i].setAttribute('d', strokeOutline(stroke, count));
			drawn[i] = count;
			ink -= stroke.points.length + REST;
		});
	};
}
