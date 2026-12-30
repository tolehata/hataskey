/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import sharp from 'sharp';
import type { HataTowerPoint } from 'misskey-bubble-game';
import { makeSticker, StickerError } from '@/core/hata-tower/sticker.js';

const area = (points: HataTowerPoint[]) => points.reduce((sum, a, i) => {
	const b = points[(i + 1) % points.length];
	return sum + a.x * b.y - b.x * a.y;
}, 0) / 2;
const totalArea = (outlines: HataTowerPoint[][]) => outlines.reduce((sum, o) => sum + Math.abs(area(o)), 0);

const svg = (body: string, w = 400, h = 400) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`));
const png = (body: string, w?: number, h?: number) => svg(body, w, h).png().toBuffer();

function noise(w: number, h: number) {
	let n = 7;
	const data = Buffer.from(Array.from({ length: w * h * 3 }, () => (n = (n * 16807) % 2147483647) % 256));
	return sharp(data, { raw: { width: w, height: h, channels: 3 } });
}

async function pixels(webp: Buffer) {
	const { data, info } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	return { info, at: (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)] };
}

const reasonOf = (image: Buffer) => makeSticker(image).then(() => 'ok', err => err instanceof StickerError ? err.reason : err);

describe('つみつみハタキュの素材の縁取り', () => {
	test('透過の絵は、形に沿って切り抜いて白い縁を付ける', async () => {
		const { kind, shape, webp } = await makeSticker(await png('<circle cx="150" cy="200" r="100" fill="#c00"/>'));
		expect(kind).toBe('cutout');
		// 余白は詰める。縁は長い辺の 4%
		expect(totalArea(shape.outlines)).toBeGreaterThan(Math.PI / 4 * 0.95);
		expect(totalArea(shape.outlines)).toBeLessThan(Math.PI / 4 * 1.05);
		const { info, at } = await pixels(webp);
		expect([info.width, info.height]).toEqual([256, 256]);
		expect(at(128, 128)[0]).toBeGreaterThan(180);
		expect(at(128, 128)[1]).toBeLessThan(30);
		expect(at(128, 5).every(v => v > 235)).toBe(true);
		expect(at(3, 3)[3]).toBe(0);
	});

	test('線だけの絵は、内側を白で埋める', async () => {
		const { shape, webp } = await makeSticker(await png('<circle cx="200" cy="200" r="150" fill="none" stroke="#000" stroke-width="12"/>'));
		expect(shape.outlines).toHaveLength(1);
		expect((await pixels(webp)).at(128, 128).every(v => v > 235)).toBe(true);
	});

	test('背景と同じ色が中にあっても、外側からつながる背景だけを抜く', async () => {
		const { kind, webp } = await makeSticker(await png('<rect width="400" height="400" fill="#fff"/><circle cx="200" cy="200" r="120" fill="#00c"/><circle cx="200" cy="200" r="50" fill="#fff"/>'));
		expect(kind).toBe('background');
		const { at } = await pixels(webp);
		expect(at(128, 128).every(v => v > 235)).toBe(true);
		expect(at(128, 40)[2]).toBeGreaterThan(150);
		expect(at(3, 3)[3]).toBe(0);
	});

	test('背景の色は、白でなくても抜ける', async () => {
		const { kind, webp } = await makeSticker(await png('<rect width="400" height="400" fill="#253"/><circle cx="200" cy="200" r="120" fill="#fc0"/>'));
		expect(kind).toBe('background');
		expect((await pixels(webp)).at(3, 3)[3]).toBe(0);
	});

	test('写真は、角丸の札にする', async () => {
		const { kind, shape, webp } = await makeSticker(await noise(300, 200).png().toBuffer());
		expect(kind).toBe('card');
		// 縁はこちらで付けるので、描く側の札の枠は使わない
		expect(shape.card).toBe(false);
		const { info, at } = await pixels(webp);
		expect([info.width, info.height]).toEqual([256, 256]);
		expect(at(128, 20)[3]).toBe(0);
		expect(at(128, 128)[3]).toBe(255);
		const [xs, ys] = [shape.outlines[0].map(p => p.x), shape.outlines[0].map(p => p.y)];
		expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1, 1);
		expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.69, 1);
	});

	test.each([['少なすぎる', 40], ['多すぎる', 392]])('背景を抜いた残りが%sときは、札にする', async (_, size) => {
		const at = (400 - size) / 2;
		expect((await makeSticker(await png(`<rect width="400" height="400" fill="#fff"/><rect x="${at}" y="${at}" width="${size}" height="${size}" fill="#c00"/>`))).kind).toBe('card');
	});

	test('離れた物は、本体の 5% 以上の大きさだけ残す', async () => {
		const { shape, webp } = await makeSticker(await png('<rect x="20" y="20" width="200" height="200" fill="#c00"/><rect x="300" y="20" width="60" height="60" fill="#0a0"/><rect x="20" y="340" width="20" height="20" fill="#00c"/>'));
		expect(shape.outlines).toHaveLength(2);
		expect(shape.hasDeco).toBe(false);
		// 捨てた物は、絵にも残らない
		const { data } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
		let blue = 0;
		for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0 && data[i + 2] > 150 && data[i] < 80) blue++;
		expect(blue).toBe(0);
	});

	test('複雑な形でも、部品は凸で 40 個まで', async () => {
		const spikes = Array.from({ length: 80 }, (_, i) => {
			const [a, r] = [i / 80 * Math.PI * 2, i % 2 ? 195 : 90];
			return `${200 + Math.cos(a) * r},${200 + Math.sin(a) * r}`;
		}).join(' ');
		const { shape } = await makeSticker(await png(`<polygon points="${spikes}" fill="#c00"/>`));
		expect(shape.parts.length).toBeGreaterThan(0);
		expect(shape.parts.length).toBeLessThanOrEqual(40);
		for (const part of shape.parts) {
			const sign = Math.sign(area(part));
			part.forEach((b, i) => {
				const a = part[(i + part.length - 1) % part.length];
				const c = part[(i + 1) % part.length];
				expect(sign * ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))).toBeGreaterThan(-1e-4);
			});
		}
	});

	test('スマートフォンの写真は見た目の向きにし、撮影の情報を残さない', async () => {
		const jpeg = await noise(300, 150).jpeg().withExif({ IFD0: { Copyright: 'secret' } }).withMetadata({ orientation: 6 }).toBuffer();
		const { shape, webp } = await makeSticker(jpeg);
		const [xs, ys] = [shape.outlines[0].map(p => p.x), shape.outlines[0].map(p => p.y)];
		expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(Math.max(...xs) - Math.min(...xs));
		const metadata = await sharp(webp).metadata();
		expect(metadata.format).toBe('webp');
		expect(metadata.exif).toBeUndefined();
	});

	test('小さすぎる・細すぎる・壊れた・大きすぎる画像を断る', async () => {
		expect(await reasonOf(await png(''))).toBe('tooSmall');
		expect(await reasonOf(await png('<rect x="0" y="200" width="400" height="1" fill="#000"/>'))).toBe('tooSmall');
		expect(await reasonOf(await noise(600, 6).png().toBuffer())).toBe('tooSmall');
		expect(await reasonOf(Buffer.from('not an image'))).toBe('unreadable');
		const broken = await noise(300, 300).png().toBuffer();
		expect(await reasonOf(broken.subarray(0, broken.length / 2))).toBe('unreadable');
		expect(await reasonOf(await sharp({ create: { width: 8002, height: 5000, channels: 3, background: '#fff' } }).png().toBuffer())).toBe('tooLarge');
	});

	test('PNG・WebP・JPEG 以外は読まない', async () => {
		expect(await reasonOf(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100"/></svg>'))).toBe('unreadable');
		expect(await reasonOf(await svg('<rect width="100" height="100"/>', 100, 100).gif().toBuffer())).toBe('unreadable');
	});
});
