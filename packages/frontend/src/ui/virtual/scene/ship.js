/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 観光船。水平線の少し手前（SHIP_LANE.z = −1150。対岸の護岸より 175 m ほど手前で、手すりの棒に隠れない高さに見える距離）を、灯りをともして 40〜90 秒で横切る。
// 遠いので、箱を組み合わせた形と、窓の灯りの模様だけで見せる。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec3, float, mix, step, fract, positionWorld, positionLocal, hash, floor, uv, length, clamp, smoothstep, time, sin, pow, color, abs } from 'three/tsl';
import { setColor } from './sky.js';
import { SEA_Y, SHIP_LANE } from '../logic/city-plan.js';

const Z = SHIP_LANE.z;
const SPAN = SHIP_LANE.span;

export function createShip(scene) {
	const uAmbient = uniform(new THREE.Color());
	const uHorizon = uniform(new THREE.Color());
	const uLightI = uniform(0.3);
	const uLamps = uniform(1);
	const uFade = uniform(0);

	const group = new THREE.Group();
	group.name = 'ship';
	group.scale.setScalar(1.25);
	group.visible = false;
	scene.add(group);

	// 遠くの物の色：空の明るさで照らし、地平線の色に少しかすませる
	const shade = base => Fn(() => mix(color(base).mul(uAmbient).mul(uLightI.mul(0.9).add(0.18)), uHorizon, 0.3))();

	// 船体（上から見た形を押し出す）
	const hullShape = new THREE.Shape();
	hullShape.moveTo(-55, -8.5);
	hullShape.lineTo(38, -8.5);
	hullShape.quadraticCurveTo(52, -6, 58, 0);
	hullShape.quadraticCurveTo(52, 6, 38, 8.5);
	hullShape.lineTo(-55, 8.5);
	hullShape.lineTo(-55, -8.5);
	const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 9, bevelEnabled: false });
	hullGeo.rotateX(-Math.PI / 2);
	const hullMat = new THREE.MeshBasicNodeMaterial();
	hullMat.colorNode = Fn(() => {
		const stripe = step(7.2, positionLocal.y).mul(step(positionLocal.y, 8.0));
		return mix(shade('#1b2540'), shade('#c8ccd2'), stripe);
	})();
	group.add(new THREE.Mesh(hullGeo, hullMat));

	// 上の甲板（白）。窓の灯りの列は模様で描く
	const deckMat = new THREE.MeshBasicNodeMaterial();
	deckMat.colorNode = Fn(() => {
		const p = positionWorld;
		const row = fract(p.y.sub(SEA_Y).div(2.0));
		const band = step(0.35, row).mul(step(row, 0.75));
		const col = fract(p.x.div(2.4));
		const win = band.mul(step(0.18, col)).mul(step(col, 0.82));
		const cellLit = step(0.25, hash(floor(positionLocal.x.div(2.4)).add(floor(positionLocal.y.div(2.0)).mul(57)).add(1000)));
		const lamp = win.mul(cellLit).mul(uLamps);
		const dayWin = win.mul(float(1).sub(uLamps)).mul(0.45);
		const body = shade('#e9e6df').mul(float(1).sub(dayWin));
		return body.add(color('#ffcf86').mul(lamp).mul(1.7));
	})();
	const decks = [
		[78, 4, 15, -6, 9],
		[64, 4, 13.5, -8, 13],
		[46, 3.6, 12, -10, 17],
		[14, 3.2, 10, 14, 17],
	];
	for (const [w, h, d, x, y] of decks) {
		const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), deckMat);
		m.position.set(x, y + h / 2, 0);
		group.add(m);
	}
	// 煙突
	const funnelMat = new THREE.MeshBasicNodeMaterial();
	funnelMat.colorNode = Fn(() => mix(shade('#e9e6df'), shade('#b23a2a'), step(25.5, positionLocal.y.add(25))))();
	const funnel = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 8, 12), funnelMat);
	funnel.position.set(-22, 24.5, 0);
	group.add(funnel);

	// 航海灯・甲板の電球（夜だけ目立つ小さな光）
	const lightMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	const lightColor = uniform(new THREE.Color(1, 0.85, 0.6));
	lightMat.colorNode = lightColor;
	lightMat.opacityNode = Fn(() => {
		const d = length(uv().sub(0.5)).mul(2);
		return pow(clamp(float(1).sub(d), 0, 1), 2).mul(uLamps.mul(0.85).add(0.15)).mul(uFade);
	})();
	const bulbs = [];
	for (let i = 0; i <= 14; i++) {
		const t = i / 14;
		const s = new THREE.Sprite(lightMat);
		s.position.set(-50 + t * 100, 21 + Math.sin(t * Math.PI) * 9, 0);
		s.scale.setScalar(3.2);
		group.add(s);
		bulbs.push(s);
	}
	for (const [c, z] of [['#ff3b2e', -6], ['#38ff7a', 6]]) {
		const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
		m.colorNode = color(c);
		m.opacityNode = Fn(() => clamp(float(1).sub(length(uv().sub(0.5)).mul(2)), 0, 1).mul(uFade))();
		const s = new THREE.Sprite(m);
		s.position.set(16, 21, z);
		s.scale.setScalar(3.2);
		group.add(s);
	}

	// 船の後ろの白い航跡
	const wakeMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
	wakeMat.colorNode = vec3(0.92, 0.95, 1.0).mul(uLightI.mul(0.7).add(0.3));
	wakeMat.opacityNode = Fn(() => {
		const u = uv();
		const along = u.x;
		const across = abs(u.y.sub(0.5)).mul(2);
		const spread = mix(0.25, 1.0, along);
		const foam = sin(along.mul(60).sub(time.mul(3))).mul(0.25).add(0.75);
		return smoothstep(spread, spread.mul(0.3), across).mul(pow(float(1).sub(along), 1.5)).mul(foam).mul(0.45).mul(uFade);
	})();
	const wakeGeo = new THREE.PlaneGeometry(260, 34);
	wakeGeo.rotateX(-Math.PI / 2);
	// uv.x=0 を船尾に、x を負の向きへ伸ばす
	wakeGeo.scale(-1, 1, 1);
	wakeGeo.translate(-55 - 130, 0.3, 0);
	const wake = new THREE.Mesh(wakeGeo, wakeMat);
	wake.renderOrder = -4;
	group.add(wake);

	let active = false;
	let dir = 1;
	let progress = 0;
	let duration = 60000;
	let t = 0;

	return {
		get active() { return active; },
		/** 船の今の横の位置（−1300〜1300。音の左右に使う） */
		get x() { return group.position.x; },
		/** 横切る進み（0〜1）。動いていないときは 0 */
		get progress() { return active ? progress : 0; },
		start(fromLeft) {
			dir = fromLeft ? 1 : -1;
			progress = 0;
			duration = 40000 + Math.random() * 50000;
			active = true;
			group.visible = true;
			group.rotation.y = fromLeft ? 0 : Math.PI;
		},
		update(dtMs, ctx) {
			const s = ctx.sky;
			setColor(uAmbient, s.ambient);
			setColor(uHorizon, s.skyHorizon);
			uLightI.value = s.ambientIntensity;
			uLamps.value = Math.min(1, 0.15 + s.cityLights);
			if (!active) return;
			t += dtMs;
			progress += dtMs / duration;
			// 出入りは画面の外なので、淡く消し入れするだけでよい
			uFade.value = Math.min(1, progress * 8, (1 - progress) * 8);
			group.position.set(-dir * SPAN + dir * 2 * SPAN * progress, SEA_Y, Z);
			group.rotation.x = Math.sin(t / 2600) * 0.006;
			if (progress >= 1) {
				active = false;
				group.visible = false;
			}
		},
		setQuality() {},
	};
}
