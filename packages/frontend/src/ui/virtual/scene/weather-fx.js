/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 天気の粒（雨・雪・桜・落ち葉）。粒は状態を持たず、時刻と種から頂点シェーダーで位置を決める。
// 雨と雪は手すりの外だけ。桜と落ち葉は回りながら舞い、一部はバルコニーの床まで入る。
// 2F（書斎）にいる間は、粒の高さを書斎の窓に合わせて持ち上げ、中に入る粒はなくす（窓の外だけ。setFloor）。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, float, mix, sin, cos, time, fract, hash, instanceIndex, uv, length, clamp, smoothstep, step, abs, color } from 'three/tsl';
import { setColor } from './sky.js';

const MAX = { rain: 3000, snow: 1400, sakura: 420, leaves: 300 };

function particleMaterial() {
	return new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
}

export function createWeatherFx(scene, quality) {
	const uWindX = uniform(0);
	const uWindZ = uniform(0);
	const uHorizon = uniform(new THREE.Color());
	const uAmbient = uniform(new THREE.Color());
	const uLight = uniform(0.3);
	/** 粒の高さの持ち上げ（m）と、バルコニーの中まで入る粒を使うか（1F は 1、2F は 0） */
	const uLift = uniform(0);
	const uIn = uniform(1);
	let particles = quality.particles;

	const s1 = hash(instanceIndex);
	const s2 = hash(instanceIndex.add(1013));
	const s3 = hash(instanceIndex.add(2027));
	const s4 = hash(instanceIndex.add(3041));

	// 雨：手すりの外（z < -2.5）だけに降る細い線。風で斜めに流れる
	const rainMat = particleMaterial();
	{
		const speed = mix(9, 12, s3);
		const H = 9;
		const ph = fract(time.mul(speed).div(H).add(s1));
		// 奥ほど横に広げて、画面の端まで降らせる
		const depth = s4.mul(s4).mul(14);
		const x = s2.mul(2).sub(1).mul(depth.mul(0.85).add(5));
		const z = float(-2.55).sub(depth);
		const y = float(5).sub(ph.mul(H));
		rainMat.positionNode = vec3(x.add(uWindX.mul(ph).mul(2.5)), y.add(uLift), z);
		rainMat.scaleNode = vec2(0.012, mix(0.3, 0.5, s3));
		rainMat.rotationNode = uWindX.mul(-0.25);
		rainMat.colorNode = mix(uHorizon, vec3(0.85, 0.9, 1), 0.5).mul(uLight.mul(0.6).add(0.5));
		rainMat.opacityNode = Fn(() => {
			const ax = abs(uv().x.sub(0.5)).mul(2);
			return clamp(float(1).sub(ax), 0, 1).mul(0.5);
		})();
	}
	const rain = new THREE.Sprite(rainMat);

	// 雪：外にゆっくり、少し揺れながら
	const snowMat = particleMaterial();
	{
		const speed = mix(0.45, 0.85, s3);
		const H = 8;
		const ph = fract(time.mul(speed).div(H).add(s1));
		const depth = s4.mul(s4).mul(12);
		const x = s2.mul(2).sub(1).mul(depth.mul(0.85).add(5)).add(sin(time.mul(mix(0.4, 0.9, s4)).add(s1.mul(30))).mul(0.35)).add(uWindX.mul(ph).mul(1.5));
		const z = float(-2.5).sub(depth).add(cos(time.mul(0.5).add(s2.mul(20))).mul(0.2));
		snowMat.positionNode = vec3(x, float(4.8).sub(ph.mul(H)).add(uLift), z);
		snowMat.scaleNode = mix(0.02, 0.045, s3);
		snowMat.colorNode = mix(uAmbient, vec3(1, 1, 1), 0.6);
		snowMat.opacityNode = Fn(() => {
			const d = length(uv().sub(0.5)).mul(2);
			return smoothstep(1.0, 0.3, d).mul(0.85);
		})();
	}
	const snow = new THREE.Sprite(snowMat);

	// 桜と落ち葉：横に流されながら舞う。1割ほどはバルコニーの中まで入り、床へ降りる
	function makeFlutter(palette, petal) {
		const m = particleMaterial();
		const life = mix(9, 16, s3);
		const ph = fract(time.div(life).add(s1));
		const inside = step(0.9, s4).mul(uIn);
		const z = mix(float(-2.6).sub(s2.mul(10)), float(-2.0).add(s2.mul(2.4)), inside);
		const y0 = mix(mix(-0.5, 4.5, s3), mix(1.2, 2.6, s3), inside);
		const fall = mix(mix(1.5, 4.0, s2), y0.sub(0.02), inside);
		const x = mix(-9, 9, ph).mul(uWindX.sign().add(step(abs(uWindX), 0.001))).add(s1.mul(4).sub(2));
		const flutter = sin(time.mul(mix(1.5, 2.6, s2)).add(s4.mul(40))).mul(0.18);
		// 床に着いたら、そこで少しだけ休んで消える
		const y = y0.sub(fall.mul(smoothstep(0.0, 0.85, ph))).add(flutter.mul(float(1).sub(smoothstep(0.75, 0.85, ph).mul(inside))));
		m.positionNode = vec3(x, y.max(0.015).add(uLift), z.add(uWindZ.mul(ph)));
		m.rotationNode = time.mul(mix(-2.5, 2.5, s2)).add(s3.mul(6.28));
		m.scaleNode = vec2(mix(0.055, 0.085, s2), mix(0.04, 0.06, s2)).mul(petal ? 1 : 1.4);
		m.colorNode = mix(palette[0], palette[1], s3).mul(uLight.mul(0.5).add(0.55));
		m.opacityNode = Fn(() => {
			const p = uv().sub(0.5).mul(vec2(2, 2));
			const shape = petal
				// 花びら：楕円の先に小さな切れ込み
				? smoothstep(1.0, 0.85, length(p.mul(vec2(1, 1.25)))).mul(float(1).sub(smoothstep(0.12, 0.0, length(p.sub(vec2(0.95, 0)))).mul(1)))
				// 葉：とがった楕円
				: smoothstep(1.0, 0.85, length(p.mul(vec2(1, 1.6))).add(abs(p.x).mul(0.3)));
			const fade = smoothstep(0.0, 0.06, ph).mul(float(1).sub(smoothstep(0.92, 1.0, ph)));
			return shape.mul(fade).mul(0.95);
		})();
		return new THREE.Sprite(m);
	}
	const sakura = makeFlutter([color('#ffd3e2'), color('#ffaccb')], true);
	const leaves = makeFlutter([color('#d9822b'), color('#a8432a')], false);

	const all = { rain, snow, sakura, leaves };
	for (const sp of Object.values(all)) {
		sp.count = 0;
		sp.visible = false;
		sp.frustumCulled = false;
		sp.renderOrder = 8;
		scene.add(sp);
	}

	return {
		update(dtMs, ctx) {
			const w = ctx.weather;
			uWindX.value = Math.sin(w.wind.dir) * w.wind.strength * 2.2 + 0.4 * w.wind.strength;
			uWindZ.value = -Math.cos(w.wind.dir) * w.wind.strength * 0.4;
			setColor(uHorizon, ctx.sky.skyHorizon);
			setColor(uAmbient, ctx.sky.ambient);
			uLight.value = ctx.sky.ambientIntensity;
			const counts = { rain: 0, snow: 0, sakura: 0, leaves: 0 };
			if (w.kind === 'rainLight') counts.rain = MAX.rain * 0.35;
			if (w.kind === 'rainHeavy') counts.rain = MAX.rain;
			if (w.kind === 'snow') counts.snow = MAX.snow;
			if (w.kind === 'sakura') counts.sakura = MAX.sakura;
			if (w.kind === 'leaves') counts.leaves = MAX.leaves;
			for (const [k, sp] of Object.entries(all)) {
				const n = Math.round(counts[k] * w.intensity * particles);
				sp.count = n;
				sp.visible = n > 0;
			}
		},
		setQuality(q) {
			particles = q.particles;
		},
		/** 階に合わせる（2F は書斎の窓の高さへ持ち上げ、中に入る粒をなくす） */
		setFloor(floor) {
			uLift.value = floor === 2 ? 2.6 : 0;
			uIn.value = floor === 2 ? 0 : 1;
		},
	};
}
