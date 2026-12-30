/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataTowerPiece } from 'misskey-bubble-game';
import { i18n } from '@/i18n.js';
import { drawWholeTower } from './draw.js';
import { formatHeight } from './format.js';
import { getSprite, loadSprite } from './sprites.js';

const WIDTH = 900;
const HEIGHT = 1200;
const HEADER = 190;

/** 投稿に添える画像。上に題名と高さ、下に塔を描く */
export async function createShareImage(pieces: readonly HataTowerPiece[], height: number): Promise<Blob> {
	await Promise.all(pieces.map(piece => loadSprite(piece.shape)));
	const tower = window.document.createElement('canvas');
	tower.width = WIDTH;
	tower.height = HEIGHT - HEADER;
	drawWholeTower(tower.getContext('2d')!, tower.width, tower.height, pieces, getSprite);

	const canvas = window.document.createElement('canvas');
	canvas.width = WIDTH;
	canvas.height = HEIGHT;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#fff8e6';
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	ctx.drawImage(tower, 0, HEADER);
	ctx.fillStyle = '#143a6b';
	ctx.textAlign = 'center';
	ctx.font = '700 40px sans-serif';
	ctx.fillText(i18n.ts._hata._games._tower.title, WIDTH / 2, 66);
	ctx.font = '800 80px sans-serif';
	ctx.fillText(formatHeight(height), WIDTH / 2, 154);
	return await new Promise((resolve, reject) => canvas.toBlob(blob => blob == null ? reject(new Error('Failed to create an image')) : resolve(blob), 'image/png'));
}
