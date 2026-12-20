/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { abs, clamp, float, mix, texture, vec3 } from 'three/tsl';
import { createRng } from '../../logic/rng.js';

// スキンの頂点で区別する。肩掛けの革や目の小さな反射に、上着の柄を混ぜない。
export const CLOTH = 0, SKIN = 1, EYE = 2, GLINT = 3;
export const HAIR = -1, HIDE = -2, BRASS = -3, KNIT = -4, DENIM = -5, CHECK = -6;

// R 綾織り、G 格子、B 畝、A 肌理。違う縮尺の凹凸を詰め、1回の参照で色と粗さの両方に使う。
// ピクセルより細い模様はミップマップで平均化する。乱数は最初の生成時だけ。
let threads;
function weave() {
	const size = 256;
	const texels = new Uint8ClampedArray(size * size * 4);
	const random = createRng(7361);
	const tau = 2 * Math.PI;
	const sin = Math.sin;
	const nap = Float32Array.from({ length: size }, () => random() - 0.5);
	// 毛束の明度は根から先まで連続させる。肌の細かな色斑は糸と別に分布させる。
	const highlights = Float32Array.from({ length: size }, () => (random() - 0.5) * 68);
	const mottling = Float32Array.from({ length: 32 * 32 }, () => (random() - 0.5) * 53);
	const cell = (x, y) => mottling[(y & 31) * 32 + (x & 31)];
	const stripe = i => {
		const k = i % 128;
		return (k < 24 ? -41 : 0) + (k < 11 ? -34 : 0) + (k >= 10 && k <= 13 ? 94 : 0)
			+ (k >= 34 && k < 38 ? -57 : 0) + (k === 51 || k === 52 ? 93 : 0) + (k >= 89 && k < 93 ? 43 : 0);
	};
	for (let j = 0; j < size; j++) {
		const v = j * tau / size;
		for (let i = 0; i < size; i++) {
			const u = i * tau / size;
			const slant = (i >> 4) % 2 === 0 ? u + v : u - v;
			const napLight = nap[i] * 31 + nap[j] * 14;
			const fiber = random() - 0.5;
			const twill = 36 * sin(slant * 64) + 15 * sin(32 * v) * sin(128 * u + 0.86);
			const cord = u * 32 + 0.49 * sin(24 * v) + sin(4 * v + u * 5) * 0.29;
			const pore = random();
			const cloud = sin(3 * u + sin(6 * v)) * sin(5 * v + 0.41 * sin(9 * u));
			const x = i >> 3, y = j >> 3, s = (i & 7) / 8, t = (j & 7) / 8;
			const tone = ((1-s)*cell(x,y) + s*cell(x+1,y)) * (1-t) + ((1-s)*cell(x,y+1) + s*cell(x+1,y+1)) * t;
			const k = (j * size + i) * 4;
			texels[k] = 127 + twill + napLight + 59 * fiber + 15 * cloud;
			texels[k + 1] = 135 + stripe(i) + stripe(j) + twill * 0.41;
			texels[k + 2] = 130 + 62 * sin(cord) + 23 * sin(cord * 2 + 0.2) + napLight + 27 * fiber
				+ highlights[(i + Math.round(1.71*sin(v+u*3))) & 255];
			texels[k + 3] = 133 + 78 * (random() - 0.5) + tone + 17 * cloud -
				(pore > 0.963 ? 94 : 0);
		}
	}
	return new Uint8Array(texels.buffer);
}

export function garmentMap() {
	const map = new THREE.DataTexture(threads ??= weave(), 256, 256);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.magFilter = THREE.LinearFilter;
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.needsUpdate = true;
	return map;
}

export function garment(map, coord, surface) {
	const grain = texture(map, coord).sub(0.5);
	const is = id => clamp(float(1).sub(abs(surface.sub(id))), 0, 1);
	const wool = is(CLOTH), check = is(CHECK), knit = is(KNIT), denim = is(DENIM);
	const skin = is(SKIN), hair = is(HAIR), hide = is(HIDE), brass = is(BRASS);
	const eye = is(EYE), glint = is(GLINT);
	const cloth = wool.add(check).add(knit).add(denim);
	const fibers = grain.r.mul(cloth).mul(0.89).add(grain.g.mul(check).mul(1.08))
		.add(grain.b.mul(knit.mul(0.86).add(hair.mul(1.29))))
		.add(grain.a.mul(skin.mul(0.62).add(hide.mul(0.79)).add(hair.mul(0.45)).add(brass.mul(0.36))));
	const pigments = vec3(1).add(vec3(-0.19, 0.17, 0.41).mul(grain.g).mul(check))
		.add(vec3(0.27, -0.14, -0.34).mul(grain.a).mul(skin))
		.add(vec3(0.42, 0.18, -0.11).mul(grain.r).mul(denim));
	const albedo = pigments.mul(clamp(fibers.add(0.96), 0.28, 1.63));
	const rough = float(0.857).sub(hair.mul(0.291)).sub(skin.mul(0.262)).sub(eye.add(glint).mul(0.61))
		.sub(hide.mul(0.343)).sub(brass.mul(0.519)).sub(fibers.mul(0.16));
	return { albedo, rough, hair, skin, glint, eye, cloth, brass, hide };
}
