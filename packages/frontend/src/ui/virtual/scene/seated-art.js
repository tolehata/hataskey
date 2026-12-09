/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 座らせる立ち絵（マスコットの椅子・ハタキュのプフで使う）。2D の絵を、カメラの方を向く板にして座面に置き、
// 座面より下を切る（切り口は、ひざ掛けやクッションが隠す）。景色の明かりで昼は白く、夜は沈み、
// 火の明かりは火に向いた半分ほど強く受け、火の側の縁だけ火の色を受ける。後ろには、ぼかして黒くした写しの影。
// 絵の切り替えは本物の浮かぶマスコットと同じく一度に替え（2 枚を混ぜると、形の違う所が透けて幽霊のようになる）、
// 小さく弾んで替わり目を隠す。座ったあとはゆっくり呼吸する。

import * as THREE from 'three/webgpu';
import { Fn, uniform, uv, texture, vec3, float, mix, smoothstep, clamp } from 'three/tsl';
import { measureArt, seatLineFor, placeArt } from '../logic/mascot.js';

const HOP_MS = 320;

const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * @param {THREE.Scene} scene
 * @param {{ seatWorld: THREE.Vector3, fireLight: THREE.PointLight, height: number, frameH?: number|null, sink?: number }} opts
 *   height は座面から頭までの高さ。frameH を渡すと、板の高さをそれに固める（同じ縮尺で描いた絵の組）。
 *   sink は、座面より下へ沈める深さ（柔らかいクッションに沈んで、切り口がクッションに隠れる）
 */
export function createSeatedArt(scene, { seatWorld, fireLight, height, frameH = null, sink = 0 }) {
	const blank = new THREE.Texture();
	const uClip = uniform(0);
	const uAlpha = uniform(0);
	const uAmb = uniform(new THREE.Color(1, 1, 1));
	const uFire = uniform(new THREE.Color(0, 0, 0));
	// 火の向き（板の uv の上で）と、絵の 1 画素の大きさ
	const uRimDir = uniform(new THREE.Vector2(1, 0.2));
	const uTexel = uniform(new THREE.Vector2(1 / 512, 1 / 512));
	// 絵を読む所は先に作っておき、絵を替えたら value だけ差し替える
	const map = texture(blank, uv());
	const mapOff = texture(blank, uv().add(uRimDir.mul(uTexel).mul(5)));
	const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	mat.colorNode = Fn(() => {
		// 火の側の縁：火の方へずらした所の不透明さが下がる所だけ、火の色を受ける
		const rim = clamp(map.a.sub(mapOff.a), 0, 1);
		// 座面に近い下ほど、わずかに陰る
		const occl = mix(float(0.84), float(1), smoothstep(uClip, uClip.add(0.28), uv().y));
		// 火の明かりは、火に向いた半分ほど強く受ける（反対の半分は景色と同じく沈む）
		const toward = mix(uv().x.oneMinus(), uv().x, uRimDir.x.mul(0.5).add(0.5));
		const fireSide = mix(float(0.35), float(1.1), smoothstep(0.1, 0.9, toward));
		return map.rgb.mul(occl).mul(vec3(uAmb).add(vec3(uFire).mul(fireSide).mul(0.5))).add(vec3(uFire).mul(rim).mul(0.32));
	})();
	// 座面より下は切る
	mat.opacityNode = map.a.mul(smoothstep(uClip, uClip.add(0.004), uv().y)).mul(uAlpha);
	const art = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
	art.renderOrder = 5;
	// 後ろに落ちる、絵の形のぼんやりした影（本物の浮かぶマスコットの「縁取り黒ぼかし」と同じ考え）。
	// 絵ごとに、ぼかして黒くした写しを 1 度だけ作り、絵の少し後ろに、火と反対の側へずらして敷く
	const uShadeDir = uniform(new THREE.Vector2(-1, -0.4));
	const shadeMap = texture(blank, uv().sub(uShadeDir.mul(0.035)));
	const shadeMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	shadeMat.colorNode = vec3(0.02, 0.015, 0.012);
	shadeMat.opacityNode = shadeMap.a.mul(smoothstep(uClip.sub(0.02), uClip.add(0.06), uv().y)).mul(uAlpha).mul(0.42);
	const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadeMat);
	shade.renderOrder = 4;
	const pivot = new THREE.Group();
	pivot.add(shade, art);
	pivot.visible = false;
	scene.add(pivot);

	let places = [];
	let current = -1;
	let hop = 0;
	let time = Math.random() * 10;
	const tmp = new THREE.Vector3();
	const fireDir = new THREE.Vector3();
	const right = new THREE.Vector3();

	/** 絵を読み、板の大きさと座面の位置を測る */
	function prepare(img) {
		const w = img.naturalWidth || img.width;
		const h = img.naturalHeight || img.height;
		// 測るのは小さく縮めた写しで（大きな絵でも速く）
		const k = Math.min(1, 256 / Math.max(w, h));
		const cw = Math.max(1, Math.round(w * k));
		const ch = Math.max(1, Math.round(h * k));
		const c = document.createElement('canvas');
		c.width = cw;
		c.height = ch;
		const g = c.getContext('2d', { willReadFrequently: true });
		g.drawImage(img, 0, 0, cw, ch);
		const m = measureArt(g.getImageData(0, 0, cw, ch).data, cw, ch) ?? { top: 0, bottom: 1, left: 0, right: 1, anchorX: 0.5 };
		const aspect = w / h;
		const seatLine = seatLineFor({ top: m.top, bottom: m.bottom, aspect });
		const tex = new THREE.Texture(img);
		tex.colorSpace = THREE.SRGBColorSpace;
		tex.anisotropy = 4;
		tex.needsUpdate = true;
		// 影：小さな写しを、ぼかして黒くする（filter が使えない端末では、くっきりした影になるだけ）
		const sc = document.createElement('canvas');
		sc.width = cw;
		sc.height = ch;
		const sg = sc.getContext('2d');
		sg.filter = `blur(${Math.max(2, Math.round(Math.max(cw, ch) * 0.025))}px) brightness(0)`;
		sg.drawImage(img, 0, 0, cw, ch);
		const shadowTex = new THREE.CanvasTexture(sc);
		return { tex, shadowTex, texel: [1 / w, 1 / h], ...placeArt({ top: m.top, anchorX: m.anchorX, seatLine, aspect, height, frameH }) };
	}

	function apply(i) {
		const p = places[i];
		map.value = mapOff.value = p.tex;
		shadeMap.value = p.shadowTex;
		uClip.value = p.clipV;
		uTexel.value.set(...p.texel);
		art.scale.set(p.w, p.h, 1);
		art.position.set(p.dx, p.dy - sink, 0);
		// 影は絵の少し後ろ
		shade.scale.copy(art.scale);
		shade.position.copy(art.position).setZ(-0.07);
	}

	return {
		/** 押せる板 */
		art,
		get ready() { return places.length > 0; },
		get current() { return current; },
		/** @param {(HTMLImageElement|HTMLCanvasElement|ImageBitmap)[]} images */
		setArt(images) {
			for (const p of places) {
				p.tex.dispose();
				p.shadowTex.dispose();
			}
			places = images.map(prepare);
			current = 0;
			apply(0);
		},
		/** i 番の絵に替える（hop で小さく弾む） */
		pose(i, { hop: doHop = true } = {}) {
			if (i === current || !places[i]) return;
			current = i;
			apply(i);
			if (doHop) hop = HOP_MS;
		},
		/**
		 * @param {number} dtMs
		 * @param {object} ctx
		 * @param {number} av 現れている度合い（0〜1）。少し上からふわっと降りる
		 */
		update(dtMs, ctx, av) {
			time += dtMs / 1000;
			uAlpha.value = av;
			pivot.visible = av > 0.001 && places.length > 0;
			if (!pivot.visible) return;
			hop = Math.max(0, hop - dtMs);
			const hp = hop > 0 ? Math.sin((1 - hop / HOP_MS) * Math.PI) : 0;
			const drop = (1 - smooth(av)) * 0.12 + hp * 0.018;
			const breathe = 1 + Math.sin(time * 1.1) * 0.008 * av;
			pivot.position.copy(seatWorld).add(tmp.set(0, drop, 0));
			pivot.scale.set(1 + hp * 0.02, breathe * (0.92 + 0.08 * av) * (1 - hp * 0.035), 1);
			// カメラの方を向く（縦の軸だけで回す）
			const cam = ctx.camera;
			if (cam) pivot.rotation.y = Math.atan2(cam.position.x - seatWorld.x, cam.position.z - seatWorld.z);

			// 明かり：昼は白く、夜は景色と同じく青く沈み、火の明かりを受けて暖かくなる
			const day = ctx.sky.capsuleDay ?? 0;
			const night = 1 - day;
			uAmb.value.setRGB(0.16 + 0.78 * day, 0.18 + 0.76 * day, 0.26 + 0.68 * day);
			const fireK = Math.min(1.5, fireLight.intensity / 4.2) * (0.1 + 0.7 * night);
			uFire.value.copy(fireLight.color).multiplyScalar(fireK);
			// 火の向きを板の左右に写す（板の右は、カメラから見た右）
			fireDir.setFromMatrixPosition(fireLight.matrixWorld).sub(seatWorld);
			right.set(Math.cos(pivot.rotation.y), 0, -Math.sin(pivot.rotation.y));
			const sx = Math.sign(fireDir.dot(right)) || 1;
			uRimDir.value.set(sx, 0.25).normalize();
			uShadeDir.value.set(-sx, -0.45).normalize();
		},
	};
}
