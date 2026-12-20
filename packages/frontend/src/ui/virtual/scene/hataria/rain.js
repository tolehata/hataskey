/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { abs, dot, float, floor, fract, hash, instanceIndex, mix, positionWorld, pow, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';

const spacing = 2.68;

// 一つの雨粒を空中と水面で共有。水面は着水時刻からの位相、空中は次の着水までの秒数を使う。
function impact(cell, t) {
	const seed = dot(cell,vec2(23,139)).add(4096);
	const rate = hash(seed.add(16)).mul(0.56).add(0.7);
	const age = fract(t.mul(rate).add(hash(seed)));
	const center = vec2(hash(seed.add(8)),hash(seed.add(32))).sub(0.5).mul(0.48).add(0.5);
	return { seed, center, rate, age };
}

export function splash(p, t) {
	const grid = vec2(p.x.add(p.y.mul(0.39)),p.y.sub(p.x.mul(0.23))).mul(spacing);
	const { center, age } = impact(floor(grid), t);
	return { delta: fract(grid).sub(center), age };
}

export function gardenRain(scene, quality, reduced) {
	const t = uniform(0), density = uniform(0), wind = uniform(0), sunlight = uniform(0);
	const drops = new THREE.SpriteNodeMaterial({ transparent:true, depthWrite:false });
	// 斜交座標を元に戻す。池の手前までと、建物との間の雨を一度に描く。
	// 少量でも池の手前だけに偏らないよう、全てのセルを一巡する順番で並べる。
	const cells = 37 * 52;
	const i = float(instanceIndex).mul(139).mod(cells);
	const cell = vec2(i.mod(37).sub(21),floor(i.div(37)).negate().add(9));
	const { seed, center, rate, age } = impact(cell,t);
	const v = cell.add(center).div(spacing * (1 + 0.23 * 0.39));
	const x = v.x.sub(v.y.mul(0.39)), z = v.y.add(v.x.mul(0.23));
	const seconds = float(1).sub(age).div(rate);
	const scale = hash(seed.add(26));
	const height = seconds.mul(scale.mul(3.2).add(6.81));
	const dx = wind.add(hash(seed.add(11)).sub(0.5).mul(0.035));
	const near = smoothstep(-2, 2.62, z);
	drops.positionNode = vec3(x.sub(height.mul(dx)),height,z);
	drops.rotationNode = dx.negate();
	drops.scaleNode = vec2(mix(0.014,0.026,near),mix(0.114,0.256,scale));
	// レンズ近くは太くぼけ、光の届かない距離では霞へ溶ける。
	const cross = abs(uv().x.sub(0.5)).mul(2);
	const fade = smoothstep(0,0.27,uv().y).mul(float(1).sub(smoothstep(0.31,1,uv().y)));
	const alpha = pow(float(1).sub(cross),1.65).mul(fade).mul(smoothstep(-17,-3,positionWorld.z))
		.mul(float(1).sub(smoothstep(-1,3,positionWorld.z).mul(0.84)));
	drops.opacityNode = alpha.mul(density).mul(0.38);
	drops.colorNode = mix(vec3(0.26,0.344,0.422),vec3(0.74,0.87,0.95),sunlight);
	const shower = new THREE.Sprite(drops);
	shower.name = 'HATARIA rain';
	shower.frustumCulled = false;
	shower.visible = false;
	shower.renderOrder = 8;
	scene.add(shower);
	return {
		update({ weather, timeSec, sky, reduceMotion = reduced }) {
			shower.count = Math.round(cells * THREE.MathUtils.clamp(quality.particlesWeather ?? quality.particles, 0, 1));
			shower.visible = !reduceMotion && shower.count > 0 && weather.kind.startsWith('rain') && weather.intensity > 0;
			if (!shower.visible) return;
			density.value = weather.intensity * (weather.kind === 'rainLight' ? 0.45 : 1);
			t.value = timeSec;
			sunlight.value = sky.capsuleDay;
			wind.value = (weather.wind?.strength ?? 0) * 0.124;
		},
		dispose() { shower.removeFromParent(); drops.dispose(); },
	};
}
