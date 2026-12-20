/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// 湿った石や金属に映り込む大きな光源だけを低解像度の放射輝度マップに焼く。
// 環境の更新は輝度だけ。天候や時刻が変わっても、鏡面反射の畳み込みはやり直さない。
function createEnvironmentMap() {
	const width = 256, height = 128;
	const data = new Uint16Array(width * height * 4);
	const f = THREE.DataUtils.toHalfFloat;
	let seed = 37452;
	const random = () => ((seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296);
	for (let i = 0; i < height; i++) {
		const alt = (i / height - 0.5) * Math.PI;
		for (let j = 0; j < width; j++) {
			const k = 4 * (i * width + j);
			const az = j / width * Math.PI * 2 - Math.PI;
			const forward = Math.max(0,-Math.sin(az));
			const side = Math.abs(Math.cos(az));
			const e = THREE.MathUtils.smoothstep(alt, 0.05 + side * 0.38, 0.58 + side * 0.33);
			const roof = 0.25 + 0.43 * side + 0.065 * Math.sin(az * 13) + Math.sin(az * 33) * 0.11;
			const windows = alt < roof && alt > -0.06 && j%7 !== 1 && i%4 !== 2 && random() < 0.24;
			const tint = random();
			const amber = windows ? 0.48 + random() ** 4 * 5.8 : 0;
			const canopy = alt > 0 && side > 0.52 && random() < 0.57 ? 0.16 : 1;
			const sky = canopy * e * (0.38 + 1.16 * forward);
			const flashing = Math.exp(-(((alt-0.14)/0.085)**2)) * forward ** 6;
			const returnLight = (0.036 + 0.04*random()) * (1-e);
			data[k] = f(sky * 0.47 + amber * (0.76 + tint * 0.55) + 0.66 * flashing + returnLight);
			data[k+1] = f(sky * 0.74 + amber * 0.59 + 0.87 * flashing + returnLight * 0.92);
			data[k+2] = f(sky * 1.12 + amber * (0.66 - 0.51*tint) + 1.21*flashing + returnLight * 0.79);
			data[k+3] = f(1);
		}
	}
	const env = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
	env.mapping = THREE.EquirectangularReflectionMapping;
	env.minFilter = env.magFilter = THREE.LinearFilter;
	env.needsUpdate = true;
	return env;
}

export function gardenEnvironment(scene, quality, backend) {
	let environment = null;
	let reflections = null;
	let renderer = null;
	let active = false;

	function sync() {
		const enabled = !!backend && (quality.bloom || quality.sunShadow > 512);
		if (active === enabled) return;
		active = enabled;
		if (!enabled) {
			scene.environment = null;
			return;
		}
		// 低で起動した場合は最初に必要になるまで作らず、以後は同じ反射マップを再利用する。
		environment ??= createEnvironmentMap();
		if (renderer && !reflections) {
			const generator = new THREE.PMREMGenerator(renderer);
			try {
				reflections = generator.fromEquirectangular(environment);
			} finally {
				generator.dispose();
			}
		}
		scene.environment = reflections?.texture ?? environment;
	}
	sync();
	return {
		// three r180 は compileAsync 中に畳み込みを行えないので、コンパイル前に用意する。
		prepare(next) {
			renderer = next;
			active = false;
			sync();
		},
		update(day, cloud) {
			sync();
			scene.environmentIntensity = (0.219 + 0.219 * day) * (1 - 0.22 * cloud);
		},
		dispose() { scene.environment = null; reflections?.dispose(); environment?.dispose(); },
	};
}
