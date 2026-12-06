/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 空の小さな出来事。流れ星（空が十分に暗いときだけ）と、空が白む（地平線の帯がほのかに明るくなる）。

import * as THREE from 'three/webgpu';
import { Fn, uniform, uv, float, pow, clamp, abs, color, smoothstep } from 'three/tsl';
import { skyDirection } from './sky.js';

const R = 2500;
const STAR_MS = 1200;
const GLOW_UP_MS = 4000;
const GLOW_HOLD_MS = 1000;
const GLOW_DOWN_MS = 4000;
const deg = d => d * Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);
const smooth = t => t * t * (3 - 2 * t);

export function createSkyEvents(scene) {
	// 流れ星：頭から尾へ細くなる光の線。毎フレーム 4 頂点を置き直す
	const starGeo = new THREE.BufferGeometry();
	const starPos = new Float32Array(12);
	starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
	starGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2));
	starGeo.setIndex([0, 2, 1, 2, 3, 1]);
	const uStar = uniform(0);
	const starMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
	starMat.colorNode = color('#fff6e0');
	starMat.opacityNode = Fn(() => {
		const along = uv().x;
		const across = abs(uv().y.sub(0.5)).mul(2);
		return pow(along, 2.2).mul(clamp(float(1).sub(across), 0, 1)).mul(uStar);
	})();
	const star = new THREE.Mesh(starGeo, starMat);
	star.frustumCulled = false;
	star.renderOrder = -7;
	star.visible = false;
	scene.add(star);

	// 空が白む：地平線の帯（足し合わせの光）
	const uGlow = uniform(0);
	const bandMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide });
	bandMat.colorNode = color('#ffd2a0');
	bandMat.opacityNode = Fn(() => {
		const v = uv().y;
		return smoothstep(0.0, 0.42, v).mul(smoothstep(1.0, 0.42, v)).pow(2).mul(uGlow).mul(0.38);
	})();
	const band = new THREE.Mesh(new THREE.CylinderGeometry(2800, 2800, 520, 64, 1, true), bandMat);
	band.position.y = -30;
	band.renderOrder = -7;
	band.visible = false;
	scene.add(band);

	let starT = -1;
	let starPlan = null;
	let glowT = -1;
	let starAlpha = 0;
	const head = new THREE.Vector3();
	const tail = new THREE.Vector3();
	const a = new THREE.Vector3();
	const b = new THREE.Vector3();
	const side = new THREE.Vector3();
	const view = new THREE.Vector3();

	return {
		/** 空が十分に暗いときだけ流す。明るいときは何もしない。戻り値は流したかどうか。 */
		shootingStar() {
			if (starAlpha <= 0.5 || starT >= 0) return false;
			const az0 = rand(-28, 24);
			const dirSign = Math.random() < 0.5 ? -1 : 1;
			starPlan = { az0: deg(az0), az1: deg(az0 + dirSign * rand(8, 14)), el0: deg(rand(8.5, 11.5)), el1: deg(rand(3.5, 6)) };
			starT = 0;
			star.visible = true;
			return true;
		},
		dawnGlow() {
			glowT = 0;
			band.visible = true;
		},
		update(dtMs, ctx) {
			starAlpha = ctx.sky.starAlpha;
			if (starT >= 0) {
				starT += dtMs;
				const p = Math.min(1, starT / STAR_MS);
				const pt = q => skyDirection(THREE.MathUtils.lerp(starPlan.az0, starPlan.az1, q), THREE.MathUtils.lerp(starPlan.el0, starPlan.el1, q));
				head.copy(pt(p)).multiplyScalar(R);
				tail.copy(pt(Math.max(0, p - 0.35))).multiplyScalar(R);
				view.copy(head).normalize();
				side.subVectors(head, tail).cross(view).normalize().multiplyScalar(2.2);
				a.copy(tail).add(side);
				b.copy(tail).sub(side);
				starPos.set([a.x, a.y, a.z, b.x, b.y, b.z], 0);
				a.copy(head).add(side);
				b.copy(head).sub(side);
				starPos.set([a.x, a.y, a.z, b.x, b.y, b.z], 6);
				starGeo.attributes.position.needsUpdate = true;
				uStar.value = Math.sin(Math.PI * p) * Math.min(1, starAlpha * 1.4);
				if (p >= 1) {
					starT = -1;
					star.visible = false;
				}
			}
			if (glowT >= 0) {
				glowT += dtMs;
				let g;
				if (glowT < GLOW_UP_MS) g = smooth(glowT / GLOW_UP_MS);
				else if (glowT < GLOW_UP_MS + GLOW_HOLD_MS) g = 1;
				else g = 1 - smooth(Math.min(1, (glowT - GLOW_UP_MS - GLOW_HOLD_MS) / GLOW_DOWN_MS));
				uGlow.value = g;
				if (glowT >= GLOW_UP_MS + GLOW_HOLD_MS + GLOW_DOWN_MS) {
					glowT = -1;
					band.visible = false;
				}
			}
		},
		setQuality() {},
	};
}
