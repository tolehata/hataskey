/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 海のさざ波の模様を作る波の並び（模様は 1 枚がつなぎ目なく並ぶよう、整数の周波数だけ）。
// 細かい波は、いろいろな細かさの 39 本。遠くでミップマップに消える。
// 粗い波は、遠くでも残るので、数本だと格子のように並んで見える。そこで粗い周波数はすべての向きに少しずつ置く
// （風に沿う向きを強く）。力（傾きの強さ）の合計は、もとの数本と同じにして、海の荒れ方は変えない。
import { createRng, between } from './rng.js';

/** これより粗い（周波数が小さい）波を「粗い波」として、全部の向きに置く */
export const COARSE_K = 8;
/** もとの粗い波の傾きの強さ（Σ (a·k)² / 2）。新しい粗い波もこれに合わせる */
const COARSE_ENERGY = 2.9023;

/** @returns {{ kx: number, ky: number, a: number, ph: number }[]} */
export function rippleWaves() {
	const waves = [];
	// 細かい波：もとの作り方のまま（同じ種・同じ順に引くので、同じ 39 本になる）
	const rng = createRng(777);
	for (let i = 0; i < 56; i++) {
		// 風下（+x）に寄った向きの、いろいろな細かさの波
		const ang = between(rng, -1.1, 1.1) + (rng() < 0.2 ? Math.PI : 0);
		const k = Math.round(between(rng, 2, 22));
		const kx = Math.round(Math.cos(ang) * k);
		const ky = Math.round(Math.sin(ang) * k);
		const ph = rng() * Math.PI * 2;
		if (kx === 0 && ky === 0) continue;
		const kk = Math.hypot(kx, ky);
		if (kk < COARSE_K) continue;
		waves.push({ kx, ky, a: 1 / kk ** 1.35, ph });
	}
	// 粗い波：半分の面（k と -k は同じ縞）のすべての整数の周波数。風に沿う向き（縞が x を横切る）ほど強い
	const r2 = createRng(778);
	const coarse = [];
	for (let kx = 0; kx < COARSE_K; kx++) {
		for (let ky = -COARSE_K + 1; ky < COARSE_K; ky++) {
			if (kx === 0 && ky <= 0) continue;
			const kk = Math.hypot(kx, ky);
			if (kk < 2 || kk >= COARSE_K) continue;
			const c = kx / kk;
			const spread = 0.2 + 0.8 * c * c;
			// 強さに少しばらつき（同じ強さが並ぶと、それも模様に見える）
			const jitter = between(r2, 0.55, 1.25);
			coarse.push({ kx, ky, a: jitter * Math.sqrt(spread) / kk ** 1.35, ph: r2() * Math.PI * 2 });
		}
	}
	const e = coarse.reduce((s, w) => s + (w.a * Math.hypot(w.kx, w.ky)) ** 2 / 2, 0);
	const scale = Math.sqrt(COARSE_ENERGY / e);
	for (const w of coarse) w.a *= scale;
	return waves.concat(coarse);
}

/**
 * 同じ縦方向の周波数を持つ波を横一列で先に合成する。
 * cos(a+b) = cos(a)cos(b) - sin(a)sin(b) を使うと、負の ky も sin の符号だけでまとめられる。
 * 水面で使う法線の x と z だけを RG8 にする。
 */
export function rippleNormals(size) {
	const rows = new Map();
	const angle = 2 * Math.PI / size;
	for (const { kx, ky, ph, a } of rippleWaves()) {
		const k = Math.abs(ky);
		if (!rows.has(k)) rows.set(k, new Float32Array(size * 4));
		const row = rows.get(k);
		const ax = kx * a * 2 * Math.PI, az = ky * a * 2 * Math.PI;
		for (let i = 0; i < size; i++) {
			const arg = angle * kx * i + ph;
			const c = Math.cos(arg), s = Math.sin(arg) * Math.sign(ky);
			row[i * 4] += c * ax;
			row[i * 4 + 1] += s * ax;
			row[i * 4 + 2] += c * az;
			row[i * 4 + 3] += s * az;
		}
	}
	const data = new Uint8Array(size * size * 2);
	const dx = new Float32Array(size), dz = new Float32Array(size);
	for (let y = 0; y < size; y++) {
		dx.fill(0);
		dz.fill(0);
		for (const [k, row] of rows) {
			const c = Math.cos(angle * k * y), s = Math.sin(angle * k * y);
			for (let i = 0; i < size; i++) {
				dx[i] += row[i * 4] * c - row[i * 4 + 1] * s;
				dz[i] += row[i * 4 + 2] * c - row[i * 4 + 3] * s;
			}
		}
		for (let i = 0; i < size; i++) {
			const x = -dx[i] * 0.055, z = -dz[i] * 0.055;
			const inv = 127.5 / Math.sqrt(1 + x * x + z * z);
			const j = (y * size + i) * 2;
			data[j] = Math.round(x * inv + 127.5);
			data[j + 1] = Math.round(z * inv + 127.5);
		}
	}
	return data;
}
