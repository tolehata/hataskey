/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 対岸の夜の動く光と点の光（遠景の設計 5.1）：
// ・海沿いの道を流れる車の光（2 車線。海の側は白っぽい光が右へ、奥は赤い光が左へ）。河口はアーチ橋の桁の上を通る
// ・川の奥の平らな橋を渡る車の光（2 本 × 2 車線）
// ・遊歩道の街灯の灯りと、アーチ橋のリブに沿った灯りの列
// どれもカメラを向く小さな板。加算の半透明で深さは書かない（建物の陰では隠れる）。強さは街の灯り（cityLights）に掛け、
// 遠いほど空気遠近法で弱める。昼は描かない。車の位置は頂点の側で time から出すので、毎コマの書き換えはない
import * as THREE from 'three/webgpu';
import { uniform, vec2, vec3, float, mix, fract, time, length, clamp, smoothstep, pow, max, abs, step, cameraPosition, instancedBufferAttribute, screenSize, sin, uv } from 'three/tsl';
import { LAND_Y, SHORE_X, ARCH, INNER_BRIDGES, INNER_ROAD, riverX, lampRow, archLights } from '../logic/city-plan.js';
import { SPRITE_MIN_PX } from '../logic/sprite-floor.js';
import { createRng } from '../logic/rng.js';
import { HAZE_K, hazeK } from '../logic/air-haze.js';
import { coastZNode, airHaze, lightDot } from './city-nodes.js';

const SHORE_CARS = 90; // 1 車線あたり
const BRIDGE_CARS = 12; // 奥の橋の 1 車線あたり

export function createCityTraffic(scene, quality) {
	const uLights = uniform(1);
	const uHazeK = uniform(HAZE_K);

	/** 空気遠近法：街の素材と同じ式（遠いほど・低いほどかすむ）。光は 6 割まで弱める */
	const fade = p => float(1).sub(airHaze(p, uHazeK).mul(0.6));

	// 縦の画角の半分の tan（毎コマ、カメラから）
	const uTanHalf = uniform(Math.tan((25 * Math.PI) / 180));
	/** 画素より小さくならない大きさと、光の量を保つ明るさの掛け率（logic/sprite-floor.js と同じ式） */
	const floorSize = (p, size) => {
		const dist = length(p.sub(cameraPosition));
		const drawn = max(size, dist.mul(uTanHalf).mul(2 * SPRITE_MIN_PX).div(screenSize.y));
		return { drawn, gain: pow(float(size).div(drawn), 2) };
	};

	// ── 車：1 台ごとに（種類, z の手がかり, 向き, 速さ）・（ずれ, 道の中心の x, 半分の長さ, 端のぼかし）・色 ──
	const cars = [];
	const r = createRng(20261206);
	const lamps = createRng(3321);
	// 白色の前照灯にも青白いもの、電球色に近いものが混じる。車間の乱数は変えない。
	const colors = lane => {
		const warmth = lamps();
		if (lane) return [0.89 + 0.21 * warmth, 0.083 + 0.109 * warmth, 0.033];
		return [0.72 + 0.36 * warmth, 0.916, 1.08 - 0.57 * warmth];
	};
	for (const lane of [0, 1]) {
		const dir = lane === 0 ? 1 : -1;
		const speed = lane === 0 ? 13.5 : 12.5;
		const back = lane === 0 ? 22 : 30;
		for (let i = 0; i < SHORE_CARS; i++) {
			// 同じ車線は同じ速さで、間隔だけばらつかせる（追い越しで重ならない）。4 台に 1 台ほどは抜いて途切れを作る
			if (r() < 0.25) continue;
			cars.push({ a: [0, back, dir, speed], b: [(i + r() * 0.6) / SHORE_CARS, 0, (SHORE_X[1] - SHORE_X[0]) / 2, 0.03], c: colors(lane) });
		}
	}
	for (const z of INNER_BRIDGES) {
		for (const lane of [0, 1]) {
			const dir = lane === 0 ? 1 : -1;
			for (let i = 0; i < BRIDGE_CARS; i++) {
				if (r() < 0.2) continue;
				cars.push({ a: [1, z + (lane === 0 ? 3 : -3), dir, 10], b: [(i + r() * 0.6) / BRIDGE_CARS, riverX(z), INNER_ROAD.half, 0.1], c: colors(lane) });
			}
		}
	}
	const carCount = cars.length;
	const flat = (key, n) => {
		const arr = new Float32Array(carCount * n);
		cars.forEach((c, i) => arr.set(c[key], i * n));
		return instancedBufferAttribute(new THREE.InstancedBufferAttribute(arr, n));
	};
	const aA = flat('a', 4);
	const aB = flat('b', 4);
	const aC = flat('c', 3);

	const carMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	// 道の上の位置：走った割合 ph から x、x から z と高さ
	const kind = aA.x;
	const span = aB.z.mul(2);
	const flow = sin(time.mul(0.29).add(aA.z).add(kind.mul(1.3))).mul(4.4);
	const ph = fract(time.mul(aA.w).add(flow).div(span).add(aB.x));
	const x = aB.y.add(aB.z.mul(ph.mul(2).sub(1)).mul(aA.z));
	const shoreZ = coastZNode(x).sub(aA.y);
	const z = mix(shoreZ, aA.y, kind);
	// 河口ではアーチ橋の桁の上へ（roadLift と同じ式。桁の端から 60 m の坂）
	const out = max(max(float(ARCH.x0 - 10).sub(x), x.sub(ARCH.x1 + 10)), 0);
	const lift = float(ARCH.deckY - LAND_Y).mul(clamp(float(1).sub(out.div(60)), 0, 1)).mul(float(1).sub(kind));
	const y = float(LAND_Y + 0.9).add(lift).add(kind.mul(0.3));
	const center = vec3(x, y, z);
	carMat.positionNode = center;
	const carSize = floorSize(center, 2.77);
	// 車体が数画素になる対岸では、走行方向にだけヘッドライトのにじみを伸ばす。
	carMat.scaleNode = vec2(carSize.drawn.mul(1.72), carSize.drawn.mul(0.978));
	// 道の端（岬の手前・橋の先の脇道）で消えて、反対の端から現れる
	const ends = smoothstep(0, aB.w, ph).mul(smoothstep(1, float(1).sub(aB.w), ph));
	const strength = mix(float(2.94), float(2.17), step(0.5, abs(aC.y.sub(0.94)))); // 赤い光は少し弱く
	carMat.colorNode = aC.mul(strength).mul(uLights).mul(fade(center)).mul(ends).mul(carSize.gain);
	const along = uv().x.sub(0.5).mul(aA.z);
	const trail = smoothstep(-0.49, -0.049, along).mul(float(1).sub(smoothstep(-0.03, 0.14, along)))
		.mul(float(1).sub(smoothstep(0.017, 0.146, abs(uv().y.sub(0.5)))));
	carMat.opacityNode = lightDot(0.21).add(trail.mul(0.29));
	const carSprite = new THREE.Sprite(carMat);
	carSprite.count = carCount;
	carSprite.frustumCulled = false;
	carSprite.renderOrder = 2;
	scene.add(carSprite);

	// ── 動かない灯り：遊歩道の街灯（柱の頂、暖色）とアーチのリブの灯り（白） ──
	const fixed = [
		...lampRow().map(l => ({
			p: [l.x, LAND_Y + 6.3, l.z],
			c: Math.cos(l.x * 0.011) < -0.68 ? [0.64, 0.85, 1] : [1.13, 0.634, 0.291],
			s: 1.82 + lamps() * 0.475,
		})),
		...archLights().map(l => ({ p: [l.x, l.y, l.z], c: [0.651, 0.926, 1.0], s: 1.926 })),
	];
	const fp = new Float32Array(fixed.length * 3);
	const fc = new Float32Array(fixed.length * 3);
	const fs = new Float32Array(fixed.length);
	fixed.forEach((f, i) => { fp.set(f.p, i * 3); fc.set(f.c, i * 3); fs[i] = f.s; });
	const fPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(fp, 3));
	const fCol = instancedBufferAttribute(new THREE.InstancedBufferAttribute(fc, 3));
	const fSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(fs, 1));
	const fixedMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	fixedMat.positionNode = fPos;
	const fixedSize = floorSize(fPos, fSize);
	fixedMat.scaleNode = vec2(fixedSize.drawn, fixedSize.drawn);
	fixedMat.colorNode = fCol.mul(1.4).mul(uLights).mul(fade(fPos)).mul(fixedSize.gain);
	fixedMat.opacityNode = lightDot(0.354);
	const fixedSprite = new THREE.Sprite(fixedMat);
	fixedSprite.count = fixed.length;
	fixedSprite.frustumCulled = false;
	fixedSprite.renderOrder = 2;
	scene.add(fixedSprite);

	return {
		carCount,
		fixedCount: fixed.length,
		update(dtMs, ctx) {
			const s = ctx.sky;
			uLights.value = s.cityLights;
			uHazeK.value = hazeK(s.overcast ?? 0);
			if (ctx.camera) uTanHalf.value = Math.tan((ctx.camera.fov * Math.PI) / 360);
			// 昼（街の灯りがほぼ 0）は描かない
			const on = s.cityLights > 0.01;
			carSprite.visible = on;
			fixedSprite.visible = on;
		},
		setQuality() {},
	};
}
