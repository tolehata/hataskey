/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// 天板と上にある物の位置は固定。接触部だけ 5 mm 間隔で一度計算する。
// ランプが消えているときでも台の接地影は残る。左手前が (0, 1)。
export function deskShadows(lamps, stacks, mine, room, spreads = []) {
	const width = 1024, height = 768;
	const left = -room.tableHalfL, far = room.tableFar[1];
	const dx = -left * 2 / width, dz = (mine.z1 - far) / height;
	const data = new Uint8Array(width * height).fill(255);
	function stamp(x, z, hw, hd, radius, falloff, strength, yaw = 0) {
		const span = radius + falloff;
		const c = Math.cos(yaw), s = Math.sin(yaw);
		const ex = hw * Math.abs(c) + hd * Math.abs(s) + span;
		const ez = hw * Math.abs(s) + hd * Math.abs(c) + span;
		const x0 = Math.max(0, Math.floor((x - ex - left) / dx));
		const x1 = Math.min(width, Math.ceil((x + ex - left) / dx));
		const z0 = Math.max(0, Math.floor((z - ez - far) / dz));
		const z1 = Math.min(height, Math.ceil((z + ez - far) / dz));
		for (let j = z0; j < z1; j++) {
			const pz = far + (j + 0.5) * dz - z;
			for (let i = x0; i < x1; i++) {
				const px = left + (i + 0.5) * dx - x;
				const u = Math.max(0, Math.abs(px * c - pz * s) - hw);
				const v = Math.max(0, Math.abs(px * s + pz * c) - hd);
				const d = Math.sqrt(u * u + v * v);
				const f = THREE.MathUtils.smoothstep(d, radius, span);
				const at = j * width + i;
				data[at] = Math.round(data[at] * (1 - strength * (1 - f)));
			}
		}
	}
	// 窓の広い面光源が笠に遮られる範囲と、真鍮の脚が天板に触れるごく狭い範囲。
	for (const lamp of lamps) {
		stamp(lamp.x, lamp.z + 0.067, 0.011, 0.035, 0.064, 0.184, 0.37);
		stamp(lamp.x, lamp.z + 0.007, 0, 0, 0.068, 0.059, 0.66);
		stamp(lamp.x, lamp.z, 0, 0, 0.055, 0.016, 0.87);
	}
	for (const b of spreads) {
		stamp(b.x, b.z, 0.205 * b.scale, 0.14 * b.scale, 0, 0.026, 0.79, b.yaw);
		stamp(b.x + 0.008, b.z + 0.012, 0.198 * b.scale, 0.134 * b.scale, 0, 0.058, 0.46, b.yaw);
	}
	// 一番下の本の向きに合う狭い接触影と、少し横へ流れた柔らかな影。
	for (const stack of stacks) {
		const b = stack.books[0];
		stamp(b.x, b.z, b.dep * 0.49, b.w * 0.49, 0, 0.017, 0.7, b.yaw);
		stamp(b.x + 0.006, b.z + 0.007 * stack.books.length, b.dep * 0.49, b.w * 0.49, 0, 0.045, 0.52, b.yaw);
	}
	const yaw = 0.06;
	const nx = mine.x, nz = mine.z0 + 0.3;
	stamp(nx, nz, 0.204, 0.139, 0, 0.016, 0.7, yaw);
	stamp(nx + 0.012, nz, 0.204, 0.139, 0, 0.035, 0.39, yaw);
	stamp(mine.x + 0.25, mine.z0 + 0.34, 0, 0.068, 0.003, 0.009, 0.6, -0.5);
	stamp(mine.x + 0.4, mine.z0 + 0.17, 0, 0, 0.032, 0.014, 0.82);
	stamp(mine.x + 0.4, mine.z0 + 0.198, 0, 0.017, 0.031, 0.06, 0.53);
	stamp(mine.x + 0.442, mine.z0 + 0.176, 0.035, 0, 0.02, 0.04, 0.32);
	stamp(mine.x - 0.27, mine.z0 + 0.36, 0, 0, 0.028, 0.045, 0.57);
	stamp(mine.x, mine.z0 + 0.31, 0.305, 0.205, 0, 0.024, 0.28);
	const map = new THREE.DataTexture(data, width, height, THREE.RedFormat);
	map.name = 'UI V / reading desk contact';
	map.magFilter = map.minFilter = THREE.LinearFilter;
	map.needsUpdate = true;
	return map;
}
