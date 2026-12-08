/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 日（夜は月）の光の影の細かさを、起動のあとで替える。
 * scene/sky.js は作るときに 1 度だけ shadow.mapSize に入れるので、画質を替えても効かなかった。
 * three r180（WebGPU）の ShadowNode は、影を描くたびに shadowMap.setSize(shadow.mapSize…) を呼び、描き先の大きさが違えば作り直す。
 * そのため mapSize を書き換えて needsUpdate を立てるだけでよい（shadow.map の dispose・null にするのは WebGL 流で、ここでは要らない）。
 * 描き込みは world.js の描き込みの守り（world/render-guard.ts）の中で行われるので、ここでは描き手に触れない。
 */
export interface SunShadowLight {
	shadow: {
		mapSize: { x: number; y: number; set(x: number, y: number): unknown };
		needsUpdate: boolean;
	};
}

/** 細かさを替えて、次の描き直しで効くようにする。替えたら true（同じ・正の数でない・光がないときは何もしない） */
export function applySunShadowSize(light: SunShadowLight | null | undefined, size: number): boolean {
	if (!light || !Number.isFinite(size) || size <= 0) return false;
	const { shadow } = light;
	if (shadow.mapSize.x === size && shadow.mapSize.y === size) return false;
	shadow.mapSize.set(size, size);
	shadow.needsUpdate = true;
	return true;
}
