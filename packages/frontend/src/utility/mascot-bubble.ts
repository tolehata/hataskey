/* SPDX-License-Identifier: AGPL-3.0-only */

export type MascotBubbleTail = 'left' | 'right' | 'top' | 'bottom';

export function normalizeMascotBubbleTail(value: unknown): MascotBubbleTail {
	return value === 'right' || value === 'top' || value === 'bottom' ? value : 'left';
}

// 旗鯖fork(マスコットのパワーアップ): 吹き出しの形。既定(無い・不正)は今と同じ角丸。
export const MASCOT_BUBBLE_SHAPES = ['round', 'oval', 'square', 'cloud', 'burst', 'wavy'] as const;
export type MascotBubbleShape = typeof MASCOT_BUBBLE_SHAPES[number];

export function normalizeMascotBubbleShape(value: unknown): MascotBubbleShape {
	return MASCOT_BUBBLE_SHAPES.includes(value as MascotBubbleShape) ? value as MascotBubbleShape : 'round';
}

// ===== 吹き出しの形の計算(SVG の path 文字列。DOM に触らない) =====
// 座標は文字の箱(幅 w・高さ h、左上が 0,0)が基準。本体は箱より外へはみ出してよい(まる・もこもこ・ギザギザ)。
// 角丸(縁 1px)は今の CSS の吹き出しを使うので、ここを通るのは形を変えたときと縁を太くしたときだけ。

type Box = { x0: number; y0: number; x1: number; y1: number };
type EdgePoint = { x: number; y: number; nx: number; ny: number };

const f1 = (n: number): number => Math.round(n * 10) / 10;

// 角丸の四角の周を等間隔に n 点。各点に外向きの法線を付ける(ギザギザ・ふるえの元)。
function perimeter(w: number, h: number, radius: number, count: (total: number) => number): EdgePoint[] {
	const r = Math.max(0, Math.min(radius, w / 2, h / 2));
	const q = Math.PI * r / 2;
	type Line = { x0: number; y0: number; x1: number; y1: number; nx: number; ny: number };
	type Arc = { cx: number; cy: number; a0: number };
	const segs: (Line | Arc)[] = [
		{ x0: r, y0: 0, x1: w - r, y1: 0, nx: 0, ny: -1 }, { cx: w - r, cy: r, a0: -90 },
		{ x0: w, y0: r, x1: w, y1: h - r, nx: 1, ny: 0 }, { cx: w - r, cy: h - r, a0: 0 },
		{ x0: w - r, y0: h, x1: r, y1: h, nx: 0, ny: 1 }, { cx: r, cy: h - r, a0: 90 },
		{ x0: 0, y0: h - r, x1: 0, y1: r, nx: -1, ny: 0 }, { cx: r, cy: r, a0: 180 },
	];
	const len = (s: Line | Arc) => 'a0' in s ? q : Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
	const total = segs.reduce((a, s) => a + len(s), 0);
	const n = Math.max(1, count(total));
	const pts: EdgePoint[] = [];
	for (let i = 0; i < n; i++) {
		let d = total * i / n;
		let s = segs[0];
		for (const c of segs) { s = c; const L = len(c); if (d <= L) break; d -= L; }
		if ('a0' in s) {
			const a = (s.a0 + 90 * (q ? d / q : 0)) * Math.PI / 180;
			pts.push({ x: s.cx + r * Math.cos(a), y: s.cy + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) });
		} else {
			const L = len(s) || 1;
			const t = d / L;
			pts.push({ x: s.x0 + (s.x1 - s.x0) * t, y: s.y0 + (s.y1 - s.y0) * t, nx: s.nx, ny: s.ny });
		}
	}
	return pts;
}

function polygon(pts: { x: number; y: number }[]): string {
	return pts.map((p, i) => `${i ? 'L' : 'M'}${f1(p.x)} ${f1(p.y)}`).join('') + 'Z';
}

function circlePath(cx: number, cy: number, r: number): string {
	return `M${f1(cx - r)} ${f1(cy)}a${r} ${r} 0 1 0 ${f1(r * 2)} 0a${r} ${r} 0 1 0 ${f1(-r * 2)} 0Z`;
}

function body(shape: MascotBubbleShape, w: number, h: number): { d: string; box: Box } {
	if (shape === 'oval') {
		const rx = w / 2 * 1.08 + 2, ry = h / 2 * 1.22 + 2, cx = w / 2, cy = h / 2;
		return {
			d: `M${f1(cx - rx)} ${f1(cy)}A${f1(rx)} ${f1(ry)} 0 1 1 ${f1(cx + rx)} ${f1(cy)}A${f1(rx)} ${f1(ry)} 0 1 1 ${f1(cx - rx)} ${f1(cy)}Z`,
			box: { x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry },
		};
	}
	if (shape === 'cloud') {
		const nx = Math.max(2, Math.round(w / 24)), ny = Math.max(1, Math.round(h / 22)), sx = w / nx, sy = h / ny;
		const arc = (c: number, x: number, y: number) => `A${f1(c * 0.54)} ${f1(c * 0.54)} 0 0 1 ${f1(x)} ${f1(y)}`;
		let d = 'M0 0';
		for (let i = 1; i <= nx; i++) d += arc(sx, i * sx, 0);
		for (let i = 1; i <= ny; i++) d += arc(sy, w, i * sy);
		for (let i = 1; i <= nx; i++) d += arc(sx, w - i * sx, h);
		for (let i = 1; i <= ny; i++) d += arc(sy, 0, h - i * sy);
		return { d: d + 'Z', box: { x0: -sy * 0.34, y0: -sx * 0.34, x1: w + sy * 0.34, y1: h + sx * 0.34 } };
	}
	if (shape === 'burst') {
		const pts = perimeter(w, h, 8, t => 2 * Math.max(6, Math.round(t / 30)));
		return { d: polygon(pts.map((p, i) => { const o = i % 2 ? -1 : 10 + 3 * Math.sin(i * 1.7); return { x: p.x + p.nx * o, y: p.y + p.ny * o }; })), box: { x0: -11, y0: -11, x1: w + 11, y1: h + 11 } };
	}
	if (shape === 'wavy') {
		let waves = 1;
		const pts = perimeter(w, h, 12, t => { waves = Math.max(6, Math.round(t / 14)); return Math.max(24, Math.round(t / 2.5)); });
		return { d: polygon(pts.map((p, i) => { const o = 2.2 * Math.sin(2 * Math.PI * waves * i / pts.length); return { x: p.x + p.nx * o, y: p.y + p.ny * o }; })), box: { x0: -2, y0: -2, x1: w + 2, y1: h + 2 } };
	}
	// round(縁を太くしたとき)と square
	const r = Math.max(0, Math.min(shape === 'square' ? 3 : 14, w / 2, h / 2));
	return {
		d: `M${f1(r)} 0H${f1(w - r)}A${f1(r)} ${f1(r)} 0 0 1 ${f1(w)} ${f1(r)}V${f1(h - r)}A${f1(r)} ${f1(r)} 0 0 1 ${f1(w - r)} ${f1(h)}H${f1(r)}A${f1(r)} ${f1(r)} 0 0 1 0 ${f1(h - r)}V${f1(r)}A${f1(r)} ${f1(r)} 0 0 1 ${f1(r)} 0Z`,
		box: { x0: 0, y0: 0, x1: w, y1: h },
	};
}

// しっぽ。もこもこは小さな丸2つ、それ以外は三角(大きさは今の CSS と同じ: 左右 12×16、上下 16×12)。
function tailOf(shape: MascotBubbleShape, w: number, h: number, tail: MascotBubbleTail, b: Box): { d: string; tip: { x: number; y: number } } {
	const cx = w / 2, cy = h / 2;
	if (shape === 'cloud') {
		const circles = {
			left: [[b.x0 - 6, cy + 3, 4.6], [b.x0 - 15, cy + 7, 2.8]],
			right: [[b.x1 + 6, cy + 3, 4.6], [b.x1 + 15, cy + 7, 2.8]],
			top: [[cx + 3, b.y0 - 6, 4.6], [cx + 7, b.y0 - 15, 2.8]],
			bottom: [[cx + 3, b.y1 + 6, 4.6], [cx + 7, b.y1 + 15, 2.8]],
		}[tail];
		const last = circles[1];
		return { d: circles.map(([x, y, r]) => circlePath(x, y, r)).join(''), tip: { x: last[0], y: last[1] } };
	}
	const tri = {
		left: [[4, cy - 8], [b.x0 - 12, cy], [4, cy + 8]],
		right: [[w - 4, cy - 8], [b.x1 + 12, cy], [w - 4, cy + 8]],
		top: [[cx - 8, 4], [cx, b.y0 - 12], [cx + 8, 4]],
		bottom: [[cx - 8, h - 4], [cx, b.y1 + 12], [cx + 8, h - 4]],
	}[tail];
	return { d: polygon(tri.map(([x, y]) => ({ x, y }))), tip: { x: tri[1][0], y: tri[1][1] } };
}

/** 吹き出しの本体としっぽの path。どちらも同じ色で塗り、縁は太い線で先に描いてから塗りで覆う(継ぎ目に線が出ない)。 */
export function bubbleShapePaths(shape: MascotBubbleShape, w: number, h: number, tail: MascotBubbleTail): { body: string; tail: string } {
	const sw = Math.max(0, w), sh = Math.max(0, h);
	const b = body(shape, sw, sh);
	return { body: b.d, tail: tailOf(shape, sw, sh, tail, b.box).d };
}

export function bubbleTailTip(shape: MascotBubbleShape, w: number, h: number, tail: MascotBubbleTail): { x: number; y: number } {
	const sw = Math.max(0, w), sh = Math.max(0, h);
	return tailOf(shape, sw, sh, tail, body(shape, sw, sh).box).tip;
}

/** SVG を文字の箱より外へ広げる量(しっぽ・はみ出しが切れないように)。 */
export const BUBBLE_SVG_PAD = 32;
