/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 画面の小さな明るさの地図と、板の後ろの明るさ（小さなUI 仕様 5.5）。three も DOM も使わない。
// 板の明るさは、重なるマスのうち明るい方から 1 割の所（90% 点）。一番明るい所に合わせると、小さな光の点でも濃くなりすぎる。

import { relLum } from './contrast.js';

// 0〜255 の値ごとの、相対輝度への寄与（R・G・B）
const LUT = [0.2126, 0.7152, 0.0722].map(k => Float32Array.from({ length: 256 }, (_, v) => k * relLum(v, v, v)));
let scratch = new Float32Array(0);

/**
 * RGBA（上の行から）を f×f のマスにまとめ、マスごとの相対輝度の平均を出す。w と h は f で割り切れるものとする。
 * @returns {{ w: number, h: number, lum: Float32Array }}
 */
export function downsampleLuma(rgba, w, h, f) {
	const mw = w / f, mh = h / f;
	const lum = new Float32Array(mw * mh);
	const [lr, lg, lb] = LUT;
	for (let y = 0; y < h; y++) {
		const row = Math.floor(y / f) * mw;
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			lum[row + Math.floor(x / f)] += lr[rgba[i]] + lg[rgba[i + 1]] + lb[rgba[i + 2]];
		}
	}
	const n = f * f;
	for (let i = 0; i < lum.length; i++) lum[i] /= n;
	return { w: mw, h: mh, lum };
}

/**
 * 画面上の四角（CSS ピクセル）に重なるマスの p 分位。画面の外の部分は除き、重なるマスがなければ null。
 * @param {{ w: number, h: number, lum: Float32Array }} map
 * @param {{ left: number, top: number, right: number, bottom: number }} rect
 * @param {{ w: number, h: number }} view 画面の大きさ（CSS ピクセル）
 */
export function regionLum(map, rect, view, p = 0.9) {
	const l = Math.max(0, rect.left), r = Math.min(view.w, rect.right);
	const t = Math.max(0, rect.top), b = Math.min(view.h, rect.bottom);
	if (r <= l || b <= t) return null;
	const cw = view.w / map.w, ch = view.h / map.h;
	const x0 = Math.floor(l / cw), x1 = Math.min(map.w, Math.ceil(r / cw));
	const y0 = Math.floor(t / ch), y1 = Math.min(map.h, Math.ceil(b / ch));
	const n = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
	if (!n) return null;
	if (scratch.length < n) scratch = new Float32Array(map.w * map.h);
	let k = 0;
	for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) scratch[k++] = map.lum[y * map.w + x];
	const vals = scratch.subarray(0, n).sort();
	return vals[Math.floor((n - 1) * p)];
}

/** 四角を上から bands 個の帯に分けて、それぞれの p 分位を出す（大きなガラスのページ用） */
export function bandLums(map, rect, view, bands = 3, p = 0.9) {
	const h = (rect.bottom - rect.top) / bands;
	return Array.from({ length: bands }, (_, i) => regionLum(map, { left: rect.left, right: rect.right, top: rect.top + h * i, bottom: rect.top + h * (i + 1) }, view, p));
}

/**
 * 動いている板を測る所。今の位置に加えて、前に測った所 prev から dtMs で動いた分を leadMs 先まで延ばし、道の途中と先の位置を返す。
 * 寄せ（0.6 秒）と地図の間合い（0.4 秒）の遅れで、昇るカプセルが明るい所へ入ってから濃くなるのを防ぐ。
 * - 通り道をまとめた広い範囲で測ると 90% 点が暗いマスに薄まるので、板の大きさのまま測る（使う側はいちばん明るい値を取る）。
 * - 動いている板は、四方に pad だけ広げても測る（横の揺れや大きくなる分で、縁が明るいマスへ急に入らないように）。
 *   広げた範囲も薄まることがあるので、今の位置はそのままの大きさでも測る。
 * - 先読みは maxShift まで（すぐ止まる短い滑り込みを、遠くまで延ばさない）。
 * - 画面の 4 分の 1 より大きく飛んだときは、動きではなく置き直し（ページの切り替えなど）とみて先読みしない。
 * @param {{ left: number, top: number, right: number, bottom: number }} rect
 * @param {{ left: number, top: number, right: number, bottom: number } | null} prev
 * @param {number} dtMs
 * @param {{ leadMs: number, view: { w: number, h: number }, pad?: { x: number, y: number }, maxShift?: { x: number, y: number } }} opts
 * @returns {Array<{ left: number, top: number, right: number, bottom: number }>}
 */
export function pathRects(rect, prev, dtMs, { leadMs, view, pad = { x: 0, y: 0 }, maxShift = { x: Infinity, y: Infinity } }) {
	const still = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
	if (!prev || !(dtMs > 0)) return [still];
	const mx = rect.left - prev.left, my = rect.top - prev.top;
	if ((mx === 0 && my === 0) || Math.abs(mx) > view.w / 4 || Math.abs(my) > view.h / 4) return [still];
	const clamp = (v, m) => Math.max(-m, Math.min(m, v));
	const dx = clamp(mx * leadMs / dtMs, maxShift.x), dy = clamp(my * leadMs / dtMs, maxShift.y);
	const at = f => ({ left: rect.left + dx * f - pad.x, top: rect.top + dy * f - pad.y, right: rect.right + dx * f + pad.x, bottom: rect.bottom + dy * f + pad.y });
	return [still, at(0), at(0.5), at(1)];
}
