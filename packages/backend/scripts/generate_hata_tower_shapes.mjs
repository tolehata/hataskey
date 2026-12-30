/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// つみつみハタキュの形の表（packages/misskey-bubble-game/src/hata-tower/shapes.ts）を、ハタキュの絵から作り直す。
// 絵を足す・変えるたびに回す。--check は書かずに、今の表と違えば終了コード 1 で終わる。
//   node packages/backend/scripts/generate_hata_tower_shapes.mjs [--check]

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { findIslands, shapeFromIslands } from '../../misskey-bubble-game/src/hata-tower/outline.ts';

const SIZE = 120; // 読み取りの細かさ
// 離れて描かれた物は、着地すると消える飾りにする。ここに挙げた絵だけは、2 つ目に大きいかたまり（パソコン・本・花）も体に含める
const TWO_ISLANDS = new Set(['pc-exploding', 'studying', 'watering-flower']);
// 背景まで塗られた絵は、四角い写真の札にする
const CARDS = new Set(['sleeping', 'chef-cooking-tall']);

const art = new URL('../../frontend/assets/hatakyu/', import.meta.url);
const target = new URL('../../misskey-bubble-game/src/hata-tower/shapes.ts', import.meta.url);

async function readShape(name) {
	const image = sharp(readFileSync(new URL(`${name}.png`, art)));
	const { width, height } = await image.metadata();
	const longest = Math.max(width, height);
	if (CARDS.has(name)) {
		const w = Math.round(width / longest * 10000) / 10000;
		const h = Math.round(height / longest * 10000) / 10000;
		const box = [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }];
		return { name, card: true, w, h, hasDeco: false, outlines: [box], parts: [box] };
	}
	if (width !== height) throw new Error(`${name} is not square`);
	const alpha = await image.ensureAlpha().resize(SIZE, SIZE).extractChannel(3).raw().toBuffer();
	const { labels, islands } = findIslands(Uint8Array.from(alpha, a => a > 70 ? 1 : 0), SIZE);
	const body = islands.slice(0, TWO_ISLANDS.has(name) ? 2 : 1);
	return { name, card: false, w: 1, h: 1, hasDeco: islands.length > body.length, ...shapeFromIslands(labels, SIZE, body.map(i => i.id)) };
}

const names = readdirSync(art).filter(file => file.endsWith('.png')).map(file => file.slice(0, -4)).sort();
const shapes = [];
for (const name of names) shapes.push(await readShape(name));

const source = `/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// packages/backend/scripts/generate_hata_tower_shapes.mjs が書き出す。手で直さない
/* eslint-disable @stylistic/key-spacing, @stylistic/object-curly-spacing, @stylistic/comma-spacing, @stylistic/quotes */
import type { HataTowerShape } from './types.js';

export const HATA_TOWER_SHAPES: readonly HataTowerShape[] = [
${shapes.map(shape => `\t${JSON.stringify(shape)},`).join('\n')}
];
`;

if (process.argv.includes('--check')) {
	if (readFileSync(target, 'utf8') !== source) {
		console.error('hata-tower/shapes.ts is out of date');
		process.exitCode = 1;
	}
} else {
	writeFileSync(target, source);
	console.log(`${shapes.length} shapes, max parts ${Math.max(...shapes.map(s => s.parts.length))}`);
}
