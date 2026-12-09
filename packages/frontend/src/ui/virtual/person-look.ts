/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 顔の絵が読めないときの、作った顔の色と形（scene/presence.js の drawAvatar が読む hue と motif）を、人の id から決める。
// モックの作り物の人は、色相 0〜359 と形 0〜3（顔・夕日と波・葉・ねこ）を持っていた。形を持たない人には hue % 4 を使っていた
// （capsules-ui.js の asPerson、main.js の asCardNote）。ここでも同じ決め方にする。同じ id なら、どの画面でも同じ顔になる。

/** FNV-1a（32 ビット）。文字列の UTF-16 の単位ごとに混ぜる */
function hash(s: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}

export function personLook(id: string): { hue: number; motif: number } {
	const hue = hash(id) % 360;
	return { hue, motif: hue % 4 };
}
