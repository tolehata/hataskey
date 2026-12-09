/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 読んだお知らせの帯が、細かい粒になって霧散する（2026-12-05。それまでの「ガラスの欠片に割れる」をやめた）。
// 帯を四角い粒に分け（logic/dissolve.js）、はじめは帯の絵をすき間なく敷きつめる（入れ替えの瞬間に違いが見えない）。
// チェックの所から外へ順にほどけ、ほどけた粒は外へ流れながら暖かい空気に乗るように昇り、ゆるく渦を巻き、
// 丸い淡い粒に変わりながら縮んで薄れる。色は霧のように少し明るく抜ける。光るのは、ほどける瞬間の縁のかすかな暖色だけ。
// 粒は 1 つの形にまとめて 1 回で描く。動きと色はシェーダー（TSL）で、時刻と粒ごとの値から決める。
// 後処理を終えた絵の上に、別のシーンとして重ねて描く（HTML の帯と同じく、奥の手すりにもぼけにも隠れない）。
// 書き出す値は、画面の色（sRGB）のまま。後処理と同じく、この 1 回だけ色の変換を切って、キャンバスに直接重ねる。

import * as THREE from 'three/webgpu';
import { Fn, uniform, attribute, texture, vec3, float, max, exp, sin, cos, smoothstep, clamp, length, mix } from 'three/tsl';
import { dissolveGrid } from '../logic/dissolve.js';
import { createRng } from '../logic/rng.js';

const SWEEP_MS = 800; // いちばん遠い粒がほどけるまで
const LIFE = 1.2; // ほどけてから消えるまで（秒）
const DUR = SWEEP_MS / 1000 + LIFE; // 全体（お知らせの 'shatter' の段と同じ 2 秒）
const MAX_STEP_S = 0.1; // 重い 1 コマでほどける途中を飛ばさない

/**
 * @param {THREE.WebGPURenderer} renderer
 * @param {THREE.Camera} camera
 */
export function createDissolveFx(renderer, camera) {
	const scene = new THREE.Scene();
	const group = new THREE.Group();
	scene.add(group);

	const uT = uniform(0); // ほどけ始めてからの秒
	const uUnit = uniform(1); // 大きさのめやす（帯の幅の 4 分の 1。PC で約 1m）
	const uGlow = uniform(new THREE.Vector3(1, 0.69, 0.44)); // ほどける縁の色（sRGB の値のまま）
	const uMist = uniform(new THREE.Vector3(1, 0.9, 0.82)); // 流れながら近づく、霧の淡い色
	const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
	blank.needsUpdate = true;
	const map = texture(blank); // 粒の角ごとの uv で読む（絵はお知らせごとに map.value を貼り替える）

	const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
	mat.toneMapped = false;
	{
		const aCenter = attribute('aCenter', 'vec3');
		const aDir = attribute('aDir', 'vec3');
		const aDelay = attribute('aDelay', 'float');
		const aSeed = attribute('aSeed', 'float');
		const aCorner = attribute('aCorner', 'vec2');
		const s = uT.sub(aDelay); // ほどける時刻からの秒（前は負）
		const tl = max(s, 0);
		const p = clamp(tl.div(LIFE), 0, 1); // この粒の一生の進み
		mat.positionNode = Fn(() => {
			// 外へ（はじめ速く、だんだんゆっくり）。昇る速さは、だんだん増す
			const out = float(1).sub(exp(tl.mul(-1.8)));
			const lift = tl.mul(tl).mul(0.26).add(tl.mul(0.05)).mul(uUnit);
			// ゆるい渦：粒ごとに位相と速さの違う小さな円を描く（離れてから少しずつ）
			const ph = aSeed.mul(6.2832);
			const swirl = vec3(
				sin(tl.mul(mix(2.2, 3.6, aSeed)).add(ph)),
				cos(tl.mul(mix(1.8, 3.0, aSeed)).add(ph.mul(1.3))),
				0,
			).mul(smoothstep(0, 0.6, tl)).mul(uUnit.mul(0.05));
			const center = aCenter.add(aDir.mul(out)).add(vec3(0, lift, 0)).add(swirl);
			// 中心のまわりに少し回し、4 分の 1 まで縮める
			const rel = attribute('position', 'vec3').sub(aCenter);
			const ang = aSeed.sub(0.5).mul(2.4).mul(tl);
			const c = cos(ang), sn = sin(ang);
			const rot = vec3(rel.x.mul(c).sub(rel.y.mul(sn)), rel.x.mul(sn).add(rel.y.mul(c)), 0);
			const shrink = mix(1, 0.25, smoothstep(0, 1, p));
			return center.add(rot.mul(shrink));
		})();
		const tex = map;
		// 四角から、縁のぼけた丸い粒へ（ほどけてすぐ。敷きつめている間は四角のまま）
		const round = smoothstep(0, 0.35, p);
		const disc = float(1).sub(smoothstep(0.5, 1.0, length(aCorner)));
		const mask = mix(1, disc, round);
		// ほどける瞬間だけ、縁がかすかに暖まる（前後 0.07 秒ほど）
		const front = exp(s.div(0.07).mul(s.div(0.07)).negate());
		// 離れるとすぐ霧の色へ寄せる（暗いガラスの粒が煤のように見えないように）
		const rgb = mix(tex.rgb, uMist, smoothstep(0.0, 0.45, p).mul(0.75)).add(uGlow.mul(front.mul(0.22)));
		mat.colorNode = rgb;
		// 離れたら少し透かし、一生の後半で消える
		const released = smoothstep(0, 0.06, tl);
		mat.opacityNode = tex.a.mul(mask).mul(mix(1, 0.7, released)).mul(float(1).sub(smoothstep(0.15, 1.0, p)));
	}

	const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
	mesh.frustumCulled = false;
	group.add(mesh);
	group.visible = false;

	let t = 0;
	let active = false;
	let tex = null;

	/** 粒の形を作る。grid は帯の中の px（y は下向き）。形は帯の中心を原点に、m で持つ。粒 1 つは角 4 つ・三角 2 つ */
	function build(grid, { pxW, pxH, scale, origin, seed }) {
		const rnd = createRng(seed ^ 0x9e3779b9);
		const n = grid.length;
		const unit = (pxW * scale) / 4;
		const P = new Float32Array(n * 12), UV = new Float32Array(n * 8), C = new Float32Array(n * 12), D = new Float32Array(n * 12);
		const DL = new Float32Array(n * 4), S = new Float32Array(n * 4), K = new Float32Array(n * 8);
		const I = n * 4 > 65535 ? new Uint32Array(n * 6) : new Uint16Array(n * 6);
		const lx = x => (x - pxW / 2) * scale, ly = y => (pxH / 2 - y) * scale;
		const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]]; // 左上・右上・右下・左下（帯の上が +y）
		grid.forEach((g, i) => {
			// 起点から外へ。向きを少し散らし、手前（カメラの側）へも少し出す
			const dx = g.cx - origin.x, dy = origin.y - g.cy;
			const len = Math.hypot(dx, dy) || 1;
			const a = Math.atan2(dy / len, dx / len) + (rnd() - 0.5) * 1.0;
			const speed = unit * (0.18 + 0.22 * rnd());
			const dir = [Math.cos(a) * speed, Math.sin(a) * speed * 0.7, (0.05 + 0.2 * rnd()) * unit];
			const cx = lx(g.cx), cy = ly(g.cy);
			const xs = [g.x, g.x + g.w, g.x + g.w, g.x];
			const ys = [g.y, g.y, g.y + g.h, g.y + g.h];
			for (let k = 0; k < 4; k++) {
				const v = i * 4 + k;
				P.set([lx(xs[k]), ly(ys[k]), 0], v * 3);
				UV.set([xs[k] / pxW, 1 - ys[k] / pxH], v * 2);
				C.set([cx, cy, 0], v * 3);
				D.set(dir, v * 3);
				DL[v] = g.delay / 1000;
				S[v] = g.seed;
				K.set(corners[k], v * 2);
			}
			const b = i * 4;
			I.set([b, b + 3, b + 1, b + 1, b + 3, b + 2], i * 6);
		});
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
		geo.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
		geo.setAttribute('aCenter', new THREE.BufferAttribute(C, 3));
		geo.setAttribute('aDir', new THREE.BufferAttribute(D, 3));
		geo.setAttribute('aDelay', new THREE.BufferAttribute(DL, 1));
		geo.setAttribute('aSeed', new THREE.BufferAttribute(S, 1));
		geo.setAttribute('aCorner', new THREE.BufferAttribute(K, 2));
		geo.setIndex(new THREE.BufferAttribute(I, 1));
		return { geo, unit };
	}

	/** 形と絵を片づける（素材は残す） */
	function clear() {
		mesh.geometry.dispose();
		mesh.geometry = new THREE.BufferGeometry();
		map.value = blank;
		tex?.dispose();
		tex = null;
		group.visible = false;
		active = false;
	}

	return {
		/** 起動のときに、仮の絵と仮の形で描き方を組んでおく（消える瞬間に、組み立てで止まらないように） */
		async prepare() {
			const one = dissolveGrid({ w: 1, h: 1, cell: 1, origin: { x: 0, y: 0 }, seed: 1, sweepMs: 0 });
			mesh.geometry = build(one, { pxW: 1, pxH: 1, scale: 0.001, origin: { x: 0, y: 0 }, seed: 1 }).geo;
			group.visible = true;
			try {
				await renderer.compileAsync(scene, camera);
			} finally {
				if (!active) clear();
			}
		},
		/**
		 * @param {{ canvas: HTMLCanvasElement, pxW: number, pxH: number, scale: number, position: THREE.Vector3, quaternion: THREE.Quaternion, origin: { x: number, y: number }, cell: number, glow: THREE.Color }} opts
		 *   cell は粒の一辺（帯の px）
		 */
		burst({ canvas, pxW, pxH, scale, position, quaternion, origin, cell, glow }) {
			// ほどけている間に次が来たら、前の粒はそこで終える
			if (active || tex) clear();
			const seed = (Math.random() * 2 ** 32) >>> 0;
			const grid = dissolveGrid({ w: pxW, h: pxH, cell, origin, seed, sweepMs: SWEEP_MS });
			const { geo, unit } = build(grid, { pxW, pxH, scale, origin, seed });
			mesh.geometry.dispose();
			mesh.geometry = geo;
			tex = new THREE.CanvasTexture(canvas);
			tex.colorSpace = THREE.NoColorSpace; // 画面の色のまま読み、そのまま書く
			tex.generateMipmaps = false;
			tex.minFilter = THREE.LinearFilter;
			map.value = tex;
			const c = { r: 0, g: 0, b: 0 };
			glow.getRGB(c, THREE.SRGBColorSpace);
			uGlow.value.set(c.r, c.g, c.b);
			// 霧の色：縁の色を白へ 6 割寄せたもの（夜は暖かい生成り、昼は淡い空色）
			uMist.value.set(c.r + (1 - c.r) * 0.6, c.g + (1 - c.g) * 0.6, c.b + (1 - c.b) * 0.6);
			uUnit.value = unit;
			group.position.copy(position);
			group.quaternion.copy(quaternion);
			group.visible = true;
			t = 0;
			uT.value = 0;
			active = true;
		},
		update(dtMs) {
			if (!active) return;
			t += Math.min(MAX_STEP_S, Math.max(0, dtMs) / 1000);
			uT.value = t;
			if (t >= DUR) clear();
		},
		/** 後処理を終えた絵の上に、色を消さずに重ねる。色の変換はこの 1 回だけ切る（後処理の最後と同じやり方） */
		renderOverlay() {
			if (!active) return;
			const { toneMapping, outputColorSpace, autoClearColor } = renderer;
			renderer.toneMapping = THREE.NoToneMapping;
			renderer.outputColorSpace = THREE.ColorManagement.workingColorSpace;
			renderer.autoClearColor = false;
			try {
				renderer.render(scene, camera);
			} finally {
				renderer.toneMapping = toneMapping;
				renderer.outputColorSpace = outputColorSpace;
				renderer.autoClearColor = autoClearColor;
			}
		},
		get active() { return active; },
	};
}
