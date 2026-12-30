/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HATAKYU_ASSET_BASE } from '@/utility/hatakyu-asset-table.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { findShape } from './draw.js';
import { findMaterial, materialNames } from './materials.js';
import type { TowerSprite } from './draw.js';

// 塔の上では 1 匹 96px。拡大と高精細の画面でも足りる大きさにそろえ、元の絵（500px）のまま持たない
const PIXELS = 288;
// 輪郭は少し粗いので、線の端が欠けないだけの余裕を持たせる
const MARGIN = 0.03;
/** 先に読む素材の絵を、同時に読む数 */
const PRELOADS = 4;

function canvasOf(width: number, height: number) {
	const canvas = window.document.createElement('canvas');
	canvas.width = Math.round(width);
	canvas.height = Math.round(height);
	return { canvas, ctx: canvas.getContext('2d')! };
}

/** 絵を、本体（輪郭の内側）と飾り（残り）に分ける */
function split(name: string, image: CanvasImageSource): TowerSprite {
	const shape = findShape(name)!;
	const whole = canvasOf(PIXELS * shape.w, PIXELS * shape.h);
	whole.ctx.imageSmoothingQuality = 'high';
	whole.ctx.drawImage(image, 0, 0, whole.canvas.width, whole.canvas.height);
	if (!shape.hasDeco) return { main: whole.canvas, deco: null };

	const part = (keepBody: boolean) => {
		const { canvas, ctx } = canvasOf(PIXELS, PIXELS);
		ctx.drawImage(whole.canvas, 0, 0);
		const mask = canvasOf(PIXELS, PIXELS);
		mask.ctx.beginPath();
		for (const outline of shape.outlines) {
			outline.forEach((p, i) => {
				const [x, y] = [(p.x + 0.5) * PIXELS, (p.y + 0.5) * PIXELS];
				if (i === 0) mask.ctx.moveTo(x, y);
				else mask.ctx.lineTo(x, y);
			});
			mask.ctx.closePath();
		}
		mask.ctx.lineWidth = MARGIN * PIXELS;
		mask.ctx.lineJoin = 'round';
		mask.ctx.fill();
		mask.ctx.stroke();
		ctx.globalCompositeOperation = keepBody ? 'destination-in' : 'destination-out';
		ctx.drawImage(mask.canvas, 0, 0);
		return canvas;
	};
	return { main: part(true), deco: part(false) };
}

const cache = new Map<string, TowerSprite | Promise<TowerSprite | null>>();

async function read(name: string): Promise<TowerSprite> {
	const material = findMaterial(name);
	if (material == null) {
		const image = new Image();
		image.src = `${HATAKYU_ASSET_BASE}/${name}.png`;
		await image.decode();
		return split(name, image);
	}
	// 別の場所の絵をそのまま描くと、塔を画像に書き出せなくなる
	const { url } = material.image;
	const isSameOrigin = new URL(url, window.location.href).origin === window.location.origin;
	// ファイルが無いときの返事にも代わりの画像が入っているので、読めたかは番号で確かめる
	const res = await window.fetch(isSameOrigin ? url : getProxiedImageUrl(url, undefined, true, true));
	if (!res.ok) throw new Error(`Failed to load the material: ${res.status}`);
	const image = await window.createImageBitmap(await res.blob());
	try {
		return split(name, image);
	} finally {
		image.close();
	}
}

/** 前の回だけで使った素材の絵を忘れる */
function forgetOldMaterials() {
	for (const name of cache.keys()) if (findShape(name) == null) cache.delete(name);
}

/** 絵を用意する。読めなければ null（次に求められたときに、もう一度読む） */
export function loadSprite(name: string): Promise<TowerSprite | null> {
	const cached = cache.get(name);
	if (cached != null) return Promise.resolve(cached);
	if (findShape(name) == null) return Promise.resolve(null);
	forgetOldMaterials();
	const loading = (async () => {
		try {
			const sprite = await read(name);
			cache.set(name, sprite);
			return sprite;
		} catch {
			// 描くたびに読み直さないよう、少し待ってから忘れる
			window.setTimeout(() => cache.delete(name), 3000);
			return null;
		}
	})();
	cache.set(name, loading);
	return loading;
}

/** この回の素材の絵を先に読む。遊んでいる途中で素材が削除されても、描き続けられる */
export async function preloadMaterials(): Promise<void> {
	const names = materialNames();
	await Promise.all(Array.from({ length: PRELOADS }, async () => {
		for (let name = names.shift(); name != null; name = names.shift()) await loadSprite(name);
	}));
}

/** 今すぐ描ける絵。まだなら読み始めて null を返す */
export function getSprite(name: string): TowerSprite | null {
	const cached = cache.get(name);
	if (cached != null && !(cached instanceof Promise)) return cached;
	if (cached == null) void loadSprite(name);
	return null;
}
