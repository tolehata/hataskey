/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HATA_TOWER, HATA_TOWER_SHAPES, hataTowerImageOffset } from 'misskey-bubble-game';
import type { HataTowerPiece, HataTowerShape } from 'misskey-bubble-game';
import { findMaterial } from './materials.js';

const { CM, SIZE, BASE_W } = HATA_TOWER;
const BASE_H = 58;

/** 本体と、本体から離れて描かれた飾り（吹き出しなど。着地すると消える） */
export type TowerSprite = { main: CanvasImageSource; deco: CanvasImageSource | null };

export type TowerView = {
	/** canvas の大きさ（画素） */
	width: number;
	height: number;
	/** 画面の真ん中に来る高さ（塔の座標） */
	centerY: number;
	zoom: number;
	/** 上からここまで（画素）は「次」の札があるので、目盛りを描かない */
	markTop?: number;
	pieces: readonly HataTowerPiece[];
	/** まだ読めていなければ null */
	sprite: (name: string) => TowerSprite | null;
	deco: (id: number) => number;
	/** 最高記録の線（cm） */
	best: number | null;
	bestLabel: string;
	/** これから落とす駒 */
	aim: { shape: string; x: number; y: number; angle: number; groundY: number } | null;
};

const shapes = new Map(HATA_TOWER_SHAPES.map(shape => [shape.name, shape]));

export function findShape(name: string): HataTowerShape | undefined {
	return shapes.get(name) ?? findMaterial(name)?.shape;
}

// 高さで空の色が変わる。塗りは 1 色だけ
const SKY: [heightCm: number, color: [number, number, number]][] = [
	[0, [191, 224, 238]], [120, [150, 203, 236]], [260, [243, 190, 140]], [420, [38, 58, 110]], [700, [16, 24, 54]],
];

export function skyColor(heightCm: number): [number, number, number] {
	const next = SKY.findIndex(([height]) => heightCm < height);
	if (next < 0) return SKY[SKY.length - 1][1];
	if (next === 0) return SKY[0][1];
	const [[h0, c0], [h1, c1]] = [SKY[next - 1], SKY[next]];
	const rate = (heightCm - h0) / (h1 - h0);
	return [0, 1, 2].map(i => Math.round(c0[i] + (c1[i] - c0[i]) * rate)) as [number, number, number];
}

export function isNightSky(heightCm: number): boolean {
	return heightCm > 330;
}

/** 画面の真ん中の高さ（cm） */
export function viewHeight(centerY: number): number {
	return Math.max(0, -centerY / CM);
}

/** 飾りの濃さ。落としている駒だけに出し、着地したら消す */
export class DecoFader {
	private readonly states = new Map<number, { y: number; speed: number; fell: boolean; landed: boolean; opacity: number }>();

	/** 落としている駒が、ちょうど着地したら true */
	public update(pieces: readonly HataTowerPiece[], fallingId: number | null, dt: number): boolean {
		let landed = false;
		for (const { id, y } of pieces) {
			const state = this.states.get(id);
			if (state == null) {
				const isNew = id === fallingId;
				this.states.set(id, { y, speed: 0, fell: false, landed: !isNew, opacity: isNew ? 1 : 0 });
				continue;
			}
			// px / ms。落ちる速さはおよそ 0.24。1 回の描画で塔が進む歩数は揺れるので、30 ms ほどでならす
			if (dt > 0) state.speed += ((y - state.y) / dt - state.speed) * Math.min(1, dt / 30);
			if (state.speed > 0.15) state.fell = true;
			else if (state.fell && !state.landed && state.speed < 0.08) landed = state.landed = true;
			if (state.landed || id !== fallingId) state.opacity = Math.max(0, state.opacity - dt / 420);
			state.y = y;
		}
		const present = new Set(pieces.map(p => p.id));
		for (const id of this.states.keys()) if (!present.has(id)) this.states.delete(id);
		return landed;
	}

	public opacity(id: number): number {
		return this.states.get(id)?.opacity ?? 0;
	}
}

/** 絵の中心を原点にして、1 匹を描く */
export function drawPiece(ctx: CanvasRenderingContext2D, name: string, sprite: TowerSprite | null, deco: number): void {
	const shape = findShape(name);
	if (shape == null) return;
	const w = SIZE * shape.w;
	const h = SIZE * shape.h;
	if (sprite == null) {
		// 絵が届くまでは、形だけを出す
		ctx.fillStyle = '#fff8e6';
		ctx.beginPath();
		for (const outline of shape.outlines) {
			outline.forEach((p, i) => i === 0 ? ctx.moveTo(p.x * SIZE, p.y * SIZE) : ctx.lineTo(p.x * SIZE, p.y * SIZE));
			ctx.closePath();
		}
		ctx.fill();
		return;
	}
	if (shape.card) {
		ctx.save();
		ctx.beginPath();
		ctx.roundRect(-w / 2, -h / 2, w, h, 5);
		ctx.clip();
		ctx.drawImage(sprite.main, -w / 2, -h / 2, w, h);
		ctx.restore();
		ctx.strokeStyle = '#0b6fe8';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.roundRect(-w / 2, -h / 2, w, h, 5);
		ctx.stroke();
		return;
	}
	ctx.drawImage(sprite.main, -w / 2, -h / 2, w, h);
	if (sprite.deco != null && deco > 0) {
		ctx.globalAlpha = deco;
		ctx.drawImage(sprite.deco, -w / 2, -h / 2, w, h);
		ctx.globalAlpha = 1;
	}
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.lineTo(x2, y2);
	ctx.stroke();
}

export function drawTower(ctx: CanvasRenderingContext2D, view: TowerView): void {
	const { width, height, centerY, zoom } = view;
	const cm = viewHeight(centerY);
	const night = isNightSky(cm);
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.fillStyle = `rgb(${skyColor(cm).join()})`;
	ctx.fillRect(0, 0, width, height);
	ctx.setTransform(zoom, 0, 0, zoom, width / 2, height / 2 - centerY * zoom);
	const half = width / zoom / 2;
	const top = centerY - height / zoom / 2;
	const bottom = centerY + height / zoom / 2;

	// 50cm ごとの目盛り
	ctx.font = '700 11px sans-serif';
	ctx.textAlign = 'right';
	ctx.lineWidth = 1;
	ctx.strokeStyle = ctx.fillStyle = night ? '#ffffff99' : '#143a6b99';
	for (let mark = 50; -mark * CM > top; mark += 50) {
		const y = -mark * CM;
		if (y > bottom || (y - top) * zoom < (view.markTop ?? 0)) continue;
		line(ctx, half - 26, y, half, y);
		ctx.fillText(`${mark} cm`, half - 30, y + 4);
	}
	if (view.best != null && view.best > 0) {
		const y = -view.best * CM;
		ctx.strokeStyle = '#f3a531';
		ctx.lineWidth = 2;
		ctx.setLineDash([7, 6]);
		line(ctx, -half, y, half, y);
		ctx.setLineDash([]);
		ctx.fillStyle = night ? '#ffd489' : '#8a5200';
		ctx.textAlign = 'left';
		ctx.fillText(view.bestLabel, -half + 8, y - 6);
	}

	// 机と台
	ctx.fillStyle = '#e7b768';
	ctx.fillRect(-half, BASE_H, half * 2, 900);
	ctx.fillStyle = '#143a6b';
	ctx.fillRect(-half, BASE_H, half * 2, 2);
	ctx.fillStyle = '#fff8e6';
	ctx.strokeStyle = '#0b6fe8';
	ctx.lineWidth = 2.5;
	ctx.beginPath();
	ctx.roundRect(-BASE_W / 2, 0, BASE_W, BASE_H, [6, 6, 0, 0]);
	ctx.fill();
	ctx.stroke();
	line(ctx, -BASE_W / 2, 13, BASE_W / 2, 13);

	for (const { id, shape: name, x, y, angle } of view.pieces) {
		const shape = findShape(name);
		if (shape == null) continue;
		const offset = hataTowerImageOffset(shape);
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(angle);
		ctx.translate(offset.x, offset.y);
		drawPiece(ctx, name, view.sprite(name), view.deco(id));
		ctx.restore();
	}

	if (view.aim != null) {
		const { shape, x, y, angle, groundY } = view.aim;
		ctx.strokeStyle = night ? '#ffffff88' : '#143a6b66';
		ctx.lineWidth = 2;
		ctx.setLineDash([3, 7]);
		line(ctx, x, y + 52, x, groundY);
		ctx.setLineDash([]);
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(angle);
		drawPiece(ctx, shape, view.sprite(shape), 1);
		ctx.restore();
	}
}

/** 塔の全体を、canvas に収めて描く（結果の画面と、投稿する画像） */
export function drawWholeTower(ctx: CanvasRenderingContext2D, width: number, height: number, pieces: readonly HataTowerPiece[], sprite: TowerView['sprite']): void {
	const top = pieces.reduce((max, piece) => Math.max(max, -piece.y), 0) + SIZE;
	const zoom = Math.min(height / (Math.max(200, top) + 90), width / 330);
	drawTower(ctx, { width, height, zoom, centerY: 90 - height / zoom / 2, pieces, sprite, deco: () => 0, best: null, bestLabel: '', aim: null });
}
