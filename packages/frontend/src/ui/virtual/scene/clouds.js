/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 空の雲（遠景の設計 5.4）：低い雲（高さ 1800 m）と高い薄雲（7000 m）の 2 層。
// 半径 4800 の球の内側に、画素ごとに見る向きから平らな雲の面との交点を求めて模様を引く（地平線へ向かって詰まって見える）。
// 交点が 18〜42 km で消して地平線の色に任せる。昼は灰青に日の色の縁、日が低いと下から茜、
// 夜は地平線の色を基に、街の上の低い雲の底を街明かりでほのかに橙に。雨・雪の日は雲の底が地平線の 0.85 倍を下回らない
import * as THREE from 'three/webgpu';
import { Fn, If, uniform, vec2, vec3, float, mix, smoothstep, clamp, max, dot, normalize, positionWorld, cameraPosition } from 'three/tsl';
import { setColor } from './sky.js';
import { LOW_CLOUD_Y, HIGH_CLOUD_Y, uCloudCover, lowCloudDensity, highCloudDensity, updateCloudField } from './cloud-field.js';

export function createClouds(scene, quality) {
	const uHorizon = uniform(new THREE.Color());
	const uAmbientI = uniform(0.3);
	const uLights = uniform(0);
	const uSunDir = uniform(new THREE.Vector3(0, 1, 0));
	// 縁の明るさのための 2 度目の濃さを引くか（低い画質では引かない。色の中で枝分かれする）
	const uRim = uniform(quality.particles >= 0.5 ? 1 : 0);

	const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
	const dirN = normalize(positionWorld.sub(cameraPosition));
	const camY = cameraPosition.y;
	const dy = max(dirN.y, 0.0005);
	// 地平線のすぐ上で消す（交点が遠すぎる所）
	const above = smoothstep(0.004, 0.03, dirN.y);
	const sunXZ = normalize(vec2(uSunDir.x, uSunDir.z).add(vec2(0.0001, 0)));
	const az = dot(normalize(vec2(dirN.x, dirN.z).add(vec2(0.0001, 0))), sunXZ).mul(0.5).add(0.5);

	// ── 低い雲 ──
	const tL = float(LOW_CLOUD_Y).sub(camY).div(dy);
	const hitL = vec2(cameraPosition.x, cameraPosition.z).add(vec2(dirN.x, dirN.z).mul(tL));
	const detail = float(1).sub(smoothstep(6000, 16000, tL));
	const dL = lowCloudDensity(hitL, detail);
	const fadeL = float(1).sub(smoothstep(18000, 42000, tL));
	// 日の側へ 120 m ずらした所（縁の明るさに使う。濃さは色の中で、画質が許すときだけ引く）
	const hitL2 = hitL.add(sunXZ.mul(120));

	// ── 高い薄雲 ──
	const tH = float(HIGH_CLOUD_Y).sub(camY).div(dy);
	const hitH = vec2(cameraPosition.x, cameraPosition.z).add(vec2(dirN.x, dirN.z).mul(tH));
	const dH = highCloudDensity(hitH);
	const fadeH = float(1).sub(smoothstep(18000, 42000, tH));

	mat.colorNode = Fn(() => {
		// 日の側へずらした濃さとの差で、日に向いた縁を明るく。低い画質では本当に枝分かれして引かない
		// （uRim を掛けるだけだと、0 を掛ける前に空の画素ごとにノイズを 2 回引いてしまい、手間が減らない）。
		// 枝の外でも使う値（濃さ・ずらした所）は先に変数にしておく（枝の中で初めて組むと、変数が枝の中に閉じこもる）
		const dLv = dL.toVar('cloudDL');
		const hitL2v = hitL2.toVar('cloudHit2');
		const rim = float(0).toVar('cloudRim');
		If(uRim.greaterThan(0.5), () => {
			rim.assign(clamp(dLv.sub(lowCloudDensity(hitL2v, 0)).mul(3), 0, 1));
		});
		const day = smoothstep(0.3, 1.0, uAmbientI);
		const sunUp = smoothstep(-0.06, 0.1, uSunDir.y);
		const lum = dot(uHorizon, vec3(0.333));
		const grayBlue = mix(uHorizon, vec3(lum), 0.45);
		const sunCol = mix(vec3(1.0, 0.95, 0.88), vec3(1.0, 0.62, 0.38), smoothstep(0.35, 0.03, uSunDir.y));
		// 昼：上の方は白く、厚い所ほど底が灰青に沈む。日に向いた縁は日の色
		const white = mix(uHorizon, vec3(1), 0.55).mul(mix(0.55, 1.0, day));
		const dayLow = mix(white, grayBlue.mul(0.74), dLv.mul(0.8)).add(sunCol.mul(rim).mul(0.45).mul(sunUp));
		// 日が低いと、日の側ほど下から茜に
		const lowSun = smoothstep(0.32, 0.02, uSunDir.y).mul(smoothstep(-0.12, 0.0, uSunDir.y));
		const dusk = vec3(1.0, 0.5, 0.32).mul(max(lum.mul(1.5), 0.35));
		const litLow = mix(dayLow, dusk, lowSun.mul(az.mul(0.55).add(0.3)));
		// 夜：地平線の色を基に、街の上（−z）の地平線に近い雲の底を街明かりで温める
		const nearH = float(1).sub(smoothstep(0.02, 0.4, dirN.y));
		const overCity = smoothstep(0.05, 0.75, dirN.z.negate());
		const nightLow = uHorizon.mul(0.9).add(vec3(1.0, 0.6, 0.35).mul(uLights).mul(0.22).mul(nearH).mul(overCity));
		const colL0 = mix(nightLow, litLow, max(day, lowSun.mul(0.8)));
		// 雨・雪の日：雲の底が暗い板にならないように
		const wet = smoothstep(0.6, 0.85, uCloudCover);
		const colL = mix(colL0, max(colL0, uHorizon.mul(0.85)), wet);
		// 高い薄雲：昼は白く、夕方は長く茜に残る、夜は空より少しだけ明るい
		const dayHigh = mix(white, sunCol, sunUp.mul(0.15));
		const duskHigh = vec3(1.0, 0.62, 0.48).mul(max(lum.mul(1.6), 0.4));
		const litHigh = mix(dayHigh, duskHigh, lowSun.mul(az.mul(0.5).add(0.45)));
		const colH = mix(uHorizon.mul(1.04), litHigh, max(day, lowSun));
		// 重ね：低い雲を手前に
		const aL = dLv.mul(fadeL).mul(above).mul(0.95);
		const aH = dH.mul(fadeH).mul(above).mul(0.45);
		const a = aL.add(aH.mul(float(1).sub(aL)));
		return colL.mul(aL).add(colH.mul(aH).mul(float(1).sub(aL))).div(max(a, 0.0001));
	})();
	mat.opacityNode = Fn(() => {
		const aL = dL.mul(fadeL).mul(above).mul(0.95);
		const aH = dH.mul(fadeH).mul(above).mul(0.45);
		return aL.add(aH.mul(float(1).sub(aL)));
	})();
	// 雲の座標も視線と雲層の交点で決まるので、空の箱のすぐ内側で覆う。
	const mesh = new THREE.Mesh(new THREE.BoxGeometry(8800, 8800, 8800), mat);
	mesh.frustumCulled = false;
	// 星・日・月・光のドームより後に描いて覆う
	mesh.renderOrder = -3;
	scene.add(mesh);

	return {
		/** 今の雲の量（確かめ用） */
		get cloudCover() { return uCloudCover.value; },
		update(dtMs, ctx) {
			updateCloudField(dtMs, ctx);
			const s = ctx.sky;
			setColor(uHorizon, s.skyHorizon);
			uAmbientI.value = s.ambientIntensity;
			uLights.value = s.cityLights;
			if (ctx.celestial) uSunDir.value.copy(ctx.celestial.sunDir);
		},
		setQuality(q) {
			uRim.value = q.particles >= 0.5 ? 1 : 0;
		},
	};
}
