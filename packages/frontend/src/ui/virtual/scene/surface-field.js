/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { createRng } from '../logic/rng.js';

// 同じ素材を使う椅子・床・書斎で共有する、小さな周期場。大きなうねり、細かいむら、粒、
// 不規則な亀裂を RGBA に収める。シェーダーで毎回多段のノイズや近傍探索を行わない。
const N = 256;
const { lerp, smoothstep } = THREE.MathUtils;
const ease = x => x * x * (3 - 2 * x);
let field;

export function surfaceField() {
	if (field) return field;
	const random = createRng(473013);
	const noise = Float32Array.from({ length: N * N }, () => random() - 0.5);
	const map = new Uint8ClampedArray(N * N * 4);
	function sample(x, y, cells) {
		const u = x * cells, v = y * cells;
		const i = Math.floor(u), j = Math.floor(v);
		const mask = cells - 1;
		const a = i & mask, b = (i + 1) & mask;
		const c = (j & mask) * N, d = ((j + 1) & mask) * N;
		const t = ease(u - i);
		return lerp(lerp(noise[a + c], noise[b + c], t), lerp(noise[a + d], noise[b + d], t), ease(v - j));
	}
	for (let i = 0; i < noise.length; i++) {
		const x = (i % N) / N, y = Math.floor(i / N) / N;
		const curl = sample(x, y, 4), mid = sample(x, y, 16), chips = sample(x, y, 64);
		const u = x + curl * 0.094 + mid * 0.017;
		const v = y + sample(y, x, 8) * 0.071 + 0.006 * chips;
		const flow = sample(u, v, 8) + 0.51 * sample(u, v, 16) + 0.25 * sample(u, v, 32) + 0.13 * chips;
		map[i * 4] = 128 + 246 * flow;
		map[i * 4 + 1] = 128 + 181 * mid + 125 * sample(u, v, 32) + 74 * chips + 47 * sample(x, y, 128);
		map[i * 4 + 2] = 128 + 163 * noise[i] + 99 * chips;
		// 最も近い二粒の距離の差が小さい所に、炭の割れ目や鉱物の境界ができる。
		let first = 8, next = 8;
		const px = x * 16 + mid * 0.37 + chips * 0.12;
		const py = y * 16 + curl * 0.81 + chips * 0.07;
		const a = Math.floor(px), b = Math.floor(py);
		for (let j = b - 1; j <= b + 1; j++) {
			for (let k = a - 1; k <= a + 1; k++) {
				const id = (k & 15) + (j & 15) * 16;
				const dx = px - k - 0.5 - noise[id] * 0.84, dy = py - j - 0.5 - noise[id + N] * 0.84;
				const d = dx * dx + dy * dy;
				if (d < first) { next = first; first = d; }
				else if (d < next) next = d;
			}
		}
		map[i * 4 + 3] = 255 * (1 - smoothstep(Math.sqrt(next) - Math.sqrt(first), 0.004, 0.105));
	}
	field = new THREE.DataTexture(new Uint8Array(map.buffer), N, N);
	field.name = 'UI V / grain and turbulence';
	field.wrapS = field.wrapT = THREE.RepeatWrapping;
	field.minFilter = THREE.LinearMipmapLinearFilter;
	field.magFilter = THREE.LinearFilter;
	field.generateMipmaps = true;
	field.needsUpdate = true;
	return field;
}
