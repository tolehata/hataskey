/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// カモメ。羽ばたいて飛んできて、1羽は手すりの上にとまり、20〜60 秒いて飛び去る。押すとすぐ飛び立つ。

import * as THREE from 'three/webgpu';
import { Fn, uv, mix, step, color } from 'three/tsl';

const MAX_GULLS = 3;
const RAIL = { y: 1.12, z: -2.2 };
const rand = (a, b) => a + Math.random() * (b - a);

function buildGull(mats) {
	const g = new THREE.Group();
	const body = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mats.white);
	body.scale.set(0.075, 0.075, 0.2);
	g.add(body);
	const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), mats.white);
	head.position.set(0, 0.06, 0.18);
	g.add(head);
	const beak = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 6), mats.beak);
	beak.rotation.x = Math.PI / 2;
	beak.position.set(0, 0.05, 0.25);
	head.add(beak);
	beak.position.set(0, -0.01, 0.07);
	const tail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.1), mats.grey);
	tail.position.set(0, 0.01, -0.22);
	g.add(tail);
	const legs = new THREE.Group();
	for (const x of [-0.025, 0.025]) {
		const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 4), mats.beak);
		leg.position.set(x, -0.1, 0.0);
		legs.add(leg);
	}
	g.add(legs);
	// 翼：内側の縁を軸にして、外へ伸ばす
	const wingGeo = new THREE.PlaneGeometry(0.55, 0.15);
	wingGeo.rotateX(-Math.PI / 2);
	wingGeo.translate(0.275, 0, 0);
	const wings = [];
	for (const side of [1, -1]) {
		const pivot = new THREE.Group();
		pivot.position.set(0.05 * side, 0.03, 0.02);
		const w = new THREE.Mesh(wingGeo, mats.wing);
		w.scale.x = side;
		pivot.add(w);
		g.add(pivot);
		wings.push({ pivot, side, mesh: w });
	}
	const pick = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), mats.white);
	pick.visible = false;
	g.add(pick);
	g.visible = false;
	return { group: g, wings, legs, head, pick };
}

export function createGulls(scene) {
	const mats = {
		white: new THREE.MeshStandardNodeMaterial({ color: '#f4f3ef', roughness: 0.8 }),
		grey: new THREE.MeshStandardNodeMaterial({ color: '#8f99a3', roughness: 0.8 }),
		beak: new THREE.MeshStandardNodeMaterial({ color: '#e8b13a', roughness: 0.6 }),
		wing: new THREE.MeshStandardNodeMaterial({ roughness: 0.8, side: THREE.DoubleSide }),
	};
	// 翼の先は黒、根元は灰色
	mats.wing.colorNode = Fn(() => mix(color('#9aa4ad'), color('#1e1f22'), step(0.8, uv().x)))();

	const gulls = Array.from({ length: MAX_GULLS }, () => {
		const parts = buildGull(mats);
		scene.add(parts.group);
		return { ...parts, state: 'idle', curve: null, t: 0, duration: 1, stay: 0, clock: Math.random() * 10, perchYaw: 0 };
	});

	const tangent = new THREE.Vector3();
	const look = new THREE.Vector3();

	function fly(gull, points, duration, nextState) {
		gull.curve = new THREE.CubicBezierCurve3(...points);
		gull.t = 0;
		gull.duration = duration;
		gull.state = nextState;
		gull.group.visible = true;
		gull.legs.visible = false;
	}

	// 来た・とまった・飛び立ったことを音の側に知らせる口（x は景色の横の位置）
	let onEvent = null;

	function leave(gull) {
		const p = gull.group.position.clone();
		const side = Math.random() < 0.5 ? -1 : 1;
		fly(gull, [p, new THREE.Vector3(p.x + side * 0.6, p.y + 0.9, p.z - 1.4), new THREE.Vector3(p.x + side * 6, 4, -12), new THREE.Vector3(side * 34, rand(8, 12), -32)], 8000, 'leaving');
		onEvent?.('leave', side * 34);
	}

	return {
		/** fn(event, x)。event は 'arrive'（群れが来た。来る側の始めの x）・'perch'（とまった。手すりの x）・'leave'（とまっていた鳥が飛び立った。去る側の x） */
		set onEvent(fn) { onEvent = fn; },
		/** 押せる範囲（とまっているカモメにだけ当たる） */
		get pickTargets() {
			return gulls.filter(g => g.state === 'perched').map(g => g.pick);
		},
		get perched() {
			return gulls.some(g => g.state === 'perched' || g.state === 'landing');
		},
		arrive(count) {
			const free = gulls.filter(g => g.state === 'idle');
			const canLand = !gulls.some(g => g.state === 'perched' || g.state === 'landing');
			const n = Math.min(count, free.length);
			let firstX = null;
			for (let i = 0; i < n; i++) {
				const g = free[i];
				const side = Math.random() < 0.5 ? -1 : 1;
				const start = new THREE.Vector3(side * rand(26, 34), rand(6, 12), rand(-35, -18));
				firstX ??= start.x;
				if (i === 0 && canLand) {
					const sign = Math.random() < 0.5 ? -1 : 1;
					const x = sign * rand(0.9, 3.4);
					const perch = new THREE.Vector3(x, RAIL.y, RAIL.z);
					fly(g, [start, new THREE.Vector3(side * 12, 6, -14), new THREE.Vector3(x + side * 1.6, 2.3, -4.6), perch], rand(7000, 9000), 'landing');
					g.stay = rand(20000, 60000);
					g.perchYaw = (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2 + rand(-0.5, 0.5);
				} else {
					const end = new THREE.Vector3(-side * rand(28, 36), rand(7, 12), rand(-34, -22));
					fly(g, [start, new THREE.Vector3(side * 10, rand(3, 6), rand(-10, -6)), new THREE.Vector3(-side * 6, rand(3.5, 6), rand(-9, -6)), end], rand(9000, 12000), 'passing');
				}
			}
			if (firstX != null) onEvent?.('arrive', firstX);
		},
		scare() {
			for (const g of gulls) if (g.state === 'perched') leave(g);
		},
		update(dtMs) {
			for (const g of gulls) {
				if (g.state === 'idle') continue;
				g.clock += dtMs / 1000;
				if (g.state === 'perched') {
					g.stay -= dtMs;
					// 首をときどき振り、体をわずかに上下させる
					g.head.rotation.y = Math.sin(g.clock * 0.7) > 0.6 ? 0.6 : Math.sin(g.clock * 0.7) < -0.7 ? -0.5 : 0;
					g.group.position.y = RAIL.y + 0.1 + Math.abs(Math.sin(g.clock * 0.9)) * 0.004;
					for (const w of g.wings) {
						w.pivot.rotation.set(0, w.side * 1.35, -w.side * 0.25);
						w.mesh.scale.set(w.side * 0.6, 1, 1);
					}
					if (g.stay <= 0) leave(g);
					continue;
				}
				g.t = Math.min(1, g.t + dtMs / g.duration);
				// 着地の前はゆっくりになる
				const u = g.state === 'landing' ? 1 - (1 - g.t) * (1 - g.t) : g.t;
				g.curve.getPoint(u, g.group.position);
				if (g.state === 'landing') g.group.position.y += 0.1 * u;
				g.curve.getTangent(Math.min(0.999, u), tangent);
				const landingEnd = g.state === 'landing' && g.t > 0.88;
				if (!landingEnd) {
					look.copy(g.group.position).add(tangent);
					g.group.lookAt(look);
					g.group.rotateZ(-tangent.x * 0.4);
				}
				// 羽ばたき：ときどき滑空し、着地の直前は翼を大きく広げてゆっくり打つ
				const glide = Math.sin(g.clock * 0.8) > 0.35 && g.state !== 'leaving';
				const speed = landingEnd ? 1.6 : 3.4;
				const amp = landingEnd ? 0.9 : glide ? 0.08 : 0.7;
				const flap = Math.sin(g.clock * Math.PI * 2 * speed) * amp + (glide ? 0.12 : 0);
				for (const w of g.wings) {
					w.pivot.rotation.set(0, 0, w.side * flap);
					w.mesh.scale.set(w.side, 1, 1);
				}
				if (g.t >= 1) {
					if (g.state === 'landing') {
						g.state = 'perched';
						g.legs.visible = true;
						g.group.rotation.set(0, g.perchYaw, 0);
						onEvent?.('perch', g.group.position.x);
					} else {
						g.state = 'idle';
						g.group.visible = false;
					}
				}
			}
		},
		setQuality() {},
	};
}
