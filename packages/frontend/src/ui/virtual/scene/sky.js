/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 空（グラデーション・星・月・太陽）と、空から来る光（半球光・月や太陽の平行光）。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec3, float, mix, smoothstep, normalize, positionLocal, dot, max, pow, instancedBufferAttribute, instanceIndex, hash, sin, time, uv, length, clamp } from 'three/tsl';
import { sunTimes, noonSunDeg, sunLightIntensity, moonLightIntensity } from '../logic/time-of-day.js';
import { ridgeClear } from '../logic/city-plan.js';

// 日・月・星を置く距離。奥の山並み（最も奥で約 3040 m）より遠くに置いて、山の後ろへ沈むようにする。
// 見かけの大きさは元の 3000 m のときと同じになるように、板の大きさに SKY_K を掛ける
const SKY_R = 4600;
const SKY_K = SKY_R / 3000;
// 空のドームの大きさ。景色を描いたあとに「見えている空の所だけ」塗るので、どの物よりも奥に置く
// （海の板の角は約 4243 まで届く。カメラの奥行きの限りは 8000）。空の色は向きだけで決まるので、大きさで見た目は変わらない
const DOME_R = 5000;
const deg = d => d * Math.PI / 180;
/** カメラがまだ無いときに稜線の隠れを見る目（1F の椅子） */
const EYE_FALLBACK = Object.freeze({ x: 0, y: 1.55, z: 4 });

/** 方位（右が正）と高さ（ラジアン）から向きを作る。カメラは -z を向いている。 */
export function skyDirection(az, el, out = new THREE.Vector3()) {
	return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

export function setColor(u, rgb) {
	u.value.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
}

export function createSky(scene, quality) {
	const uTop = uniform(new THREE.Color());
	const uHorizon = uniform(new THREE.Color());
	const uSunDir = uniform(new THREE.Vector3(0, -1, 0));
	const uMoonDir = uniform(new THREE.Vector3(0, 0.3, -1));
	const uSunVis = uniform(0);
	const uMoonVis = uniform(1);
	const uStars = uniform(1);

	// 空の球
	const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
	skyMat.colorNode = Fn(() => {
		const dir = normalize(positionLocal);
		const h = dir.y;
		const base = mix(uHorizon, uTop, smoothstep(0.0, 0.45, h)).toVar();
		// 地平線の少し下は少し暗くして、海の果てとつなぐ
		base.assign(mix(base, uHorizon.mul(0.7), smoothstep(0.0, -0.08, h)));
		const sunGlow = pow(max(dot(dir, uSunDir), 0), 24).mul(uSunVis).mul(0.55);
		const sunWide = pow(max(dot(dir, uSunDir), 0), 4).mul(uSunVis).mul(0.12);
		const moonGlow = pow(max(dot(dir, uMoonDir), 0), 180).mul(uMoonVis).mul(0.35);
		return base.add(vec3(1.0, 0.86, 0.66).mul(sunGlow.add(sunWide))).add(vec3(0.85, 0.88, 1.0).mul(moonGlow));
	})();
	const sky = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 48, 24), skyMat);
	// 不透明な物の最後に描く。奥行きの判定で、物に隠れた所は計算しない（深さは書かない）
	sky.renderOrder = 1000;
	sky.frustumCulled = false;
	scene.add(sky);

	// 星（上半分にだけ置く）
	const STAR_COUNT = 1500;
	const starPos = new Float32Array(STAR_COUNT * 3);
	const v = new THREE.Vector3();
	for (let i = 0; i < STAR_COUNT; i++) {
		const az = Math.random() * Math.PI * 2;
		const el = Math.asin(0.04 + Math.random() * 0.96);
		skyDirection(az, el, v).multiplyScalar(SKY_R * 0.92);
		starPos.set([v.x, v.y, v.z], i * 3);
	}
	const starMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	const starAttr = new THREE.InstancedBufferAttribute(starPos, 3);
	starMat.positionNode = instancedBufferAttribute(starAttr);
	const seed = hash(instanceIndex);
	starMat.scaleNode = float(3.5).add(seed.mul(5.5)).mul(SKY_K);
	starMat.colorNode = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.95, 0.85), hash(instanceIndex.add(7)));
	const twinkle = sin(time.mul(seed.mul(2.0).add(0.6)).add(seed.mul(40))).mul(0.25).add(0.75);
	const disc = clamp(float(1).sub(length(uv().sub(0.5)).mul(2)), 0, 1);
	starMat.opacityNode = disc.mul(disc).mul(twinkle).mul(uStars).mul(seed.mul(0.6).add(0.4));
	const stars = new THREE.Sprite(starMat);
	stars.count = STAR_COUNT;
	stars.frustumCulled = false;
	stars.renderOrder = -9;
	scene.add(stars);

	// 月と太陽（光の円とにじみ）
	function makeOrb(core, haloColor, size) {
		const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
		const uVis = uniform(1);
		const d = length(uv().sub(0.5)).mul(2);
		const coreA = smoothstep(0.2, 0.17, d);
		const halo = pow(clamp(float(1).sub(d), 0, 1), 3).mul(0.45);
		m.colorNode = mix(vec3(...haloColor), vec3(...core), coreA);
		m.opacityNode = coreA.add(halo).mul(uVis);
		const s = new THREE.Sprite(m);
		s.scale.setScalar(size * SKY_K);
		s.renderOrder = -8;
		scene.add(s);
		return { sprite: s, uVis };
	}
	const moon = makeOrb([0.98, 0.95, 0.86], [0.75, 0.8, 1.0], 260);
	const sun = makeOrb([1.0, 0.97, 0.9], [1.0, 0.75, 0.45], 420);

	// 光
	const hemi = new THREE.HemisphereLight(0xffffff, 0x4a4540, 0.4);
	scene.add(hemi);
	const dirLight = new THREE.DirectionalLight(0xffffff, 0.4);
	// 日（夜は月）の光の影。天井のひさし・手すり・椅子・植物が、床と壁に影を落とす。
	// 影の箱はバルコニー全体を包む大きさ（どの向きから照らしても収まるよう、半径ほどの正方形）
	const SHADOW_CENTER = new THREE.Vector3(0, 1.3, 1.6);
	dirLight.castShadow = true;
	const sz = quality?.sunShadow ?? 1024;
	dirLight.shadow.mapSize.set(sz, sz);
	Object.assign(dirLight.shadow.camera, { left: -6.4, right: 6.4, top: 6.4, bottom: -6.4, near: 1, far: 40 });
	dirLight.shadow.bias = -0.0004;
	dirLight.shadow.normalBias = 0.025;
	dirLight.shadow.radius = 2.5;
	// 影は毎コマ描き直さない（main の ShadowSchedule が描くコマを決める）。最初の1回は必ず描く（fire.js と同じ理由）
	dirLight.shadow.autoUpdate = false;
	dirLight.shadow.needsUpdate = true;
	dirLight.target.position.copy(SHADOW_CENTER);
	scene.add(dirLight);
	scene.add(dirLight.target);

	const moonDir = new THREE.Vector3();
	const sunDir = new THREE.Vector3();
	const tmp = new THREE.Color();
	const warmBounce = new THREE.Color('#6a5444');
	// 海などが光の向きを使えるように、毎フレームここへ書く
	// light は今の平行光の向き・色・強さ（床や天井の照り返しに使う）
	// sunClear・moonClear は日・月が対岸の稜線の上に出ている割合（目から見て。海の光の道・部屋の光、日は街の直射にも使う）
	const celestial = { sunDir, moonDir, sunVis: 0, sunClear: 1, moonVis: 0, moonClear: 1, light: { dir: new THREE.Vector3(0, 1, 0), color: new THREE.Color(), intensity: 0 } };

	return {
		celestial,
		/** 日（夜は月）の影を落とす平行光 */
		shadowLight: dirLight,
		/** 空の半球の光（書斎の素材が受ける光に渡す） */
		hemiLight: hemi,
		/** 影の箱の真ん中を移す（2F の書斎にいる間は書斎を包む。setFloor から） */
		setShadowCenter(x, y, z) {
			SHADOW_CENTER.set(x, y, z);
			dirLight.target.position.copy(SHADOW_CENTER);
			dirLight.position.copy(SHADOW_CENTER).addScaledVector(celestial.light.dir, 20);
			dirLight.shadow.needsUpdate = true;
		},
		update(dtMs, ctx) {
			const s = ctx.sky;
			setColor(uTop, s.skyTop);
			setColor(uHorizon, s.skyHorizon);
			uStars.value = s.starAlpha;

			skyDirection(deg(32), deg(s.moonElevation * 28), moonDir);
			uMoonDir.value.copy(moonDir);
			const cloud = 1 - 0.85 * (s.overcast ?? 0);
			const moonVis = THREE.MathUtils.smoothstep(s.moonElevation, -0.02, 0.08) * (1 - 0.75 * s.capsuleDay) * cloud;
			uMoonVis.value = moonVis;
			moon.uVis.value = moonVis;
			moon.sprite.position.copy(moonDir).multiplyScalar(SKY_R * 0.85);
			celestial.moonVis = moonVis;
			celestial.moonClear = moonVis > 0 ? ridgeClear(moonDir, ctx.camera?.position ?? EYE_FALLBACK) : 0;

			const { rise, set } = sunTimes(ctx.month);
			const dayT = THREE.MathUtils.clamp((ctx.hour - rise) / (set - rise), 0, 1);
			// 高さは季節で変わる（冬は低く、ひさしの奥まで日が差し込む）
			skyDirection(THREE.MathUtils.lerp(deg(-28), deg(22), dayT), deg(s.sunElevation * noonSunDeg(ctx.month)), sunDir);
			uSunDir.value.copy(sunDir);
			const sunVis = THREE.MathUtils.smoothstep(s.sunElevation, -0.06, 0.04) * cloud;
			uSunVis.value = sunVis;
			sun.uVis.value = sunVis;
			sun.sprite.position.copy(sunDir).multiplyScalar(SKY_R * 0.85);
			celestial.sunVis = sunVis;
			celestial.sunClear = sunVis > 0 ? ridgeClear(sunDir, ctx.camera?.position ?? EYE_FALLBACK) : 0;

			// 半球光は空の色、平行光は太陽が出ていれば太陽、なければ月
			tmp.setRGB(s.ambient[0], s.ambient[1], s.ambient[2], THREE.SRGBColorSpace);
			hemi.color.copy(tmp);
			// 下からの照り返し（天井の裏に届く光）は、空の明るさに合わせて少し暖かく
			hemi.groundColor.copy(tmp).multiplyScalar(0.55).lerp(warmBounce, 0.35);
			hemi.intensity = 0.25 + s.ambientIntensity * 1.1;
			const from = sunVis > 0.01 ? sunDir : moonDir;
			// 光は真上から地平線の少し上までに収める（地平線すれすれだと影が無限に伸びて崩れる）
			celestial.light.dir.copy(from);
			celestial.light.dir.y = Math.max(celestial.light.dir.y, 0.08);
			celestial.light.dir.normalize();
			dirLight.position.copy(SHADOW_CENTER).addScaledVector(celestial.light.dir, 20);
			if (sunVis > 0.01) {
				dirLight.color.setRGB(1, 0.92 - 0.2 * (1 - s.sunElevation), 0.8 - 0.3 * (1 - s.sunElevation), THREE.SRGBColorSpace);
				// 日なたと日陰の差がはっきり出るよう、晴れた昼の日ざしは強めに。日が対岸の稜線に隠れたら、地平線より上でも消す
				// （部屋の日なた・影・光の筋・ガラス戸の照り返しは、みなこの強さを読む。向きは日が沈むまで日のまま＝月へは切り替えない）
				dirLight.intensity = sunLightIntensity(s.sunElevation, sunVis, celestial.sunClear);
			} else {
				dirLight.color.setRGB(0.7, 0.78, 1.0, THREE.SRGBColorSpace);
				dirLight.intensity = moonLightIntensity(moonVis, celestial.moonClear);
			}
			celestial.light.color.copy(dirLight.color);
			celestial.light.intensity = dirLight.intensity;
		},
		setQuality() {
			// 日の影の板の大きさは、開いたときの画質のまま変えない（新しい細かさは次に開いたときから）。
			// three r180 は、同じ素材を使う物どうしで結びつけの部品を共有していて、板を作り直すと最初の1つしか
			// 新しい板に切り替わらない。残りは捨てた板を使い続け、本画面の描画が毎コマ無効になって絵が止まる
		},
	};
}
