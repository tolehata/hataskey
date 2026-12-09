/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// マスコット専用の椅子。火の手前・左に、ラウンジチェアと同じ作りの小さな椅子（張り地はセージ）を置き、
// 設定したマスコットの立ち絵を座らせる。立ち絵は 2D なので、カメラの方を向く板にして、座面より下を切り、
// ひざに掛けたニットのブランケットで切り口を隠す。板は景色の明かりで暗くなり、火の側の縁だけ火の色を受ける。
// 置いたとき：椅子が下から伸び、マスコットがふわっと座る。座ってしばらくは手を振る絵、そのあとはくつろぐ絵。
// 立ち絵の板・明かり・影・切り替えは seated-art.js（ハタキュと同じ作り）。

import * as THREE from 'three/webgpu';
import { Fn, uv, mix, step, clamp, color, sin } from 'three/tsl';
import { createSeatedArt } from './seated-art.js';
import { makeChair } from './chair.js';
import { MASCOT_SEAT, MASCOT_HEIGHT, mascotChairYaw } from '../logic/mascot.js';

const APPEAR_MS = 1100;
const WAVE_MS = 3600;
// 張り地（くすんだセージ）と、縁のパイピング（少し濃く）
const SAGE = { hex: '#6c8c83', sheen: '#d6efe6', pipe: '#4c675f', pipeSheen: '#b9dccf' };
// 座面の点（椅子の中、縮める前の寸法）。クッションの上、少し背の側。立ち絵はここから上が見える
const SEAT_LOCAL = new THREE.Vector3(0, 0.47, 0.07);

const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const seg = (t, a, b) => smooth((t - a) / (b - a));

/** ひざ掛けの生地：生成りのニット（縦の畝と編み目）、裾の近くに錆色の細い線が 2 本 */
function makeKnit() {
	const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.97, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#fff2df'), side: THREE.DoubleSide });
	m.colorNode = Fn(() => {
		const u = uv();
		const rib = sin(u.x.mul(150)).mul(0.5).add(0.5);
		const stitch = sin(u.y.mul(300).add(sin(u.x.mul(150)).mul(1.4))).mul(0.5).add(0.5);
		const base = color('#e4d9c6').mul(rib.mul(0.1).add(0.9)).mul(stitch.mul(0.05).add(0.95));
		const stripe = clamp(step(0.84, u.y).mul(step(u.y, 0.862)).add(step(0.895, u.y).mul(step(u.y, 0.905))), 0, 1);
		return mix(base, color('#9a4a2e').mul(rib.mul(0.1).add(0.9)), stripe.mul(0.9));
	})();
	return m;
}

/** ひざ掛けの形（椅子の中、縮める前の寸法）。おなかの所でふくらみ、ひざを越えて座の前へ垂れる。v は腰 0 → 裾 1 */
function lapBlanketGeometry() {
	const path = new THREE.CatmullRomCurve3([
		[0.075, 0.5], [0.035, 0.548], [-0.04, 0.535], [-0.18, 0.51], [-0.3, 0.488], [-0.356, 0.44], [-0.372, 0.35], [-0.368, 0.23], [-0.358, 0.12],
	].map(([z, y]) => new THREE.Vector3(0, y, z)), false, 'centripetal');
	const g = new THREE.PlaneGeometry(1, 1, 28, 48);
	const p = g.attributes.position;
	const at = new THREE.Vector3();
	for (let i = 0; i < p.count; i++) {
		const u = p.getX(i) + 0.5;
		const v = 0.5 - p.getY(i);
		path.getPointAt(v, at);
		const side = (u - 0.5) * 2;
		const hang = smooth((v - 0.45) / 0.55);
		const hw = 0.25 + 0.05 * hang;
		// ひざの上では左右の端が腿の外へ垂れ、垂れた所では端が少し後ろへ回る。垂れた所にゆるいひだ
		const droop = Math.abs(side) ** 3 * 0.055 * (1 - hang);
		const wrap = side * side * 0.03 * hang;
		const fold = Math.sin(u * Math.PI * 5.2 + v * 1.7) * 0.013 * hang;
		const lump = Math.sin(u * Math.PI * 3) * 0.006 * (1 - v);
		p.setXYZ(i, side * hw, at.y - droop + lump, at.z + fold + wrap);
	}
	g.computeVertexNormals();
	return g;
}

/**
 * @param {THREE.Scene} scene
 * @param {{ fireLight: THREE.PointLight }} opts
 */
export function createMascotChair(scene, { fireLight }) {
	const chair = makeChair({ fabric: SAGE });
	chair.group.position.set(MASCOT_SEAT.x, 0, MASCOT_SEAT.z);
	chair.group.rotation.y = mascotChairYaw();
	chair.group.scale.setScalar(MASCOT_SEAT.scale);
	chair.setGrow(0);
	const blanket = new THREE.Mesh(lapBlanketGeometry(), makeKnit());
	blanket.castShadow = true;
	blanket.receiveShadow = true;
	chair.body.add(blanket);
	scene.add(chair.group);

	// 座面の点（世界の座標）
	chair.group.updateMatrixWorld(true);
	const seatWorld = SEAT_LOCAL.clone().applyMatrix4(chair.group.matrixWorld);

	// 立ち絵（images[0]：手を振る絵、images[1]：くつろぐ絵。1 枚だけなら、その絵のまま）
	const art = createSeatedArt(scene, { seatWorld, fireLight, height: MASCOT_HEIGHT });
	let shown = false;
	let t = 0; // 0〜APPEAR_MS
	let waveLeft = 0;

	return {
		/** 押せる板（押すと手を振る） */
		get pickTargets() { return shown && art.ready ? [art.art] : []; },
		/** 椅子が伸び縮みしている（影を描き直す） */
		get moving() { return (shown && t < APPEAR_MS) || (!shown && t > 0); },
		get shown() { return shown; },
		/**
		 * 座らせる立ち絵。images[0] は手を振る絵、images[1] はくつろぐ絵（なければ 0 のまま）
		 * @param {(HTMLImageElement|HTMLCanvasElement|ImageBitmap)[]} images
		 */
		setArt(images) {
			art.setArt(images);
		},
		/** 座らせる・下ろす。instant は動きなしで（開いたときにもう座っている） */
		show(on, { instant = false } = {}) {
			if (on && !art.ready) return;
			if (on && !shown) {
				waveLeft = WAVE_MS;
				art.pose(0, { hop: false });
			}
			shown = on;
			if (instant) t = on ? APPEAR_MS : 0;
		},
		/** 手を振る（くつろぐ絵があるときだけ、しばらく手を振る絵に戻す） */
		wave() {
			if (!shown) return;
			waveLeft = WAVE_MS * 0.8;
			art.pose(0);
		},
		update(dtMs, ctx) {
			t = shown ? Math.min(APPEAR_MS, t + dtMs) : Math.max(0, t - dtMs);
			const k = t / APPEAR_MS;
			chair.setGrow(seg(k, 0, 0.6));
			// 手を振る絵 → くつろぐ絵
			if (waveLeft > 0) {
				waveLeft -= dtMs;
				if (waveLeft <= 0) art.pose(1);
			}
			art.update(dtMs, ctx, seg(k, 0.42, 1));
		},
		setQuality() {},
	};
}
