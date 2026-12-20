/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 庭園だけで完結する動物、住民、整備機。実際の在室者・座席・当たり判定には参加しない。
// 魚と蛍はそれぞれ一つの描画。通路の小さな人物や動物は同じ形の部品をまとめて送る。
import * as THREE from 'three/webgpu';
import { float, instanceIndex, length, positionLocal, pow, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { promenadeCast } from './walk.js';
import { gardenVisit, promenadeAt } from './promenade.js';
import { createRng } from '../../logic/rng.js';
import { fishImpulse, lifeAt } from '../../logic/hataria-life.ts';

const TAU = Math.PI * 2;
const ground = 0.08;
const { sin: s, cos: c } = Math;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoothstep01 = x => THREE.MathUtils.smoothstep(x, 0, 1);

// 頭から尾柄へ。各断面は [前後, 半幅, 上下半径, 中心の高さ]。前が +X、背が +Y。
function carpGeometry() {
	const rings = [
		[0.143, 0.004, 0.006, -0.006], [0.131, 0.017, 0.015, -0.003],
		[0.107, 0.026, 0.025, 0.001], [0.076, 0.031, 0.034, 0.003],
		[0.038, 0.034, 0.04, 0.004], [-0.007, 0.029, 0.036, 0.004],
		[-0.047, 0.022, 0.028, 0.003], [-0.092, 0.012, 0.017, 0.002],
		[-0.123, 0.006, 0.011, 0], [-0.133, 0.003, 0.009, 0],
	];
	const points = [], colors = [], indices = [];
	const shade = new THREE.Color();
	function vertex(x, y, z, tint, light = 1) {
		points.push(x, y, z);
		shade.setHex(tint).multiplyScalar(light);
		colors.push(shade.r, shade.g, shade.b);
		return points.length / 3 - 1;
	}
	const n = 14;
	for (let i = 0; i < rings.length; i++) {
		const [x, width, height, y] = rings[i];
		for (let j = 0; j < n; j++) {
			const a = TAU * j / n;
			const patch = (i === 1 || i === 2) && c(a) > 0.38 || (i === 4 || i === 5) && c(a) + s(a) * 0.46 > 0.34 || i === 7 && c(a) - s(a) > 0.55;
			const tint = patch ? 0xe87332 : (i === 5 && j === 12 || i === 6 && j === 11) ? 0x374044 : 0xf3eee0;
			vertex(x, y + height * c(a), width * s(a), tint, 0.66 + 0.33 * c(a));
			if (!i) continue;
			const a0 = (i - 1) * n + j, a1 = (i - 1) * n + (j + 1) % n;
			indices.push(a0, a0 + n, a1, a1, a0 + n, a1 + n);
		}
	}
	function fin(origin, edges, tint) {
		const p = vertex(...origin, tint);
		for (const edge of edges) {
			const q = vertex(...edge, tint, 0.8);
			if (q > p + 1) indices.push(p, q - 1, q);
		}
	}
	fin([-0.12, 0, 0], [[-0.13, 0.012, 0], [-0.185, 0.04, 0], [-0.177, 0.019, 0], [-0.16, 0, 0], [-0.177, -0.022, 0], [-0.18, -0.03, 0], [-0.131, -0.01, 0]], 0xe2c598);
	fin([0.04, 0.041, 0], [[0.004, 0.054, 0], [-0.071, 0.033, 0], [-0.078, 0.021, 0], [0, 0.025, 0]], 0xb28c63);
	for (const side of [-1, 1]) {
		fin([0.076, -0.008, 0.025 * side], [[0.035, -0.012, 0.063 * side], [0.021, -0.013, 0.06 * side], [0.01, -0.023, 0.016 * side]], 0xf1c082);
		fin([0.107, 0.01, 0.025 * side], [[0.101, 0.01, 0.025 * side], [0.107, 0.015, 0.022 * side], [0.112, 0.01, 0.024 * side], [0.107, 0.005, 0.027 * side], [0.101, 0.01, 0.025 * side]], 0x191a1b);
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
	geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	geo.setIndex(indices);
	geo.computeVertexNormals();
	return geo;
}

function createFish(batch, rng, count, calm) {
	const t = uniform(0);
	const mat = new THREE.MeshBasicNodeMaterial({ vertexColors: true, side: THREE.DoubleSide });
	const swing = uniform(calm ? 0.022 : 0.072);
	const bend = smoothstep(-0.025, 0.25, positionLocal.x.negate());
	const wave = sin(t.add(float(instanceIndex).mul(1.82)).add(positionLocal.x.mul(15)));
	mat.positionNode = positionLocal.add(vec3(0, 0, wave.mul(bend).mul(swing)));
	const mesh = batch('carp', carpGeometry(), mat, count);
	const obj = new THREE.Object3D();
	const fish = Array.from({ length: count }, (_, i) => {
		mesh.setColorAt(i, new THREE.Color([0xffffff, 0xffcc83, 0x96bacc, 0xf7f5e5][i % 4]));
		return {
			phase: i * 2.4, speed: (i % 3 === 0 ? -1 : 1) * (0.1 + rng() * 0.08),
			size: 0.59 + rng() * 0.54, radius: 0.44 + rng() * 0.36,
			u: 0, v: 0, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, placed: false,
		};
	});
	return {
		update(dt, time, layout, day, density, reduced) {
			calm = reduced;
			swing.value = calm ? 0.022 : 0.072;
			t.value = time * 6.4;
			mesh.count = 4 + Math.round((count - 4) * density);
			mat.color.setRGB(0.58 + 0.35 * day, 0.76 + 0.18 * day, 0.84 + 0.14 * day);
			const { rx, rz, cz } = layout;
			for (let i = 0; i < mesh.count; i++) {
				const p = fish[i];
				const a = p.phase + time * p.speed;
				const x = rx * p.radius * c(a);
				const z = rz * p.radius * s(a) * (0.82 + 0.18 * s(a * 1.8 + p.phase));
				// 乱れを速度に加え、ゆっくり元の群れに戻す。池の縁では接線方向を残す。
				const decay = Math.exp(-dt * 2.3);
				p.u = (p.u + p.vx * dt) * Math.exp(-dt * 0.48);
				p.v = (p.v + p.vz * dt) * Math.exp(-dt * 0.48);
				p.vx *= decay;
				p.vz *= decay;
				const edge = Math.max(1, Math.hypot((x + p.u) / rx, (z + p.v) / rz) / 0.84);
				const nextX = (x + p.u) / edge, nextZ = cz + (z + p.v) / edge;
				if (!p.placed) p.yaw = Math.atan2(-rz * c(a) * p.speed, -rx * s(a) * p.speed);
				else if (Math.abs(nextX - p.x) + Math.abs(nextZ - p.z) > 0.00001) {
					const delta = Math.atan2(p.z - nextZ, nextX - p.x) - p.yaw;
					p.yaw += Math.atan2(s(delta), c(delta)) * (1 - Math.exp(-dt * 6));
				}
				p.placed = true;
				p.x = nextX;
				p.z = nextZ;
				obj.position.set(nextX, -0.225 + 0.093 * s(a * 2.7 + p.phase * 4), nextZ);
				obj.rotation.set(0, p.yaw + 0.035 * s(t.value + 1.82 * i), 0.034 * c(a * 2.7), 'YXZ');
				obj.scale.setScalar(p.size);
				obj.updateMatrix();
				mesh.setMatrixAt(i, obj.matrix);
			}
			mesh.instanceMatrix.needsUpdate = true;
		},
		disturb(x, z) {
			for (let i = 0; i < mesh.count; i++) {
				const p = fish[i];
				if (!p.placed) continue;
				const dx = p.x - x, dz = p.z - z;
				const impulse = fishImpulse(dx, dz) * (calm ? 0.45 : 1.6);
				if (!impulse) continue;
				const bearing = dx || dz ? Math.atan2(dz, dx) : -p.yaw;
				p.vx = clamp(p.vx + impulse * c(bearing), -1.6, 1.6);
				p.vz = clamp(p.vz + impulse * s(bearing), -1.6, 1.6);
			}
		},
	};
}

// 水辺と植栽の間を行き交う蛍。中心の小さな黄緑色と、その周りの淡い光を一緒に描く。
function createFireflies(root, count) {
	const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	const t = uniform(0), gain = uniform(0), bank = uniform(2.8), origin = uniform(-1.85);
	const i = float(instanceIndex);
	const phase = i.mul(5.187);
	const a = i.mul(2.4).add(t.mul(0.17));
	const pulse = pow(sin(t.mul(1.95).add(phase)).mul(0.5).add(0.5), 4);
	mat.positionNode = vec3(
		sin(a).mul(bank.add(0.7)).add(sin(t.mul(0.8).add(phase)).mul(0.28)),
		sin(t.mul(0.38).add(phase)).mul(0.44).add(0.72).add(sin(a.mul(3.4)).mul(0.16)),
		origin.add(sin(a.add(1.57)).mul(2.6)).add(sin(phase).mul(0.55)),
	);
	mat.scaleNode = pulse.mul(0.042).add(0.052);
	const r = length(uv().sub(0.5)).mul(2);
	mat.colorNode = vec3(1.25, 1.32, 0.58);
	mat.opacityNode = float(1).sub(smoothstep(0, 0.16, r)).add(pow(float(1).sub(r).max(0), 3).mul(0.38)).mul(pulse).mul(gain);
	const lights = new THREE.Sprite(mat);
	lights.count = count;
	lights.name = 'fireflies';
	lights.frustumCulled = false;
	root.add(lights);
	return {
		update(time, layout, brightness, density) {
			t.value = time;
			bank.value = layout.rx;
			origin.value = layout.cz;
			gain.value = brightness;
			lights.count = Math.round(count * density);
			// 6秒の天候切替で光量が1%を下回ったら、昼の透明な粒は描画しない。
			lights.visible = lights.count > 0 && brightness >= 0.01;
		},
		dispose() {
			mat.dispose();
		},
	};
}

// 同じメッシュのまま部品を絶対位置へ置く。x は向いている方向、z は左右、y は地面からの高さ。
function createBodies(batch) {
	const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.84, side: THREE.DoubleSide });
	const bodies = batch('garden-life', new THREE.SphereGeometry(1, 10, 7), material, 300);
	const tint = new THREE.Color(), obj = new THREE.Object3D();
	let cx = 0, cy = 0, cz = 0, yaw = 0, right = 1, front = 0, size = 1;

	function pose(x, y, z, heading, scale = 1) {
		cx = x;
		cy = y;
		cz = z;
		yaw = heading;
		size = scale;
		right = c(heading) * size;
		front = s(heading) * size;
	}
	function part(color, x, y, z, w, h, d, tilt = 0, roll = 0, group = bodies) {
		obj.position.set(cx + x * right + z * front, cy + y * size, cz + z * right - x * front);
		obj.rotation.set(roll, yaw, tilt, 'YZX');
		obj.scale.set(w * size, h * size, d * size);
		obj.updateMatrix();
		group.setMatrixAt(group.count, obj.matrix);
		group.setColorAt(group.count++, tint.setHex(color));
	}
	function limb(color, x0, y0, x1, y1, z, radius, depth = radius) {
		const dx = x1 - x0, dy = y1 - y0;
		part(color, (x0 + x1) / 2, (y0 + y1) / 2, z, radius, Math.hypot(dx, dy) * 0.5 + radius * 0.65, depth, Math.atan2(-dx, dy));
	}

	function resting(time, squirrel) {
		const coat = squirrel ? 0x7f4726 : 0xb0906d;
		const breath = 0.006 * s(time * (squirrel ? 5.3 : 2.35));
		const y = squirrel ? 0.24 : 0.123;
		part(coat, -0.04, 0.105, 0, 0.226, 0.104 + breath, 0.145, squirrel ? 0.41 : 0);
		part(coat, 0.136, y + breath, 0, 0.096, 0.087, 0.096);
		for (const side of [-1, 1]) {
			part(coat, 0.116, y + 0.075 + breath, side * 0.059, 0.032, 0.061, 0.026, 0.21, side * 0.28);
			part(0x33271e, 0.21, y + 0.012 + breath, side * 0.046, 0.016, squirrel ? 0.014 : 0.003, 0.013);
			part(0xd7b690, 0.133, 0.027, side * 0.056, 0.076, 0.026, 0.043);
		}
		for (let i = 0; i < 8; i++) {
			const a = i / 7;
			const x = squirrel ? -0.23 - 0.11 * s(a * Math.PI) : -0.226 + 0.35 * a;
			const h = squirrel ? 0.087 + 0.37 * a : 0.04;
			part(i % 2 ? coat : 0x67462c, x, h, squirrel ? s(time + a) * 0.028 : 0.13 + 0.026 * s(a * Math.PI), 0.059, squirrel ? 0.087 : 0.037, 0.038);
		}
	}

	function wings(time, bird, mechanical) {
		const color = bird ? 0x536a74 : mechanical ? 0x87aeb9 : 0xedaf5b;
		part(bird ? 0xa9b4af : 0x384146, 0, 0, 0, 0.084, bird ? 0.039 : 0.008, bird ? 0.034 : 0.006);
		if (bird) {
			part(0x293f50, 0.055, 0.037, 0, 0.039, 0.036, 0.035);
			part(0x99836a, 0.101, 0.031, 0, 0.031, 0.009, 0.01);
			part(0x334755, -0.098, 0.01, 0, 0.069, 0.01, 0.021, -0.2);
		}
		for (const side of [-1, 1]) {
			const angle = mechanical ? 0.18 * s(54 * time) : bird ? 0.71 * s(32 * time) : 0.6 + 0.65 * s(26 * time);
			for (const pair of [-1, 1]) {
				const span = bird ? 0.095 : pair === 1 ? 0.061 : 0.044;
				const reach = bird && pair === -1 ? 0.267 : span;
				part(color, pair * 0.025, s(angle) * reach, side * c(angle) * reach, bird ? 0.043 : mechanical ? 0.013 : 0.036, 0.005, span, 0, -angle * side);
			}
		}
	}

	function maintenance(time, kind) {
		const shell = 0xd4d5ce, edge = 0xb8a283, joint = 0x43515a;
		if (kind === 'sweeper') {
			part(joint, 0, 0.068, 0, 0.26, 0.065, 0.206);
			part(shell, 0, 0.137, 0, 0.27, 0.099, 0.213);
			part(edge, 0, 0.101, 0, 0.279, 0.015, 0.217);
			part(joint, 0.115, 0.212, 0, 0.084, 0.032, 0.072);
			part(0xf3fcff, 0.187, 0.22, 0, 0.013, 0.008, 0.025);
			for (const side of [-1, 1]) {
				part(joint, 0.202 + c(time * 8) * 0.018, 0.024, 0.129 * side, 0.124, 0.023, 0.104);
			}
		} else if (kind === 'hover') {
			part(shell, 0, 0, 0, 0.158, 0.104, 0.127);
			part(joint, 0.109, -0.007, 0, 0.066, 0.052, 0.101);
			part(0xe0f8ff, 0.174, 0, 0, 0.006, 0.012, 0.044);
			for (const side of [-1, 1]) {
				part(edge, 0, 0, 0.142 * side, 0.12, 0.021, 0.061);
			}
			const arm = -0.022 + 0.06 * s(time * 1.5);
			limb(joint, 0.006, -0.049, arm, -0.185, 0, 0.018);
			limb(shell, arm, -0.185, 0.11, -0.26, 0, 0.019);
			part(edge, 0.117, -0.274, 0, 0.035, 0.023, 0.031, -0.64);
		} else {
			const extension = 0.42 * (0.5 - 0.5 * c(time * 0.85));
			part(joint, 0, 0.074, 0, 0.14, 0.074, 0.13);
			limb(edge, 0, 0.08, 0, 0.185 + extension, 0, 0.039);
			part(shell, 0, 0.197 + extension, 0, 0.127, 0.078, 0.091);
			part(joint, 0.103, 0.195 + extension, 0, 0.054, 0.039, 0.056);
			part(0xf0fbff, 0.154, 0.195 + extension, 0, 0.012, 0.007, 0.024);
		}
	}

	return {
		pose, resting, wings, maintenance,
		begin() {
			bodies.count = 0;
		},
		commit() {
			for (const mesh of [bodies]) {
				mesh.visible = mesh.count > 0;
				if (!mesh.visible) continue;
				mesh.instanceMatrix.needsUpdate = true;
				mesh.instanceColor.needsUpdate = true;
			}
		},
	};
}

export function createGardenLife({ scene, quality, reduceMotion, closeup=false }) {
	const root = new THREE.Group();
	root.name = 'hataria-life';
	scene.add(root);
	const rng = createRng(302);
	let density = 0;
	const meshes = [];
	function batch(name, geometry, material, count) {
		const m = new THREE.InstancedMesh(geometry, material, count);
		m.name = name;
		m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, -1), 16);
		root.add(m);
		meshes.push(m);
		return m;
	}
	const fish = createFish(batch, rng, 10, reduceMotion);
	const lights = createFireflies(root, 28);
	const bodies = createBodies(batch);
	const cast = promenadeCast(root,closeup,quality?.pixelRatio>0.98);
	const voices = [];
	const walkers = Array.from({ length: 4 }, (_, i) => {
		const scale = 0.92 + rng() * 0.115;
		const steps = { id: i, x: 0, y: 0.171, z: 0, beat: 0, moving: false, dog: null };
		return { scale, visit: gardenVisit(i, scale), here: false, withDog: false, steps };
	});
	let time = 0, disposed = false, lastKey = '', activity, brightness = 0, tick = 0;
	const dayOfWeek = new Date().getDay();
	const weekend = dayOfWeek === 0 || dayOfWeek === 6;
	const readers = new Float32Array(15);

	// 時刻や天気に伴う人数の増減は、犬を含めて画面外にいる時だけ反映する。
	const bounds = new THREE.Sphere(new THREE.Vector3(), 1.86);
	const frustum = new THREE.Frustum();
	const projection = new THREE.Matrix4();
	// 手足、傘、足元の影、犬とリードを一緒に囲む。水面だけに映る人も残す。
	const person = new THREE.Box3();
	function inView(x, y, z, dog = null) {
		const dx = dog?.x ?? x, dz = dog?.z ?? z;
		person.min.set(Math.min(x, dx) - 1.4, y - 0.3, Math.min(z, dz) - 1.4);
		person.max.set(Math.max(x, dx) + 1.4, y + 2.9, Math.max(z, dz) + 1.4);
		if (frustum.intersectsBox(person)) return true;
		person.min.y = -y - 2.9;
		person.max.y = -y + 0.3;
		return frustum.intersectsBox(person);
	}
	function promenade(dt, first, wet, camera, passing) {
		let crossing = 0;
		if (camera) frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
		for (let i = 0; i < walkers.length; i++) {
			const actor = walkers[i];
			const visit = actor.visit(dt + (first && passing ? 0.31 : 0));
			const { x, z, heading } = visit;
			if (actor.here !== (i < activity.path)) {
				bounds.center.set(x, 1, z);
				if (first || !camera || !frustum.intersectsSphere(bounds)) {
					actor.here = i < activity.path;
					actor.withDog = i === 0 && activity.active.includes('dog');
				}
			}
			if (!actor.here) continue;
			crossing++;
			// 足の着地は経路の歩調と同じ位相で求める。背後に回っても足音は連続する。
			const steps = actor.steps;
			steps.x = x;
			steps.z = z;
			steps.beat = visit.beat / Math.PI;
			steps.moving = visit.speed > 0.17;
			steps.dog = actor.withDog ? visit.dog : null;
			voices.push(steps);
			// 経路と人数は画面外でも進め、ボーンの計算と足元の描画だけを休む。
			if (camera && (!actor.withDog || visit.dog) && !inView(x, 0, z, actor.withDog ? visit.dog : null)) continue;
			cast.cross(i, x, z, heading, actor.scale, time, visit.distance, visit.speed, actor.withDog, wet, false, visit);
		}

		// 行き交う人以外は左右の住戸と背後の回廊に分散。人数が変わるときは窓の奥から出入りする。
		const waiting = activity.residents - crossing;
		for (let i = 0; i < readers.length; i++) {
			const target = i < waiting ? 1 : 0;
			readers[i] = first ? target : clamp(readers[i] + (target ? 1 : -1) * dt * 0.6, 0, 1);
			if (readers[i] <= 0 || i + crossing >= 15) continue;
			const progress = smoothstep01(readers[i]);
			const side = i % 2 ? -1 : 1;
			const j = Math.floor(i / 2);
			const x = side * ((side < 0 ? 9.1 : 10.5) + 0.38 - 1.12 * progress);
			const z = -6.73 + 2.26*j;
			// 定位置から見えない上階のモデルは周遊で近づいたときに初めて用意する。
			if (i<10) {
				const y = (1 + j % 2) * 3.62 + 0.02;
				if (!camera || inView(x, y, z)) cast.read(i, x, y, z, side > 0 ? Math.PI : 0, 0.94 + 0.04 * s(i), time);
			} else {
				const bx = (i - 12) * 2.6 + 1.24, bz = 7.38 - 1.14 * progress;
				if (!camera || inView(bx, 3.875, bz)) cast.read(i, bx, 3.875, bz, 1.57, 0.96, time);
			}
		}
	}

	function garden(layout) {
		const { rx, cz } = layout;
		const { active, working } = activity;
		// 翼のある生き物は旋回して植え込みに戻る。鳥は池近くへ向かう時に高度を下げる。
		if (active.includes('bird')) {
			const a = time * 0.66;
			bodies.pose((rx + 1) * c(a), 0.16 + 2.75 * (0.5 + 0.5 * c(a * 2)), cz - 1.55 * s(a), Math.atan2(1.55 * c(a), -(rx + 1) * s(a)));
			bodies.wings(time, true, false);
		}
		if (active.includes('butterfly') || active.includes('dragonfly')) {
			const mechanical = active.includes('dragonfly');
			const count = mechanical ? 1 : density > 0.5 ? 3 : 1;
			for (let i = 0; i < count; i++) {
				const a = time * (mechanical ? 0.95 : 0.52) + 2.1 * i;
				const side = i % 2 === 0 ? -1 : 1;
				bodies.pose((rx + 0.46 + 0.48 * s(a)) * side, 0.87 + 0.24 * c(a * 2) + 0.08 * s(a * 10), cz + 1.5 * c(a), a, mechanical ? 0.95 : 0.71);
				bodies.wings(time + 0.25 * i, false, mechanical);
			}
		}
		if (active.includes('cat')) {
			bodies.pose(3.38, ground, -4.76, 2.44);
			bodies.resting(time, false);
		}
		if (active.includes('squirrel')) {
			bodies.pose(-3.83, ground, -3.61, -0.35, 0.48);
			bodies.resting(time, true);
		}
		if (working.includes('sweeper')) {
			bodies.pose(5.45 * s(time * 0.102), 0.171, -6.61, (1 - Math.tanh(18 * c(time * 0.102))) * 1.57);
			bodies.maintenance(time, 'sweeper');
		}
		if (working.includes('hover')) {
			bodies.pose(4.84 + 0.29 * s(time * 0.35), 0.71 + 0.12 * s(time * 0.87), -3.72 + 1.35 * c(time * 0.22), -0.67 + 0.33 * s(time * 0.31));
			bodies.maintenance(time, 'hover');
		}
		if (working.includes('rail')) {
			bodies.pose(-4.41, ground, -4.84, -0.75 + 0.22 * s(time * 0.55));
			bodies.maintenance(time, 'rail');
		}
	}

	return {
		walkers: voices,
		*tourMeshes() {
			if (disposed || !activity) return;
			// 入場は画面外へ出るまで保留される。到着済みの人数だけでは次の散歩を取りこぼす。
			const scheduled = activity.path > 0;
			const withDog = walkers[0].here && walkers[0].withDog || scheduled && activity.active.includes('dog');
			yield* cast.tourMeshes(walkers[0].here || scheduled, activity.residents > activity.path, withDog);
		},
		disturb(x, z) {
			if (!disposed) fish.disturb(x, z);
		},
		update(dtMs, ctx, layout) {
			if (disposed) return;
			reduceMotion = ctx.reduceMotion ?? reduceMotion;
			const dt = clamp(dtMs, 0, 100) * (reduceMotion ? 0.00022 : 0.001);
			const hour = ctx.hour ?? 12;
			const day = ctx.sky.capsuleDay;
			const weather = ctx.weather?.kind ?? 'clear';
			density = clamp(quality?.q?.particles ?? quality?.particles ?? 0.65, 0, 1);
			const key = Math.floor(hour) + weather + (density < 0.5 ? 0 : 1);
			const first = !activity;
			if (lastKey !== key) {
				lastKey = key;
				activity = lifeAt({ hour, weekend, weather, district: 'garden', quality: density, seed: 302 });
			}
			time += dt;
			const lamp = activity.active.includes('firefly') ? 1 - day : 0;
			brightness += (lamp - brightness) * (first ? 1 : 1 - Math.exp(-dtMs * 0.0008));
			fish.update(dt, time, layout, day, density, reduceMotion);
			lights.update(time, layout, brightness, density);
			tick += dt;
			// 低い段は通路を24Hzまでに絞る。寄りでは視線と足運びをカメラに同期する。
			if (!first && !closeup && tick < (density < 0.5 ? 1 / 24 : 1 / 72) * (reduceMotion ? 0.22 : 1)) return;
			voices.length = 0;
			bodies.begin();
			cast.begin((0.26+day*0.814)*(1-(ctx.sky.overcast??0)*0.7), quality?.pixelRatio > 0.98);
			if(ctx.walk != null) {
				const { x, z, heading } = promenadeAt(ctx.walk);
				cast.cross(0, x, z, heading, 1, ctx.walk, ctx.walk, ctx.speed ?? 1, true, weather.startsWith('rain'), true);
			} else {
				promenade(tick, first, weather === 'rainLight' || weather === 'rainHeavy',ctx.camera,ctx.passing);
				garden(layout);
			}
			cast.finish();
			bodies.commit();
			tick = 0;
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			root.removeFromParent();
			lights.dispose();
			cast.dispose();
			const materials = new Set();
			for (const m of meshes) {
				m.dispose();
				m.geometry.dispose();
				materials.add(m.material);
			}
			for (const mat of materials) mat.dispose();
		},
	};
}
