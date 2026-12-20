// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

// 工房の翻訳に対応する識別子だけを渡し、生の例外文や写真名は表示しない。
export class PhotoError extends RangeError {
	constructor(code) {
		super(code);
		this.code = code;
	}
}

// 型は左上を原点とする。輪郭は8ビット、厚みは基準厚に対する倍率、色はsRGB。
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function smooth(a, b, v) {
	const t = clamp((v - a) / (b - a));
	return t * t * (3 - 2 * t);
}
export function seedRandom(seed = 2181) {
	return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
}
export function makeMold({
	width = 192,
	height = 120,
	mask,
	relief,
	pixels = null,
	color = '#ffbf26',
	span = 4.4,
	thickness = 1.16,
	kind = 'plain',
	title = '',
	radius = 0.115,
	tag = null,
} = {}) {
	const size = width * height;
	if (!mask) {
		mask = new Uint8Array(size);
		const r = radius * Math.min(width, height);
		if (radius === 0) mask.fill(255);
		else for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
					const dx = Math.max(0, r - Math.min(x + 0.5, width - x - 0.5));
					const dy = Math.max(0, r - Math.min(y + 0.5, height - y - 0.5));
					mask[y * width + x] = 255 * clamp(r + 0.5 - Math.hypot(dx, dy));
				}
	}
	if (!relief) relief = new Float32Array(size).fill(1);
	if (
		width < 1 ||
		height < 1 ||
		mask.length !== size ||
		relief.length !== size ||
		(pixels && pixels.length !== 4 * size)
	) throw new PhotoError('photoSizeMismatch');
	const unit = span / Math.max(width, height);
	return {
		width,
		height,
		mask,
		relief,
		pixels,
		color,
		span,
		kind,
		title,
		tag,
		sx: width * unit,
		sy: height * unit,
		thickness,
	};
}
export function cloneMold(m) {
	return makeMold({
		...m,
		mask: m.mask.slice(),
		relief: m.relief.slice(),
		pixels: m.pixels?.slice(),
		tag: m.tag?.slice(),
	});
}
export function indexAt(m, u, v) {
	return Math.floor(clamp(v * m.height, 0, m.height - 1)) * m.width + Math.floor(clamp(u * m.width, 0, m.width - 1));
}
export function sample(m, arr, u, v, mask = null) {
	const x = clamp(u * m.width - 0.5, 0, m.width - 1),
		y = clamp(v * m.height - 0.5, 0, m.height - 1);
	const i = Math.floor(x),
		j = Math.floor(y),
		a = i + j * m.width;
	const b = i + 1 === m.width ? a : a + 1,
		c = j + 1 === m.height ? 0 : m.width;
	// 輪郭を判定した後の厚みは、残った画素の重みの和で割る。
	if (mask && (mask[a] < 128 || mask[b] < 128 || mask[a + c] < 128 || mask[b + c] < 128)) {
		const s = x - i,
			t = y - j;
		const p = mask[a] < 128 ? 0 : (1 - s) * (1 - t),
			q = mask[b] < 128 ? 0 : s * (1 - t);
		const r = mask[a + c] < 128 ? 0 : (1 - s) * t,
			h = mask[b + c] < 128 ? 0 : s * t;
		const sum = p + q + r + h;
		return sum ? (p * arr[a] + q * arr[b] + r * arr[a + c] + h * arr[b + c]) / sum : 1;
	}
	return lerp(lerp(arr[a], arr[b], x - i), lerp(arr[a + c], arr[b + c], x - i), y - j);
}
export function sampleRelief(m, u, v) {
	return sample(m, m.relief, u, v, m.mask);
}
export function activeBox(m) {
	let x0 = m.width,
		y0 = m.height,
		x1 = -1,
		y1 = -1,
		count = 0;
	for (let i = 0; i < m.mask.length; i++) if (m.mask[i] >= 128) {
			const x = i % m.width,
				y = Math.floor(i / m.width);
			x0 = Math.min(x, x0);
			x1 = Math.max(x, x1);
			y0 = Math.min(y, y0);
			y1 = Math.max(y, y1);
			count++;
		}
	return { x0, y0, x1, y1, count };
}
// 切り取った画素は、透明度の下に色情報を残さない。
export function finishedMold(m) {
	const copy = cloneMold(m);
	if (copy.pixels) for (let i = 0; i < copy.mask.length; i++) {
			if (copy.mask[i] < 128 || copy.pixels[4 * i + 3] === 0) copy.pixels.fill(0, i * 4, i * 4 + 4);
			else copy.pixels[i * 4 + 3] = 255;
		}
	return copy;
}
