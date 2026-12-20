/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { materialRoughness, texture } from 'three/tsl';
import { deckPatterns } from './deck-patterns.js';

// 街の準備が終わるまでに受け取れた分だけ採用する。Worker が使えない場合や
// ファイル取得に失敗した場合も待たずに同じ関数で残りを生成する。
export function startDeckPatterns() {
	if (typeof Worker === 'undefined') return null;
	let worker;
	try {
		worker = new Worker(new URL('./deck-pattern-worker.js', import.meta.url), { type: 'module' });
	} catch {
		return null;
	}
	const ready = {};
	function stop() {
		if (!worker) return;
		worker.onmessage = worker.onerror = worker.onmessageerror = null;
		worker.terminate();
		worker = null;
	}
	worker.onmessage = ({ data }) => {
		ready[data.key] = data.pattern;
	};
	worker.onerror = worker.onmessageerror = stop;
	return {
		take() {
			stop();
			return ready;
		},
		dispose: stop,
	};
}

function repeat(bytes, size) {
	const map = new THREE.DataTexture(bytes, size, size);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.magFilter = THREE.LinearFilter;
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.anisotropy = 8;
	map.needsUpdate = true;
	return map;
}

export function deckMaps(key, prepared) {
	const { size, pigments, normals } = prepared?.[key] ?? deckPatterns[key]();
	return { map: repeat(pigments, size), normalMap: repeat(normals, size) };
}

// 法線は RGB、粗さは同じ座標の A。仕上げの違いは各素材の roughness に掛け合わせる。
export function deckMaterial(maps, options, physical = false) {
	const Material = physical ? THREE.MeshPhysicalNodeMaterial : THREE.MeshStandardNodeMaterial;
	const material = new Material({ ...options, ...maps });
	material.roughnessNode = materialRoughness.mul(texture(maps.normalMap).a);
	return material;
}
