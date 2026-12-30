/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HATAKYU_ASSET_BASE } from '@/utility/hatakyu-asset-table.js';
import { findShape } from './draw.js';
import type { TowerSprite } from './draw.js';

// 塔の上では 1 匹 96px。拡大と高精細の画面でも足りる大きさにそろえ、元の絵（500px）のまま持たない
const PIXELS = 288;
// 輪郭は少し粗いので、線の端が欠けないだけの余裕を持たせる
const MARGIN = 0.03;

function canvasOf(width: number, height: number) {
	const canvas = window.document.createElement('canvas');
	canvas.width = Math.round(width);
	canvas.height = Math.round(height);
	return { canvas, ctx: canvas.getContext('2d')! };
}

/** 絵を、本体（輪郭の内側）と飾り（残り）に分ける */
function split(name: string, image: HTMLImageElement): TowerSprite {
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

/** 絵を用意する。読めなければ null（次に求められたときに、もう一度読む） */
export function loadSprite(name: string): Promise<TowerSprite | null> {
	const cached = cache.get(name);
	if (cached != null) return Promise.resolve(cached);
	const loading = (async () => {
		const image = new Image();
		image.src = `${HATAKYU_ASSET_BASE}/${name}.png`;
		try {
			await image.decode();
			const sprite = split(name, image);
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

/** 今すぐ描ける絵。まだなら読み始めて null を返す */
export function getSprite(name: string): TowerSprite | null {
	const cached = cache.get(name);
	if (cached != null && !(cached instanceof Promise)) return cached;
	if (cached == null) void loadSprite(name);
	return null;
}
