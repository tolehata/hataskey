/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createRng } from '../../logic/rng.js';

export function* marketLamps() {
	for (let i = 0; i < 11; i++) {
		yield {
			x: 19.75 + 11.5 * i,
			z: -115 + (i % 2 ? -3.6 : 3.6),
			height: 3.47 + (i % 3) * 0.63,
			blue: i % 4 === 2,
		};
	}
}

// 店先の鉢とその樹冠が同じ位置を取るよう、柱間の芯を建築と植栽で共有する。
export function* pavilionBays(width) {
	const count = Math.ceil(width / 2.1);
	const w = (width - 0.57) / count;
	for (let i = 0; i < count; i++) yield { i, x: (i + 0.5 - count / 2) * w, w, count };
}

// 市場の地割りを建物と店先の客で共有する。内装や植栽の乱数に左右されない。
export function* marketPlots() {
	const plots = createRng(6325);
	for (const side of [-1, 1]) {
		const row = side < 0
			? ['cafe', 'greenhouse', 'books', 'cafe', 'theatre', 'cafe', 'books', 'greenhouse', 'cafe']
			: ['books', 'cafe', 'theatre', 'greenhouse', 'cafe', 'books', 'greenhouse', 'cafe', 'theatre'];
		let start = side < 0 ? 11.1 : 13.23;
		for (let i = 0; start < 130; i++) {
			const type = row[i % row.length];
			const width = (type === 'theatre' ? 14.2 : type === 'cafe' ? 8.8 : 11.1) + plots() * 3.64;
			const frontage = 9.87 + plots() * 1.56;
			const style = Math.floor(plots() * 6);
			const top = 15 + Math.floor(plots() * 4) * 3.64 + (i % 4 === 0 ? 12 : 0);
			yield { type, x: start + width / 2, z: -115 + side * frontage, width, top, i, frontage, side, style };
			start += width + 0.18 + (i % 3 === 2 ? 1.63 : 0.1);
		}
	}
}
