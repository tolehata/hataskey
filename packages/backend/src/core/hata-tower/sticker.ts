/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import sharp from 'sharp';
import { findIslands, shapeFromMask } from 'misskey-bubble-game';
import type { HataTowerShape } from 'misskey-bubble-game';

// 旗鯖fork: つみつみハタキュの素材。画像から体になる所を選び、白い縁を付けた絵と、縁まで含めた形を作る

const FORMATS = ['png', 'webp', 'jpeg'];
const MAX_PIXELS = 40_000_000;
const TIMEOUT_SEC = 10;
/** 体になる所を選ぶときの、長い辺の細かさ */
const READ = 512;
/** 仕上がりの一辺と、縁の太さ（4%） */
const SIZE = 256;
const BORDER = 10;
/** 形を読み取る細かさ。ハタキュの表（120）と近い粗さにする */
const SHAPE = 128;
const PARTS_MAX = 40;
const ALPHA_MIN = 70;
const TRANSPARENT_MIN = 0.005;
const BACKGROUND_TOLERANCE = 24;
const BACKGROUND_EDGE_RATIO = 0.9;
const ISLAND_MIN = 0.05;
const AREA_MIN = 0.03;
const CARD_RADIUS = 0.06;

export type StickerKind = 'cutout' | 'background' | 'card';
export type Sticker = { kind: StickerKind; webp: Buffer; shape: Omit<HataTowerShape, 'name'> };

export class StickerError extends Error {
	constructor(public readonly reason: 'unreadable' | 'tooLarge' | 'tooSmall') {
		super(`Hata tower sticker: ${reason}`);
	}
}

type Picture = { data: Buffer; width: number; height: number };

async function read(image: Buffer): Promise<Picture> {
	try {
		const { format, width, height } = await sharp(image).metadata();
		if (!FORMATS.includes(format)) throw new StickerError('unreadable');
		if (width * height > MAX_PIXELS) throw new StickerError('tooLarge');
		const { data, info } = await sharp(image, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
			.timeout({ seconds: TIMEOUT_SEC })
			.rotate()
			// 境目に元の絵に無い色の輪を作らない縮め方にする。背景の色の判定が狂うため
			.resize(READ, READ, { fit: 'inside', kernel: 'linear' })
			.toColourspace('srgb')
			.ensureAlpha()
			.raw()
			.toBuffer({ resolveWithObject: true });
		return { data, width: info.width, height: info.height };
	} catch (err) {
		throw err instanceof StickerError ? err : new StickerError('unreadable');
	}
}

// 塗り分けは、絵の周りに 1 画素の余白を足した正方形で行う。余白からたどれば、絵の四辺のすべてから入れる
const GRID = READ + 2;
const cell = (x: number, y: number) => (y + 1) * GRID + x + 1;

/** 絵の中で条件に合う所 */
function paint({ width, height }: Picture, test: (x: number, y: number) => boolean): Uint8Array {
	const mask = new Uint8Array(GRID * GRID);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) if (test(x, y)) mask[cell(x, y)] = 1;
	}
	return mask;
}

/** 外からたどれない所。wall の内側の穴も含む */
function enclosed(wall: Uint8Array): Uint8Array {
	const result = new Uint8Array(wall.length).fill(1);
	const stack = [0];
	result[0] = 0;
	while (stack.length > 0) {
		const c = stack.pop()!;
		const x = c % GRID;
		for (const d of [x > 0 ? c - 1 : -1, x < GRID - 1 ? c + 1 : -1, c - GRID, c + GRID]) {
			if (d < 0 || d >= wall.length || result[d] === 0 || wall[d] === 1) continue;
			result[d] = 0;
			stack.push(d);
		}
	}
	return result;
}

/** 大きいかたまりだけを残す */
function keepIslands(mask: Uint8Array): { body: Uint8Array; pixels: number } {
	const { labels, islands } = findIslands(mask, GRID);
	const kept = islands.filter(i => i.pixels >= islands[0].pixels * ISLAND_MIN);
	const ids = new Set(kept.map(i => i.id));
	return { body: Uint8Array.from(labels, id => ids.has(id) ? 1 : 0), pixels: kept.reduce((sum, i) => sum + i.pixels, 0) };
}

/** 四辺の色がそろっていれば、その色 */
function backgroundColor({ data, width, height }: Picture): number[] | null {
	const edge: number[] = [];
	for (let x = 0; x < width; x++) edge.push(x, (height - 1) * width + x);
	for (let y = 1; y < height - 1; y++) edge.push(y * width, y * width + width - 1);
	const color = [0, 1, 2].map(c => edge.map(i => data[i * 4 + c]).sort((a, b) => a - b)[edge.length >> 1]);
	const same = edge.filter(i => isNear(data, i, color)).length;
	return same >= edge.length * BACKGROUND_EDGE_RATIO ? color : null;
}

function isNear(data: Buffer, i: number, color: number[]): boolean {
	return color.every((v, c) => Math.abs(data[i * 4 + c] - v) <= BACKGROUND_TOLERANCE);
}

function pickBody(picture: Picture): { kind: StickerKind; body: Uint8Array; pixels: number } {
	const { data, width, height } = picture;
	const opaque = paint(picture, (x, y) => data[(y * width + x) * 4 + 3] > ALPHA_MIN);
	if (opaque.reduce((sum, v) => sum + v, 0) < width * height * (1 - TRANSPARENT_MIN)) {
		return { kind: 'cutout', ...keepIslands(enclosed(opaque)) };
	}

	const color = backgroundColor(picture);
	if (color != null) {
		const kept = keepIslands(enclosed(paint(picture, (x, y) => !isNear(data, y * width + x, color))));
		const ratio = kept.pixels / (width * height);
		if (ratio >= 0.05 && ratio <= 0.9) return { kind: 'background', ...kept };
	}

	const r = Math.min(Math.max(width, height) * CARD_RADIUS, Math.min(width, height) / 2);
	const body = paint(picture, (x, y) => Math.hypot(
		Math.max(r - x - 0.5, 0, x + 0.5 - (width - r)),
		Math.max(r - y - 0.5, 0, y + 0.5 - (height - r)),
	) <= r);
	return { kind: 'card', body, pixels: body.reduce((sum, v) => sum + v, 0) };
}

/** 体になる所だけを、縁の分を空けた大きさに縮める */
async function crop({ data, width, height }: Picture, body: Uint8Array): Promise<{ color: Picture; mask: Buffer }> {
	let [left, top, right, bottom] = [width, height, -1, -1];
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (body[cell(x, y)] === 0) continue;
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = y;
		}
	}
	const [w, h] = [right - left + 1, bottom - top + 1];
	const color = Buffer.alloc(w * h * 4);
	const mask = Buffer.alloc(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (body[cell(x + left, y + top)] === 0) continue;
			const from = ((y + top) * width + x + left) * 4;
			data.copy(color, (y * w + x) * 4, from, from + 4);
			mask[y * w + x] = 255;
		}
	}
	const scale = (SIZE - BORDER * 2) / Math.max(w, h);
	const size = { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), fit: 'fill' } as const;
	const [small, smallMask] = await Promise.all([
		sharp(color, { raw: { width: w, height: h, channels: 4 } }).resize(size).raw().toBuffer(),
		sharp(mask, { raw: { width: w, height: h, channels: 1 } }).resize(size).extractChannel(0).raw().toBuffer(),
	]);
	return { color: { data: small, width: size.width, height: size.height }, mask: smallMask };
}

/** 白い縁の濃さ（0〜1）。体の中は 1 */
function borderOf(mask: Buffer, width: number, height: number, left: number, top: number): Float32Array {
	const result = new Float32Array(SIZE * SIZE);
	const inBody = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] > 127;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (!inBody(x, y)) continue;
			result[(y + top) * SIZE + x + left] = 1;
			if (inBody(x - 1, y) && inBody(x + 1, y) && inBody(x, y - 1) && inBody(x, y + 1)) continue;
			for (let dy = -BORDER; dy <= BORDER; dy++) {
				for (let dx = -BORDER; dx <= BORDER; dx++) {
					const [px, py] = [x + left + dx, y + top + dy];
					if (px < 0 || py < 0 || px >= SIZE || py >= SIZE) continue;
					const strength = Math.min(1, BORDER + 0.5 - Math.hypot(dx, dy));
					if (strength > result[py * SIZE + px]) result[py * SIZE + px] = strength;
				}
			}
		}
	}
	return result;
}

export async function makeSticker(image: Buffer): Promise<Sticker> {
	const picture = await read(image);
	const { kind, body, pixels } = pickBody(picture);
	if (pixels < Math.max(picture.width, picture.height) ** 2 * AREA_MIN) throw new StickerError('tooSmall');

	const { color, mask } = await crop(picture, body);
	const left = (SIZE - color.width) >> 1;
	const top = (SIZE - color.height) >> 1;
	const border = borderOf(mask, color.width, color.height, left, top);

	const out = Buffer.alloc(SIZE * SIZE * 4);
	for (let y = 0; y < SIZE; y++) {
		for (let x = 0; x < SIZE; x++) {
			const i = (y * SIZE + x) * 4;
			const [cx, cy] = [x - left, y - top];
			const from = cx >= 0 && cy >= 0 && cx < color.width && cy < color.height ? (cy * color.width + cx) * 4 : -1;
			const alpha = from < 0 ? 0 : color.data[from + 3] / 255;
			for (let c = 0; c < 3; c++) out[i + c] = Math.round(255 * (1 - alpha) + (from < 0 ? 0 : color.data[from + c] * alpha));
			out[i + 3] = Math.round(border[y * SIZE + x] * 255);
		}
	}

	// 当たり判定は縁まで含める
	const step = SIZE / SHAPE;
	const solid = new Uint8Array(SHAPE * SHAPE);
	for (let i = 0; i < solid.length; i++) solid[i] = border[Math.floor(i / SHAPE) * step * SIZE + (i % SHAPE) * step] > 0.5 ? 1 : 0;
	const { outlines, parts } = shapeFromMask(solid, SHAPE, { minIslandRatio: ISLAND_MIN, maxParts: PARTS_MAX });
	if (parts.length === 0) throw new StickerError('tooSmall');

	return {
		kind,
		webp: await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ quality: 90 }).toBuffer(),
		shape: { card: false, w: 1, h: 1, hasDeco: false, outlines, parts },
	};
}
