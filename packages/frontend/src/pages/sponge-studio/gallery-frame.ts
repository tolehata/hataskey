/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BufferAttribute, BufferGeometry } from 'three';
import type { Endpoints } from 'misskey-js';
import { makeMold, PhotoError } from './mold.js';

type Print = Endpoints['hata/sponge/list']['res'][number]['thumbnail'];
type Frame = Endpoints['hata/sponge/show']['res']['frame'];
type Mold = Endpoints['hata/sponge/play']['res']['mold'];
type Original = {
	width: number;
	height: number;
	pixels: Uint8Array | Uint8ClampedArray;
	mask: Uint8Array;
	relief: Float32Array;
};

function check(ok: boolean): asserts ok {
	if (!ok) throw new PhotoError('photoComplex');
}

function bytes(text: string, max: number) {
	check(text.length <= Math.ceil(max / 3) * 4);
	const data = atob(text);
	check(data.length > 0 && data.length <= max);
	return Uint8Array.from(data, c => c.charCodeAt(0));
}

function pixelsOf(width: number, height: number, data: string, max: number) {
	check([width, height].every(v => Number.isInteger(v) && v > 0 && v <= max));
	const pixels = bytes(data, 4 * width * height);
	check(pixels.length === 4 * width * height);
	return pixels;
}

// 端末やドライブの写真ではなく、輪郭を確定した型の可視画素だけを縮小する。
// 4 バイト目は表の高さ。取り除いた領域は高さも色もゼロのままにする。
export function packMold(source: Original): Mold {
	const { width: w, height: h, pixels, mask, relief } = source;
	const scale = Math.min(1, 384 / Math.max(w, h));
	const width = Math.round(w * scale), height = Math.round(h * scale);
	check(Math.min(width, height) >= 4 && Math.max(width, height) <= 16 * Math.min(width, height));
	const packed = new Uint8Array(4 * width * height);
	let visible = 0, perimeter = 0;
	for (let y = 0; y < height; y++) {
		const top = Math.floor(y * h / height), bottom = Math.floor((y + 1) * h / height);
		for (let x = 0; x < width; x++) {
			const left = Math.floor(x * w / width), right = Math.floor((x + 1) * w / width);
			let red = 0, green = 0, blue = 0, depth = 0, count = 0;
			for (let j = top; j < bottom; j++) {
				for (let i = left; i < right; i++) {
					const n = j * w + i, p = n * 4;
					if (mask[n] < 128 || !pixels[p + 3]) continue;
					red += pixels[p];
					green += pixels[p + 1];
					blue += pixels[p + 2];
					depth += relief[n];
					count++;
				}
			}
			if (2 * count < (right - left) * (bottom - top)) continue;
			const offset = (x + y * width) * 4;
			packed[offset] = Math.round(red / count);
			packed[offset + 1] = Math.round(green / count);
			packed[offset + 2] = Math.round(blue / count);
			packed[offset + 3] = Math.max(1, Math.min(197, Math.round(100 * depth / count) - 23));
			visible++;
			perimeter += 4;
			if (x && packed[offset - 1]) perimeter -= 2;
			if (y && packed[offset - 4 * width + 3]) perimeter -= 2;
		}
	}
	check(visible >= 16 && visible >= width * height * 0.025 && perimeter <= 8192);
	let value = '';
	for (let i = 0; i < packed.length; i += 8192) value += String.fromCharCode(...packed.subarray(i, i + 8192));
	return { width, height, data: btoa(value) };
}

// 本人の公開前見本と、試遊を許されたコピーにだけ使用する。編集の原本とは結びつけない。
export function playMold({ width, height, data }: Mold) {
	const pixels = pixelsOf(width, height, data, 384);
	const mask = new Uint8Array(width * height);
	const relief = new Float32Array(mask.length).fill(1);
	for (let i = 0; i < mask.length; i++) {
		const level = pixels[4 * i + 3];
		if (!level) continue;
		check(level <= 197);
		mask[i] = pixels[4 * i + 3] = 255;
		relief[i] = (level + 23) / 100;
	}
	const options = { width, height, mask, relief, kind: 'photo', thickness: 0.87 };
	return { ...makeMold(options), pixels };
}

// 立体の分割幅より細い縞も送信対象になる。立体化や輪郭の補間を通さず、送信する型の全画素を描く。
export function drawPrint(canvas: HTMLCanvasElement, { width, height, pixels }: ReturnType<typeof playMold>) {
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	check(!!ctx);
	const print = ctx.createImageData(width, height);
	print.data.set(pixels);
	ctx.putImageData(print, 0, 0);
}

// 鑑賞はサーバーが確定した三角形。高さマップも物理格子も復元しない。
export function stillFrame({ width, height, rgba, vertices, indices }: Frame) {
	const pixels = pixelsOf(width, height, rgba, 384);
	const mask = Uint8Array.from({ length: width * height }, (_, i) => pixels[i * 4 + 3]);
	const { relief, ...shape } = makeMold({ width, height, kind: 'photo', thickness: 0.87 });
	const mold = { ...shape, pixels, mask };
	const points = new DataView(bytes(vertices, 8 * 65535).buffer);
	const triangles = new DataView(bytes(indices, 12 * 65535).buffer);
	const count = points.byteLength / 8;
	check(Number.isInteger(count) && triangles.byteLength % 6 === 0);
	const position = new Float32Array(3 * count);
	const material = new Float32Array(3 * count);
	const uv = new Float32Array(2 * count);
	for (let i = 0; i < count; i++) {
		const offset = 8 * i;
		const x = points.getInt16(offset, true) / 10000, y = points.getInt16(offset + 2, true) / 10000;
		position[3 * i] = x;
		position[3 * i + 1] = y;
		position[3 * i + 2] = points.getInt16(offset + 4, true) / 10000;
		material[3 * i] = points.getUint8(offset + 6) / 255;
		material[3 * i + 2] = points.getUint8(offset + 7) / 1000;
		uv[2 * i] = 0.5 + x / mold.sx;
		uv[2 * i + 1] = 0.5 - y / mold.sy;
	}
	const index = new Uint16Array(triangles.byteLength / 2);
	for (let i = 0; i < index.length; i++) {
		index[i] = triangles.getUint16(2 * i, true);
		check(index[i] < count);
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(position, 3));
	geometry.setIndex(new BufferAttribute(index, 1));
	geometry.computeVertexNormals();
	const normal = geometry.getAttribute('normal').array;
	geometry.dispose();
	const staticSurface = {
		position, normal, axis: normal, rest: position, uv, material, index,
		state: new Float32Array(2 * count), part: new Uint16Array(count),
	};
	return { mold, staticSurface, sleeping: true, cols: [], fibres: [], floor: null };
}

// 一覧で取得するのは小さな絵柄だけ。斜めから見た厚みと影を重ね、作品の型を要求しない。
export function drawThumbnail(canvas: HTMLCanvasElement, { width, height, rgba }: Print) {
	const pixels = pixelsOf(width, height, rgba, 80);
	const image = canvas.ownerDocument.createElement('canvas');
	image.width = width;
	image.height = height;
	const ctx = canvas.getContext('2d'), face = image.getContext('2d');
	if (!ctx || !face) return;
	const print = face.createImageData(width, height);
	print.data.set(pixels);
	face.putImageData(print, 0, 0);
	canvas.width = 480;
	canvas.height = 320;
	const scale = Math.min(314 / (width + height * 0.28), 208 / (height * 0.8 + width * 0.22));
	const w = width * scale, h = height * scale;
	ctx.setTransform(1, 0.22, -0.28, 0.8, 240, 171);
	ctx.shadowBlur = 27;
	ctx.shadowColor = '#25484666';
	ctx.shadowOffsetY = 14;
	ctx.drawImage(image, -w / 2, -h / 2, w, h);
	ctx.shadowColor = 'transparent';
	for (let depth = 0; depth <= 30; depth += 2) {
		ctx.setTransform(1, 0.22, -0.28, 0.8, 240, 171 - depth);
		ctx.drawImage(image, -w / 2, -h / 2, w, h);
		if (!depth) {
			face.globalCompositeOperation = 'source-atop';
			face.fillStyle = '#23404252';
			face.fillRect(0, 0, width, height);
		}
		if (depth === 28) face.putImageData(print, 0, 0);
	}
}

// 公開前の量子化した型と管理画面の静止立体は工房の照明で撮る。
// 描画用の WebGL コンテキストを増やさず、例外時にも表示先と視点を戻す。
export function photograph(scene: import('./scene.js').StudioScene, canvas: HTMLCanvasElement, world: unknown) {
	const gl = scene.renderer.getContext();
	if (gl.isContextLost()) return false;
	const saved = scene.saveView(), current = scene.world, room = scene.bench.room.value;
	try {
		// 公開の確認では、選んだ背景によらず同じ光で色を見せる。
		scene.bench.room.value = 0;
		canvas.width = 600;
		canvas.height = 400;
		scene.renderer.setDrawingBufferSize(canvas.width, canvas.height, 1);
		scene.camera.aspect = canvas.width / canvas.height;
		scene.setWorld(world);
		scene.view = { pitch: 0.91, yaw: 0.34, zoom: 1 };
		scene.frame();
		scene.view = { zoom: 1.17 };
		scene.render();
		const context = canvas.getContext('2d');
		check(!!context);
		context.drawImage(scene.canvas, 0, 0);
		// 工房の背景は不透明。描画途中の失効で全面が透明なら公開確認には使用しない。
		return !gl.isContextLost() && context.getImageData(0, 0, 1, 1).data[3] > 0;
	} finally {
		scene.bench.room.value = room;
		scene.resize();
		scene.setWorld(current);
		scene.restoreView(saved);
		scene.render();
	}
}
