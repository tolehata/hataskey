/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 差し込む日の光。昼、ひさしの下へ斜めに入る光の帯が、空気の中にうっすら見え、光の中だけ埃がきらめく。
// 光の当たる空気は「ひさしの先より下を通って空へ抜ける」場所で、平らな面いくつかで区切れる。
// だから目から奥までの線のうち光の中を通る長さは、式で一度に出せる（細かく刻んで調べない。スマホでも軽い）。
// 椅子や木が光をさえぎる分は空気には入れない（床と壁の影は、影の地図が受け持つ）。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, float, mix, smoothstep, max, min, clamp, dot, normalize, length, pow, select, abs, positionWorld, cameraPosition, time, mx_noise_float, hash, instanceIndex, sin, cos, uv } from 'three/tsl';
import { BALCONY } from './balcony.js';

const { WALL_X, Z_BACK, Z_FRONT, CEIL_Y, EAVE_Z, OPEN_X } = BALCONY;
const MOTES = { low: 50, medium: 110, high: 180 };
const motesFor = q => (q.particles < 0.5 ? MOTES.low : q.particles < 0.8 ? MOTES.medium : MOTES.high);

/**
 * 光の当たる空気の区切り。どれも「n·p + k < 0 なら光の側」。
 * front：ひさしの先より下を通って前へ抜ける。wall：前へ抜ける前に左の壁に当たらない。side：右の開いた側へ抜ける
 */
function planes(L) {
	const r = L.x.div(min(L.z, -0.02));
	return {
		front: [vec3(0, L.z.negate(), L.y), L.z.mul(CEIL_Y).sub(L.y.mul(EAVE_Z))],
		wall: [vec3(-1, 0, r), float(-WALL_X).sub(r.mul(Z_FRONT))],
		side: [vec3(L.y.negate(), L.x, 0), L.y.mul(OPEN_X).sub(L.x.mul(CEIL_Y))],
	};
}

/** 線 c + d·s（0 ≤ s ≤ S）のうち、光の側にある区間 [lo, hi] */
function span([n, k], c, d, S) {
	const f0 = dot(n, c).add(k);
	const a0 = dot(n, d);
	const a = select(abs(a0).lessThan(1e-4), float(1e-4), a0);
	const s = clamp(f0.negate().div(a), 0, S);
	return [select(a.lessThan(0), s, float(0)), select(a.greaterThan(0), s, S)];
}

/** その点が光の中か（0〜1） */
function litAt(P, p) {
	const inside = ([n, k]) => smoothstep(0.04, -0.04, dot(n, p).add(k));
	return max(inside(P.front).mul(inside(P.wall)), inside(P.side));
}

/** 日の向きを見るほど明るく見える（光の前方散乱） */
const phase = cosT => {
	const c = max(cosT, 0);
	return float(0.1).add(pow(c, 2).mul(0.3)).add(pow(c, 10).mul(1.3));
};

export function createSunbeams(scene, quality) {
	const uDir = uniform(new THREE.Vector3(0, 1, 0));
	const uColor = uniform(new THREE.Color());
	const uI = uniform(0);

	// ── 光の帯（バルコニーの中の空気を包む箱の、奥の面に描く） ──
	const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.AdditiveBlending });
	mat.colorNode = Fn(() => {
		const L = normalize(uDir);
		const c = cameraPosition;
		const toFar = positionWorld.sub(c);
		const S = length(toFar);
		const d = toFar.div(S);
		const P = planes(L);
		const [f0, f1] = span(P.front, c, d, S);
		const [w0, w1] = span(P.wall, c, d, S);
		const [s0, s1] = span(P.side, c, d, S);
		const a0 = max(f0, w0);
		const a1 = min(f1, w1);
		const lenA = max(a1.sub(a0), 0);
		const lenS = max(s1.sub(s0), 0);
		const overlap = max(min(a1, s1).sub(max(a0, s0)), 0);
		const lit = lenA.add(lenS).sub(overlap);
		// 空気の中の埃のむら（ゆっくり流れる）
		const dust = mx_noise_float(positionWorld.mul(0.45).add(vec3(time.mul(0.04), time.mul(0.015), 0))).mul(0.3).add(0.85);
		return uColor.mul(uI).mul(lit).mul(phase(dot(d, L))).mul(dust).mul(0.0095);
	})();
	const depth = Z_BACK - EAVE_Z;
	const volume = new THREE.Mesh(new THREE.BoxGeometry(WALL_X * 2, CEIL_Y, depth), mat);
	volume.position.set(0, CEIL_Y / 2, (Z_BACK + EAVE_Z) / 2);
	volume.renderOrder = 4;
	volume.frustumCulled = false;
	scene.add(volume);

	// ── 光の中で舞う埃 ──
	const s1 = hash(instanceIndex);
	const s2 = hash(instanceIndex.add(331));
	const s3 = hash(instanceIndex.add(677));
	const s4 = hash(instanceIndex.add(919));
	const moteMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	const t = time;
	// 手前ほど多く（目に近い埃ほどよく見える）。ゆっくり漂い、少しずつ昇る
	const base = vec3(mix(-3.6, 3.6, s1), mix(0.25, 2.55, s2), mix(-2.0, 3.2, pow(s3, 0.7)));
	const drift = vec3(sin(t.mul(0.07).add(s4.mul(40))).mul(0.35), sin(t.mul(0.05).add(s1.mul(31))).mul(0.25), cos(t.mul(0.06).add(s2.mul(23))).mul(0.3));
	const pos = base.add(drift);
	moteMat.positionNode = pos;
	moteMat.scaleNode = vec2(mix(0.005, 0.012, s4));
	const moteLight = Fn(() => {
		const L = normalize(uDir);
		const lit = litAt(planes(L), pos);
		const view = normalize(pos.sub(cameraPosition));
		// 埃が向きを変えるたびに、ときどききらっと光る
		const glint = pow(sin(t.mul(mix(0.8, 1.9, s3)).add(s1.mul(60))).mul(0.5).add(0.5), 6).mul(1.6).add(0.35);
		return lit.mul(phase(dot(view, L)).add(0.25)).mul(glint).mul(uI);
	});
	moteMat.colorNode = uColor.mul(moteLight()).mul(0.9);
	moteMat.opacityNode = Fn(() => smoothstep(0.5, 0.0, length(uv().sub(0.5))))();
	const motes = new THREE.Sprite(moteMat);
	motes.count = motesFor(quality);
	motes.frustumCulled = false;
	motes.renderOrder = 6;
	scene.add(motes);

	return {
		update(dtMs, ctx) {
			const light = ctx.celestial?.light;
			if (!light) return;
			uDir.value.copy(light.dir);
			uColor.value.copy(light.color);
			// 月の光は細く弱いので、帯は昼の日ざしだけ（強さで自然に消える）
			uI.value = ctx.celestial.sunVis > 0.01 ? light.intensity : 0;
			const on = uI.value > 0.05;
			volume.visible = on;
			motes.visible = on;
		},
		setQuality(q) {
			motes.count = motesFor(q);
		},
	};
}
