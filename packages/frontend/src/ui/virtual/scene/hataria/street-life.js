/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { createRng } from '../../logic/rng.js';
import { chassis, fleetColors, heights, tireRadius, vehicleFinish, wheelbases } from './street-cars.js';
import { span } from './light-field.js';
import { marketPlots } from './market-layout.js';
import { createStreetPeople } from './street-people.js';

const { sin, cos, PI } = Math;
const { smoothstep } = THREE.MathUtils;
const road = -70;
const remote = fleetColors.length;

// 路面上では左側通行。転回の手前で速度を落とし、同じ車間時間で進む。
// 往復でひと続きの周回にし、道路の端で車体が消えないようにする。
function routes(blocks) {
	const random = createRng(67318);
	const fleet = [];
	function route(x, z, angle, length, radius, speed, north = false) {
		const turnSpeed = 1.61 + 0.25 * radius;
		const ease = 1.83;
		const straight = (length + (speed - turnSpeed) * ease) / speed;
		const half = straight + PI * radius / turnSpeed;
		const route = { x, z, angle, length, radius, speed, north, turnSpeed, ease, straight, half,
			c: cos(angle), s: sin(angle) };
		const count = Math.max(2, Math.floor(2 * half / (speed > 8 ? 4.59 : 3.87)));
		// 2～3台の小さなまとまりと長めの空白を交互に入れる。転回に必要な車間は保つ。
		const gaps = Array.from({ length: count }, (_, i) => i % 3 === 1 ? 2.6 + random() : random() ** 2);
		const minGap = 2.54;
		const slack = (2 * half - count * minGap) / gaps.reduce((a, b) => a + b);
		const variants = [];
		let delay = random() * 2 * half;
		for (let i = 0; i < count; i++) {
			const recent = variants.slice(-4);
			const pool = fleetColors.map((_, k) => k).filter(k =>
				!recent.includes(k) && (i < count - 2 || k !== variants[0]));
			const variant = pool[Math.floor(pool.length * random())];
			variants.push(variant);
			const size = 0.937 + 0.076 * random();
			const paint = new THREE.Color(fleetColors[variant]).multiplyScalar(0.68 + 0.181 * (1 + cos(delay * 1.45)));
			fleet.push({ route, delay, variant, size, paint, wheelbase: size * wheelbases[variant] });
			delay += minGap + gaps[i] * slack;
		}
	}
	route(7.9, -115, 0, 145.8, 1.206, 5.16);
	route(-158, -115, 0, 148, 1.62, 7.28);
	route(0, -32.7, PI / 2, 72.1, 1.57, 6.71);
	route(0, -121.4, PI / 2, 131.9, 1.51, 7.98, true);
	route(153, -21.7, PI / 2, 82.44, 1.62, 6.92);

	// 外周の側道は高さマップを先に走査。水路・立体街路・ビルがかぶる区画を避ける。
	// 光源ごとの描画は増やさず、航空視点でも車列が読める長い道を残す。
	const { width, height, data } = blocks.image;
	const step = span / width;
	let nearby = null;
	const clear = (i, j) => {
		for (let k = -2; k <= 2; k++) if (data[4 * (i + (j + k) * width)] > 0) return false;
		return true;
	};
	for (let row = 0; row < 19 && fleet.length < 239; row++) {
		// 低画質の境界は道路単位で覚える。段階を替えても手前の車の軌道は同じ。
		if (nearby == null && fleet.length >= 142) nearby = fleet.length;
		const z = row % 2 ? 16 + 32 * Math.floor(row / 2) : -16 - 32 * Math.floor(row / 2);
		if (z < -252 || (z < -98 && z > -135)) continue;
		const j = Math.floor(z / step + height / 2);
		for (const [min, max] of [[-464, z < 60 ? -283 : -18], [z < 42 ? 184 : 21, 462]]) {
			let start = null;
			for (let i = Math.floor(min / step + width / 2); i <= Math.ceil(max / step + width / 2); i++) {
				const x = (i - width / 2) * step;
				if (x < max && clear(i, j)) {
					start ??= x;
				} else {
					if (start != null && x - start > 67) route(start + 5, z, 0, x - start - 10, 1.218, 9 + 3.42 * random());
					start = null;
				}
			}
		}
	}
	return { cars: fleet, nearby: nearby ?? fleet.length };
}

// 積分した速度曲線で直線と半円を繋ぐ。行きと帰りで同じ位置の張り出しを避ける。
function drive(car, time, model) {
	const route = car.route;
	const { ease, straight, turnSpeed, half, speed, length, radius } = route;
	const clock = (time + car.delay) % (2 * half);
	const sign = clock < half ? 1 : -1;
	const t = clock % half;
	const edge = Math.min(t, straight - t);
	const ramp = Math.max(0, Math.min(ease, edge));
	const end = turnSpeed * ramp + (speed - turnSpeed) * ramp * ramp / (2 * ease) + speed * Math.max(0, edge - ease);
	const turn = Math.max(0, t - straight) * turnSpeed / radius;
	const d = (t < straight / 2 ? end : length - end) + radius * sin(turn);
	const travel = sign > 0 ? d : length - d;
	const drift = time * 0.674 + car.delay;
	const blend = smoothstep(edge, 0, 2);
	const side = sign * (radius * cos(turn) + 0.043 * sin(drift) * blend);
	car.brake = smoothstep(t, straight - ease - 0.17, straight - ease * 0.8) * (1 - smoothstep(t, straight - 0.21, straight + 0.09));
	const lap = length + PI * radius;
	car.distance = Math.floor((time + car.delay) / half) * lap + (turn > 0 ? length + radius * turn : d);
	let x = route.x + route.c * travel + route.s * side;
	const z = route.z - route.s * travel + route.c * side;
	let yaw = route.angle + turn + (sign < 0 ? PI : 0) - 0.029 * cos(drift) * blend / speed;
	if (route.north) {
		const offset = v => 1.63 * smoothstep(v, -148, -138) * (1 - smoothstep(v, -129, -122)) +
			0.98 * smoothstep(v, -214, -204) * (1 - smoothstep(v, -188, -178));
		x -= offset(z);
		yaw += Math.atan(offset(z - 0.5) - offset(z + 0.5));
	}
	model.position.set(x, road, z);
	model.rotation.y = yaw;
	model.scale.set(car.wheelbase, car.size, car.size);
	return turnSpeed + (speed - turnSpeed) * ramp / ease;
}

function instances(parent, geometry, material, count, name) {
	const mesh = new THREE.InstancedMesh(geometry, material, count);
	mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
	mesh.frustumCulled = false;
	mesh.name = 'HATARIA / ' + name;
	mesh.visible = false;
	mesh.count = 0;
	parent.add(mesh);
	return mesh;
}

function upload(mesh) {
	mesh.visible = mesh.count > 0;
	if (!mesh.visible) return;
	mesh.instanceMatrix.needsUpdate = true;
	if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function put(mesh, model) {
	model.updateMatrix();
	mesh.setMatrixAt(mesh.count++, model.matrix);
}

// 交差する投光の裾は加算で重ねる。路面の目地と濡れた部分が透ける柔らかい反射。
function reflections(parent, size) {
	const pixels = new Uint8Array(64 * 64 * 4);
	for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) {
		const r = ((i - 31.5) ** 2 + (j - 31.5) ** 2) / 1024;
		const a = Math.max(0, Math.exp(-4.95 * r) - 0.008);
		pixels.set([255, 255, 255, Math.round(a * 255)], 4 * (i + 64 * j));
	}
	const map = new THREE.DataTexture(pixels, 64, 64);
	map.minFilter = map.magFilter = THREE.LinearFilter;
	map.needsUpdate = true;
	const base = { transparent: true, depthWrite: false, fog: false, map };
	const dark = new THREE.MeshBasicMaterial({ ...base, color: 0x090b14, opacity: 0.79 });
	const light = new THREE.MeshBasicMaterial({ ...base, blending: THREE.AdditiveBlending });
	dark.addEventListener('dispose', () => map.dispose());
	const plane = () => new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
	const shadows = instances(parent, plane(), dark, size + 210, 'road contact');
	const glows = instances(parent, plane(), light, size * 4, 'headlamp reflections');
	const patch = new THREE.Object3D(), color = new THREE.Color();
	const front = new THREE.Color(0xbbddff), back = new THREE.Color(0xff2e10);
	glows.setColorAt(0, front);
	glows.instanceColor.setUsage(THREE.DynamicDrawUsage);
	function shadow(x, y, z, yaw, length, width) {
		patch.position.set(x, y + 0.012, z);
		patch.rotation.y = yaw;
		patch.scale.set(length, 1, width);
		put(shadows, patch);
	}
	function headlights(model, speed, d, night, brake) {
		const { x, y, z } = model.position;
		const yaw = model.rotation.y;
		const dx = cos(yaw), dz = -sin(yaw);
		const size = model.scale.x;
		const horizon = smoothstep(d, 55, 390);
		const wet = smoothstep(speed, 1.9, 6.42);
		const gain = night * (1 - smoothstep(d, 550, 1440));
		if (d < 92) shadow(x, y, z, yaw, 5.78 * size, 3.36 * model.scale.z);
		if (gain < 0.009) return;
		const beam = (u, v, h, length, width, hue, power) => {
			patch.position.set(x + u * dx - v * dz, y + h, z + u * dz + v * dx);
			patch.rotation.y = yaw;
			patch.scale.set(length, 1, width);
			glows.setColorAt(glows.count, color.copy(hue).multiplyScalar(power * gain));
			put(glows, patch);
		};
		const stretch = 1.74 + wet * 3.64;
		if (d < 66) {
			for (const side of [-1, 1]) {
				beam(1.38 * size + 0.35 * stretch, side * 0.54, 0.024, stretch * 1.72, 1.29 + wet * 1.48, front, 0.371);
				beam(-1.86 * size, side * 0.53, 0.024, 2.71, 1.04, back, 0.291 + brake * 0.627);
			}
		} else {
			beam(2.82, 0, 0.046 + 0.27 * horizon, 8.42 + 4.8 * horizon, 3.11 + 2.19 * horizon, front, 0.49 + 1.58 * horizon);
			beam(-2.74, 0, 0.046 + 0.28 * horizon, 5.78 + 6.9 * horizon, 2.79 + 1.57 * horizon, back, 0.51 + 1.82 * horizon);
		}
	}
	return {
		begin() {
			shadows.count = glows.count = 0;
		},
		shadow, headlights,
		end() {
			upload(shadows);
			upload(glows);
		},
	};
}

export function createStreetLife(parent, _mat, u, quality) {
	const root = new THREE.Group();
	root.name = 'HATARIA / street life';
	parent.add(root);
	const { cars, nearby } = routes(u.blocks);
	const people = createStreetPeople(root, quality);
	const cafes = [];
	for (const { type, x, z, i, side } of marketPlots()) {
		if (type === 'cafe') cafes.push(new THREE.Vector3(x + (i % 2 ? -2.76 : 2.68), road + 1.1, z - 3.37 * side));
	}
	const tire = { x: 0, y: road + 0.24, z: 0, speed: 0, yaw: 0 };
	const life = { cafe: null, passer: null, tire: null };
	const fx = reflections(root, cars.length);
	const material = vehicleFinish(u);
	const bodies = Array.from({ length: remote + 1 }, (_, k) => {
		const count = k === remote ? cars.length : cars.filter(c => c.variant === k).length;
		return instances(root, chassis(k, count), material, count, k === remote ? 'city traffic' : 'electric car ' + k);
	});
	// 庭園から見下ろしたときに先に使う遠景車と歩行者を優先する。
	u.tourMeshes?.push(bodies[remote], ...root.children.filter(mesh => mesh !== bodies[remote]));
	const model = new THREE.Object3D();
	const sight = new THREE.Frustum(), matrix = new THREE.Matrix4();
	const bounds = new THREE.Sphere(new THREE.Vector3(), 6.4);
	return (camera, time) => {
		// 庭園では建物の下に隠れる。時刻から姿勢を直接求め、戻ったときにも運行を続ける。
		root.visible = u.touring.value > 0;
		if (!root.visible) return;
		sight.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
		fx.begin();
		for (const body of bodies) body.count = 0;
		// 背後へ抜けた直後も音は続く。見える車の選別より先に、近い車輪の位置を一つだけ記録する。
		life.tire = null;
		let range = 21 ** 2;
		const atStreet = Math.abs(camera.position.y - tire.y) < 21;
		const count = quality.pixelRatio < 0.7 ? nearby : cars.length;
		for (let i = 0; i < count; i++) {
			const car = cars[i];
			const speed = drive(car, time, model);
			if (atStreet) {
				const d = camera.position.distanceToSquared(model.position);
				if (d < range) {
					range = d;
					tire.x = model.position.x;
					tire.z = model.position.z;
					tire.yaw = model.rotation.y;
					tire.speed = speed;
					life.tire = tire;
				}
			}
			bounds.center.copy(model.position);
			if (!sight.intersectsSphere(bounds)) continue;
			const d = camera.position.distanceTo(model.position);
			const detailed = d < 49 * quality.pixelRatio;
			const body = bodies[detailed ? car.variant : remote];
			if (!detailed) model.scale.y *= heights[car.variant] / heights[remote];
			const { aPaint, aWheel } = body.geometry.attributes;
			const angle = detailed ? car.distance / (tireRadius * car.size) : 0;
			aPaint.setXYZW(body.count, car.paint.r, car.paint.g, car.paint.b, car.brake);
			aWheel.setXY(body.count, cos(angle), -sin(angle));
			put(body, model);
			fx.headlights(model, speed, d, u.lights.value, car.brake);
		}
		for (const body of bodies) {
			upload(body);
			if (body.visible) {
				body.geometry.attributes.aPaint.needsUpdate = true;
				body.geometry.attributes.aWheel.needsUpdate = true;
			}
		}
		life.passer = people(camera, sight, time, u.day.value, fx.shadow);
		life.cafe = null;
		let nearest = 15 ** 2;
		for (const seat of cafes) {
			const d = camera.position.distanceToSquared(seat);
			if (d < nearest) {
				nearest = d;
				life.cafe = seat;
			}
		}
		fx.end();
		return life;
	};
}
