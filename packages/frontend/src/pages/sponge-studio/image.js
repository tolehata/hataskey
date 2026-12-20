// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { PhotoError, activeBox, clamp, finishedMold, makeMold } from './mold.js';
import { hasSurface } from './surface.js';

// 拡張子には頼らず、画像を展開する前にヘッダーで形式と寸法を確認する。
export function checkPhoto(bytes) {
	const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const is = (p, s) => Array.from(s, (c, k) => c.charCodeAt(0) === bytes[p + k]).every(Boolean);
	let w = 0,
		h = 0;
	if (bytes.length >= 24 && is(0, '\x89PNG\r\n\x1a\n') && is(12, 'IHDR')) {
		w = data.getUint32(16);
		h = data.getUint32(20);
	} else if (bytes.length >= 30 && is(0, 'RIFF') && is(8, 'WEBP')) {
		if (is(12, 'VP8X')) {
			w = 1 + (data.getUint32(24, true) & 0xffffff);
			h = 1 + (data.getUint32(26, true) >>> 8);
		} else if (is(12, 'VP8L') && bytes[20] === 47) {
			const n = data.getUint32(21, true);
			w = 1 + (n & 16383);
			h = 1 + ((n >>> 14) & 16383);
		} else if (is(12, 'VP8 ') && is(23, '\x9d\x01\x2a')) {
			w = data.getUint16(26, true) & 16383;
			h = data.getUint16(28, true) & 16383;
		}
	} else if (is(0, '\xff\xd8')) {
		for (let i = 2; i + 9 < bytes.length && bytes[i] === 255;) {
			while (bytes[i] === 255) i++;
			if (i + 8 > bytes.length) break;
			const marker = bytes[i++],
				size = data.getUint16(i);
			if (marker >= 192 && marker <= 207 && ![196, 200, 204].includes(marker)) {
				h = data.getUint16(i + 3);
				w = data.getUint16(i + 5);
				break;
			}
			if (size < 2 || marker === 218) break;
			i += size;
		}
	}
	if (!w || !h) throw new PhotoError('photoFormat');
	checkSize(w, h);
}
export function checkSize(w, h) {
	if (w * h > 48000000 || Math.max(w, h) > 16384) throw new PhotoError('photoTooLarge');
}

// JPEG のざらつきを抑えてから、外周とつながっている穏やかな色の変化をたどる。
// 近くの画素からの変化と、たどり始めた外周からのずれを別々に制限する。
function fromBorder(p, w, h) {
	const n = w * h,
		queue = new Int32Array(n),
		seeds = new Int32Array(n),
		mask = new Uint8Array(n).fill(255);
	const colors = new Uint8Array(p.length);
	for (let i = 0; i < n; i++) {
		const a = i % w === 0 ? i : i - 1,
			b = i % w === w - 1 ? i : i + 1,
			c = i < w ? i : i - w,
			d = i + w < n ? i + w : i;
		for (let k = 0; k < 3; k++) colors[i * 4 + k] = (4 * p[i * 4 + k] + p[a * 4 + k] + p[b * 4 + k] + p[c * 4 + k] + p[d * 4 + k] + 4) >> 3;
	}

	function difference(i, j) {
		const a = i * 4,
			b = j * 4;
		const r = colors[a] - colors[b],
			g = colors[a + 1] - colors[b + 1],
			b0 = colors[a + 2] - colors[b + 2];
		return r * r + g * g + b0 * b0;
	}

	let size = 0;

	function add(i, seed) {
		mask[i] = 0;
		queue[size++] = i;
		seeds[i] = seed;
	}

	for (let i = 0; i < n; i++) {
		if (i >= w && i < n - w && i % w !== 0 && i % w !== w - 1) continue;
		add(i, i);
	}

	function visit(i, j) {
		if (!mask[j] || difference(i, j) >= 21 * 21) return;
		const a = 4 * j,
			b = 4 * seeds[i];
		const r = colors[a] - colors[b],
			g = colors[a + 1] - colors[b + 1],
			blue = colors[a + 2] - colors[b + 2];
		// 同じ色の陰影には寛容にし、明るさの近い花びらなどの色相変化を越えない。
		const shift = Math.max(r, g, blue) - Math.min(r, g, blue);
		if (shift < 43 && r * r + g * g + blue * blue < 139 * 139) add(j, seeds[i]);
	}

	for (let k = 0; k < size; k++) {
		const i = queue[k];
		if (i % w > 0) visit(i, i - 1);
		if (i % w < w - 1) visit(i, i + 1);
		if (i >= w) visit(i, i - w);
		if (i < n - w) visit(i, i + w);
	}
	// 自動選択に限り、小さな孤立点を掃除する。透明画像と手で引いた線は変更しない。
	const seen = new Uint8Array(n);
	const threshold = Math.max(6, Math.floor(n / 2200));
	let remaining = 0;

	function connect(i) {
		if (!seen[i] && mask[i]) {
			seen[i] = 1;
			queue[size++] = i;
		}
	}

	for (let i = 0; i < n; i++) if (mask[i] && !seen[i]) {
			size = 0;
			connect(i);
			for (let j = 0; j < size; j++) {
				const q = queue[j];
				connect(q - 1);
				connect(q + 1);
				connect(q - w);
				connect(q + w);
			}
			if (size < threshold) for (let j = 0; j < size; j++) mask[queue[j]] = 0;
			else remaining += size;
		}
	// 無地などの判別しにくい写真は全体から始める。
	if (remaining < 6 || remaining > n * 0.96) mask.fill(255);
	return mask;
}

export function cutout(rgba, width, height) {
	const mask = new Uint8Array(width * height);
	if (rgba.length !== 4 * mask.length) throw new PhotoError('photoSizeMismatch');
	let opaque = true,
		peak = 0;
	for (let i = 0; i < mask.length; i++) {
		const a = (mask[i] = rgba[4 * i + 3]);
		if (a !== 255) opaque = false;
		if (a > peak) peak = a;
	}
	if (!peak) throw new PhotoError('photoTransparent');
	if (peak < 128) throw new PhotoError('photoLowOpacity');
	return opaque ? fromBorder(rgba, width, height) : mask;
}
export function photoField(pixels, width, height) {
	const mask = cutout(pixels, width, height);
	return makeMold({ pixels, width, height, mask, kind: 'photo', thickness: 0.87 });
}

// 筆の座標と半径は元画像の画素単位。最初の画素の中心が (0,0)。
export function brush(field, { x, y, radius: r, tool, strength = 0.19 }) {
	if (!(r > 0) || !Number.isFinite(x + y + r + strength)) return;
	const { width: w, height: h, mask, relief, pixels } = field;
	const x0 = Math.max(0, Math.ceil(x - r)),
		x1 = Math.min(w - 1, Math.floor(x + r));
	const y0 = Math.max(0, Math.ceil(y - r)),
		y1 = Math.min(h - 1, Math.floor(y + r));
	const step = Math.max(1, Math.round(r * 0.25));
	const temp = tool === 'smooth' && x1 >= x0 && y1 >= y0 ? new Float32Array((x1 - x0 + 1) * (y1 - y0 + 1)) : null;
	for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
			const t = 1 - ((i - x) ** 2 + (j - y) ** 2) / (r * r);
			if (t <= 0) continue;
			const k = j * w + i;
			if (tool === 'erase') mask[k] = 0;
			else if (tool === 'keep') mask[k] = pixels ? pixels[4 * k + 3] : 255;
			else if (mask[k] >= 128) {
				const weight = t * t;
				if (tool === 'smooth') {
					let total = 0,
						count = 0;
					for (let b = j - step; b <= j + step; b += step) for (let a = i - step; a <= i + step; a += step) {
							if (a < 0 || a >= w || b < 0 || b >= h || mask[b * w + a] < 128) continue;
							total += relief[b * w + a];
							count++;
						}
					temp[(j - y0) * (x1 - x0 + 1) + i - x0] = relief[k] + (total / count - relief[k]) * weight * 0.82;
				} else if (tool === 'raise' || tool === 'dent') {
					relief[k] = clamp(relief[k] + (tool === 'raise' ? 1 : -1) * weight * strength, 0.24, 2.2);
				}
			}
		}
	if (temp) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
				const value = temp[(j - y0) * (x1 - x0 + 1) + i - x0];
				if (value) relief[j * w + i] = value;
			}
}

export function frameOf(m, crop = true) {
	const { x0, y0, x1, y1, count } = activeBox(m),
		w = x1 - x0 + 1,
		h = y1 - y0 + 1;
	if (!count) throw new PhotoError('photoEmpty');
	if (count < 32 || Math.min(w, h) < 4 || Math.min(w, h) * 16 < Math.max(w, h) || count < w * h * 0.025) throw new PhotoError('photoTooThin');
	return crop ? { x: x0, y: y0, width: w, height: h } : { x: 0, y: 0, width: m.width, height: m.height };
}

// 画像の作業解像度のまま切り出す。色を縮小し直して消した領域の色を混ぜない。
export function prepareMold(m, { crop = true } = {}) {
	const { x, y, width, height } = frameOf(m, crop);

	function trim(values, channels = 1) {
		if (!values) return null;
		const result = new values.constructor(width * height * channels);
		for (let j = 0; j < height; j++) {
			const start = ((y + j) * m.width + x) * channels;
			result.set(values.subarray(start, start + width * channels), j * width * channels);
		}
		return result;
	}

	const shape = makeMold({
		...m,
		width,
		height,
		mask: trim(m.mask),
		relief: trim(m.relief),
		pixels: trim(m.pixels, 4),
		tag: trim(m.tag),
	});
	if (!hasSurface(shape)) throw new PhotoError('photoTooThin');
	for (let i = 0; i < shape.mask.length; i++) if (shape.mask[i] < 128) shape.relief[i] = 1;
	return finishedMold(shape);
}
