/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { createRng } from '../../logic/rng.js';
import { marketRoutes, pavementAt } from './market-errands.js';
import { marketPlots } from './market-layout.js';
import { CHECK, CLOTH, HAIR, HIDE, SKIN } from './garment.js';
import { pedestrianMaterial } from './pedestrian-material.js';
import { createResidents, wardrobe } from './residents.js';

const { sin, cos, PI } = Math;
const { smoothstep } = THREE.MathUtils;
const tau = 2 * PI;
const walkFrames = 24, gestureFrames = 16;
const walk = 0, browse = 1, chat = 2, order = 3, sign = 4, wait = 5;
const actions = { talk: chat, order, sign, browse, wait };
const pointSize = 15;

// 通りの距離ごとに同じ服の頂点を束ねる。目や唇は頭部と異なる曲面で、
// 上着と肩紐も別素材。寄りではこれらの境界を保ち、遠くでは輪郭を優先する。
const ranges = [3.32, 7.65, 16.9, 34, Infinity];
const pitches = [0.019, 0.036, 0.077, 0.14, 0.218];
function simplify(source, level, coatBones, coatLight) {
	const { position, color, normal, uv, skinIndex, skinWeight, aSurface } = source.attributes;
	const { start, details, hairStart } = source.userData.portrait;
	const cells = new Map(), vertices = [];
	const remap = new Uint16Array(position.count);
	const near = level <= 1;
	const body = pitches[level];
	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
		const a = skinIndex.getX(i), b = skinIndex.getY(i);
		const type = aSurface.getX(i);
		const feature = i >= details && i < hairStart;
		const face = i >= start && i < details;
		let pitch = body;
		let part = 0;
		if (near) {
			if (feature) pitch = level === 0 ? 0.00172 : 0.0058;
			else if (face) pitch = level === 0 ? 0.0047 : 0.0114;
			else if (type === HAIR) pitch = level === 0 ? 0.0063 : 0.0148;
			else if (type === SKIN || type === HIDE) pitch *= 0.71;
			part = feature ? 10 + type : type + 6;
		} else if (y > 1.465) {
			pitch *= 0.66;
			part = type === HAIR ? 2 : 1;
		}
		const cell = Math.round(x/pitch) + 512*Math.round(z/pitch) + 262144*Math.round(y/pitch);
		const key = (cell*1024 + a*32 + b)*16 + part;
		let n = cells.get(key);
		if (n == null) {
			n = vertices.length;
			cells.set(key, n);
			vertices.push({ a, b, type, count: 0, cloth: 0, t: 0, x: 0, y: 0, z: 0, u: 0, v: 0, nx: 0, ny: 0, nz: 0, r: 0, g: 0, blue: 0 });
		}
		const v = vertices[n];
		v.x += x;
		v.y += y;
		v.z += z;
		v.nx += normal.getX(i);
		v.ny += normal.getY(i);
		v.nz += normal.getZ(i);
		v.u += uv.getX(i);
		v.v += uv.getY(i);
		v.r += color.getX(i);
		v.g += color.getY(i);
		v.blue += color.getZ(i);
		v.t += skinWeight.getY(i);
		if (type === CLOTH || type === CHECK) v.cloth++;
		v.count++;
		remap[i] = n;
	}
	const triangles = [];
	const ids = source.index.array;
	const seen = new Set();
	for (let i = 0; i < ids.length; i += 3) {
		const a = remap[ids[i]], b = remap[ids[i + 1]], c = remap[ids[i + 2]];
		if (a === b || b === c || c === a) continue;
		const l = Math.min(a, b, c), h = Math.max(a, b, c);
		const key = l + (a + b + c - l - h) * 32768 + h * 1073741824;
		if (seen.has(key)) continue;
		seen.add(key);
		triangles.push(a, b, c);
	}
	const points = new Float32Array(vertices.length * pointSize);
	const textile = new Uint16Array(vertices.length * 2);
	let offset = 0, tex = 0;
	for (const v of vertices) {
		const inv = 1 / v.count;
		const norm = 1 / (Math.hypot(v.nx, v.ny, v.nz) || 1);
		const y = v.y * inv;
		const fabric = v.cloth > v.count / 2;
		const dye = fabric ? Math.min(1.44, (v.r + 1.6*v.g + v.blue)*inv / coatLight) : 0;
		const tint = fabric ? inv * 0.067 : inv;
		const hem = coatBones.has(v.a) ? 1 - smoothstep(y, 0.71, 0.97) : 0;
		points.set([v.x * inv, y, v.z * inv, v.nx * norm, v.ny * norm, v.nz * norm, v.r * tint, v.g * tint,
			v.blue * tint, v.a * 16, v.b * 16, v.t * inv, dye, hem, v.type], offset);
		textile[tex++] = (v.u*inv + 4) * 3276.75;
		textile[tex++] = (v.v*inv + 4) * 3276.75;
		offset += pointSize;
	}
	return { points, count: vertices.length, triangles: new Uint16Array(triangles), remap, textile };
}

// 一歩と、店頭での姿勢は別の時計で進める。待ち時間中も両足はその場に残す。
// 同行者と話す、看板を見上げる、注文する、小物を確かめるときで腕と視線を変える。
function clips(actor, stride) {
	const { mesh, root } = actor;
	const clips = [];
	const still = {
		look: 0, beat: 0, rest: 0.81, motion: 0, heading: 0,
		feet: [-1, 1].map(side => ({ x: side * 0.083, z: side * 0.104, yaw: side * 0.071, lift: 0, pitch: 0 })),
	};
	const { head, hair, blink, gaze, sleeves, wrists } = actor.joints;
	const face = [head, hair, blink, gaze];
	const arm = sleeves[1], wrist = wrists[1];
	for (const mode of [walk, browse, chat, order, sign, wait]) {
		const frames = [];
		const n = mode === walk ? walkFrames : gestureFrames;
		for (let i = 0; i < n; i++) {
			const a = i/n*tau;
			const motion = sin(a);
			if (mode === walk) {
				actor.pose(0.41+0.215*motion, stride*i/n, false, false);
			} else {
				still.look = (mode===wait ? 0.97 : 0.36)*motion;
				actor.pose(0.397+0.292*motion, 0, false, false, 0, still);
				const reach = smoothstep(motion, -0.56, 0.83);
				const hand = mode===order ? reach*1.13 : mode===chat ? reach : mode===browse ? 0.71*reach : 0;
				arm.rotation.z += hand*(mode===order ? 0.72 : 0.33);
				wrist.position.set(0,-0.295,0).applyQuaternion(arm.quaternion).add(arm.position);
				wrist.rotation.z = 0.19 + hand*(mode===order ? 1.02 : 1.31) + hand*0.162*sin(a*3);
				wrist.rotation.x = 0.092 + hand*(mode===chat ? 0.38+0.29*cos(a*2) : 0.45);
				const tilt = mode===sign ? 0.29+0.046*motion : mode===chat ? -0.035+0.094*sin(2*a)
					: mode===order ? -0.167*reach : mode===browse ? -0.172-0.123*motion : 0.034*motion;
				// 瞼と毛先も同じ首を支点に回転する。
				const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),tilt);
				for (const bone of face) {
					if (bone !== head) bone.position.sub(head.position).applyQuaternion(rotation).add(head.position);
					bone.quaternion.premultiply(rotation);
				}
			}
			root.updateMatrixWorld(true);
			mesh.skeleton.update();
			frames.push(mesh.skeleton.boneMatrices.slice());
		}
		clips.push(frames);
	}
	return clips;
}

function figures() {
	const cast = createResidents(new THREE.Group());
	try {
		return wardrobe.map((outfit, index) => {
			const actor = cast.walk(index, 0, 0, 0, 0, 1, 0, 0, false, false, false);
			const stride = 1.127 + 0.072 * (index % 2);
			const frames = clips(actor, stride);
			const skeleton = actor.mesh.skeleton.bones;
			const { head: skull, hair, blink, gaze, drop, train, boots, shin } = actor.joints;
			const coatBones = new Set([skeleton.indexOf(drop), skeleton.indexOf(train)]);
			const { r, g, b } = new THREE.Color(outfit[1]);
			const levels = pitches.map((_, level) => simplify(actor.mesh.geometry, level, coatBones, r + g*1.6 + b));
			// 粗い輪郭に対応する元の頂点をたどり、境界の手前で同じ位置へ寄せる。
			for (let i = 0; i < levels.length; i++) {
				const model = levels[i], next = levels[i + 1];
				if (next) {
					const shape = new Float32Array(model.count * 3);
					for (let j = 0; j < model.remap.length; j++) {
						const p = pointSize * next.remap[j], k = 3 * model.remap[j];
						shape[k] = next.points[p];
						shape[k + 1] = next.points[p + 1];
						shape[k + 2] = next.points[p + 2];
					}
					model.shape = shape;
				}
				delete model.remap;
			}
			const offset = joint => skeleton.indexOf(joint) * 16;
			const eyes = [offset(blink), offset(gaze)];
			const head = [offset(skull), offset(hair), ...eyes];
			const ankles = boots.map((boot, i) => ({
				foot: offset(boot), shin: offset(shin[i]), y: boot.anchor.y, z: boot.anchor.z, knee: shin[i].anchor.y,
			}));
			return { stride, frames, levels, ankles, head, eyes, eyeY: blink.anchor.y };
		});
	} finally {
		cast.dispose();
	}
}

// 直線区間と到着後の滞在。停止中の視線は次の行先と分け、店や桟橋の方へ向ける。
function journey(x, z, angle) {
	const c = cos(angle), s = sin(angle);
	const legs = [];
	let duration = 0, total = 0;
	function visit(from, to, lane, side, speed, stay, look, action) {
		const dx = to - from, dz = side - lane;
		const length = Math.hypot(dx, dz);
		const yaw = angle + Math.atan2(-dz, dx);
		const ramp = 0.62;
		const travel = length / speed + ramp;
		legs.push({ x: x + c * from + s * lane, z: z - s * from + c * lane, yaw, look, action,
			c: cos(yaw), s: sin(yaw), length, ramp, speed, travel, stay, start: duration, distance: total });
		duration += travel + stay;
		total += length;
	}
	return { visit, finish: () => ({ legs, total, duration }) };
}

export function itineraries() {
	const people = [];
	const random = createRng(40977);
	// 同じ軌道を歩く数人が暗色に偏らないよう、隣り合う色の明度を離す。
	const textiles = [0xcfab7e, 0x8e3d4a, 0x5f80a2, 0xcfc4ae, 0x303439, 0x995f47,
		0x92999d, 0x605368, 0xbc8944, 0x476884, 0xae8f81, 0x637664, 0xc4bfb5];
	function add(x, y, z, yaw, mode, duty = false) {
		const sex = random() > 0.51 ? 1 : 0;
		const style = random();
		const coat = new THREE.Color(duty ? (style < 0.43 ? 0xe39135 : 0x477182) : textiles[people.length % textiles.length]);
		const height = duty ? 1.01 : 0.866 + 0.174 * random() + 0.055 * sex;
		const id = people.length;
		const model = sex + (style < 0.48 ? 0 : 2);
		const person = { id, x, y, z, yaw, mode, model, coat, height, width: height * (0.913 + 0.215 * random()),
			skin: [1.05, 0.73, 0.92, 0.62, 1.16, 0.95, 0.53, 1.01, 0.83][(id*5+model) % 9],
			hem: (sex ? 0.048 : 0.063) - style * 0.186, depthScale: height * (0.896 + 0.203 * style),
			hair: [-0.48, 0.31, 1.62, -0.23, 0.85, 0.087, 2.53][people.length % 7],
			offset: random(), distance: 0, rest: 0, tempo: 0.117 + 0.103 * random() };
		people.push(person);
		return person;
	}
	function path(x, y, z, angle, length, radius, speed, count, duty = false) {
		for (let j = 0; j < count; j++) {
			const person = add(x, y, z, angle, walk, duty);
			const rng = createRng(1571 + people.length * 812);
			const trip = journey(x, z, angle);
			if (length < 12) {
				// 短い桟橋は持ち場ごとの巡視。欄干、待合所、係留位置を別々の順で訪れる。
				const lane = j ? radius : -radius;
				const points = [0.03, 0.74 + rng() * 0.21, 0.36, 0.97, 0.21 + rng() * 0.19, 0.03];
				for (let k = 1; k < points.length; k++) {
					trip.visit(points[k - 1] * length, points[k] * length, lane, lane, speed * (0.81 + rng() * 0.26),
						6 + rng() * 17, angle + (j ? -1 : 1) * (1.16 + rng() * 0.82));
				}
				person.path = trip.finish();
				person.start = rng() * person.path.duration;
				continue;
			}
			// 通りの両端は乗降場所。歩道の手前と奥を使い分け、出発の時刻をずらす。
			// 片道の所要時間を揃えて後続が追い付かないようにしつつ、立寄先・滞在時間を変える。
			for (let day = 0; day < 3; day++) for (const sign of [1, -1]) {
				const lane = sign * radius, from = sign > 0 ? 0 : length, end = length - from;
				const heading = angle + (sign > 0 ? 0 : PI);
				const stop = length * (0.17 + 0.66 * rng());
				const stay = rng() < 0.23 ? 0 : 1.26 + rng() * 2.31;
				const pace = length / (length / speed + 2.2 - stay - (stay ? 0.62 : 0));
				const watch = heading + 1.18;
				if (stay) trip.visit(from, stop, lane, lane, pace, stay, watch + rng() * 0.38 - 0.19);
				trip.visit(stay ? stop : from, end, lane, lane, pace, 1.62, heading + 0.64);
				trip.visit(end, end, lane, -lane, 0.923, 1.48, heading + 2.18);
			}
			person.path = trip.finish();
			person.start = (j + 0.149 * sin(j * 2.3) + random() * 0.124) / count * person.path.duration / 3;
		}
	}
	for (const side of [-1, 1]) {
		for (const route of marketRoutes(side)) {
			const person = add(14.1, -70, -115+side*4.47, 0, walk);
			Object.assign(person,route);
		}
		path(side * 3.68, -70, -98.4, -PI / 2, 60.4, 0.48, 1.26 - side * 0.068, 9);
	}
	// 店先を見比べる客とカウンターを行き来する店員。持ち場の中で注文を受け、
	// 手元に視線を落とし、別の客に向き直る。一往復ごとに間と手の動きを変える。
	function counter(x, y, z, side, reach, employee, cafe) {
		const person = add(x, y, z, 0, walk);
		const trip = journey(x, z, 0);
		const rng = createRng(137 + person.id * 981);
		const heading = (employee ? side : -side) * PI / 2;
		let at = -reach;
		for (let turn = 0; turn < 4; turn++) {
			const far = turn % 2 ? -reach : reach;
			const stops = employee && turn % 3 !== 1 ? [0.11 * reach, far] : [far];
			for (const end of stops) {
				const action = employee ? (end > 0 ? 'order' : 'browse')
					: turn === 1 ? 'sign' : (cafe && turn === 2 ? 'order' : 'browse');
				trip.visit(at, end, 0, 0, 0.68 + 0.24 * rng(), (employee ? 4 : 8) + 14 * rng(),
					heading + 0.48 * rng() - 0.24, action);
				at = end;
			}
		}
		person.path = trip.finish();
		person.start = person.offset * person.path.duration;
	}
	for (const { x, z, i, side, type, width } of marketPlots()) {
		const u = x + (i % 2 ? -2.76 : 2.68);
		const v = z - 3.37 * side;
		if (type === 'theatre' || type === 'books') {
			add(u - 0.66, -69.865, v, side * 0.29, chat);
			add(u + 0.66, -69.865, v - 0.14 * side, PI - side * 0.21, chat);
		} else {
			counter(u, -69.865, v, side, Math.min(0.756, width * 0.5 - 3.41), false, type === 'cafe');
		}
		// 2階席のあるカフェだけ、カウンターの奥に店員を置く。
		if (type === 'cafe') {
			if (i % 3 === 1) add(x + 0.73, -66.141, z - side * 0.56, side * 1.27, browse);
			else counter(x, -66.141, z - side * 0.546, side, width * 0.198, true, true);
		}
	}
	for (let i = 0; i < 5; i++) {
		const z = -90 + i * 25;
		path(-184.77, 8.24, z - 4.86, -PI / 2, 9.72, 0.53, 1.06 + i * 0.06, 2, true);
		for (const side of [-1, 1]) {
			// 2番桟橋の南側は z=-74 の離陸艇の後端から離す。
			const u = (i === 1 && side < 0 ? -214 : -190) - 14 * random();
			add(u - 0.59, 8.16, z + side * 6.81, 0.24 * side, chat, true);
			add(u + 0.59, 8.16, z + side * 6.72, PI - 0.12 * side, chat, true);
		}
	}
	for (const [x, length] of [[76, 31], [110, 42], [144, 48], [178, 51], [212, 38]]) {
		// 乗船待合室がある桟橋では、先端の階段と待合室の間だけを横切る。
		if (x === 110) path(x, -69.79, -266, PI / 2, length - 4, 0.62, 1.11, 7);
		else path(x - 2.42, -69.79, -264 - length + 4.3, 0, 4.84, 0.54, 0.84, 2);
	}
	return people;
}

export function advance(person, time) {
	const { path, start } = person;
	const t = time + start;
	const lap = Math.floor(t / path.duration);
	const local = t - lap * path.duration;
	const { legs } = path;
	// ほとんどのフレームでは同じ行程が続く。時刻が戻る場合と周回の境界にも対応。
	let i = person.segment ?? 0;
	while (i > 0 && local < legs[i].start) i--;
	while (i + 1 < legs.length && local >= legs[i + 1].start) i++;
	person.segment = i;
	const leg = legs[i];
	const elapsed = local - leg.start;
	const edge = Math.max(0, Math.min(elapsed, leg.travel - elapsed));
	const ramp = Math.min(edge, leg.ramp);
	const offset = leg.speed * (ramp * ramp / (2 * leg.ramp) + edge - ramp);
	person.leg = leg;
	person.along = elapsed < leg.travel / 2 ? offset : leg.length - offset;
	if (leg.nodes && leg.travel > 5) {
		// 信号や店の灯りに合わせて少し急いだり緩めたりする。端点では速度補正もゼロ。
		const pulse = smoothstep(edge,0,3.51) * 0.29 * sin(elapsed*0.464 + person.start);
		person.along += pulse;
	}
	person.distance = lap * path.total + leg.distance + person.along;
	person.rest = 1 - smoothstep(edge, 0.022, leg.ramp);
	person.action = elapsed < leg.ramp ? legs[(i + legs.length - 1) % legs.length].action : leg.action;
	person.interest = leg.nodes && leg.action !== 'wait' ? smoothstep(person.along, leg.length - 8.25, leg.length - 1) : 0;
	follow(person, person, person.distance);
	if (elapsed > leg.travel) {
		const since = elapsed - leg.travel;
		const turn = Math.min(leg.nodes ? 1.61 : 0.994, leg.stay * 0.474);
		const next = legs[(i + 1) % legs.length];
		const arc = a => Math.atan2(sin(a), cos(a));
		const arrival = leg.exit ?? leg.yaw;
		person.yaw = arrival + arc(leg.look - arrival) * smoothstep(since, 0, turn)
			+ arc(next.yaw - leg.look) * smoothstep(since, leg.stay - turn, leg.stay);
	}
}

function follow(target, person, distance) {
	const { leg, along } = person;
	const x = along + (distance - person.distance);
	if (leg.nodes) return pavementAt(target, leg, x);
	const sway = 0.042 * smoothstep(Math.min(x, leg.length - x), 0, 1.18);
	const angle = 0.83 * distance + person.start;
	const offset = sway * sin(angle);
	target.x = leg.x + leg.c * x + leg.s * offset;
	target.z = leg.z - leg.s * x + leg.c * offset;
	target.yaw = leg.yaw - 0.83 * sway * cos(angle);
}

// 接地中の足は各歩の中点での進行方向を保つ。胴体がカーブで向きを変えても
// 靴底は同じ場所に残し、膝から足首へ補正を増やして裾のずれを防ぐ。
function plantFoot(bones, person, leg, phase, stride, contact, c, s) {
	const { foot, shin, y, z, knee } = leg;
	const { width, depthScale } = person;
	const step = (phase + (z > 0 ? 0.5 : 0)) % 1;
	const u = step > 0.8 ? step - 1 : step;
	const lock = smoothstep(u, -0.16, 0) * (1 - smoothstep(u, 0.591, 0.756));
	if (lock <= 0) return;
	const shift = (0.2955 - u) * stride * depthScale;
	follow(contact, person, person.distance + shift);
	const dx = contact.x - person.x, dz = contact.z - person.z;
	const angle = contact.yaw - person.yaw;
	const a = cos(angle), b = sin(angle);
	const tx = (dx * c - dz * s - a * shift) / depthScale;
	const tz = (dx * s + dz * c + b * shift) / width;
	let ax = 0, az = 0;
	for (let k = 0; k <= 12; k += 4) {
		const x0 = bones[foot + k], z0 = bones[foot + k + 2];
		const x1 = lock * ((a - 1) * x0 + b * width / depthScale * z0 + (k === 12 ? tx : 0));
		const z1 = lock * ((a - 1) * z0 - b * depthScale / width * x0 + (k === 12 ? tz : 0));
		bones[foot + k] += x1;
		bones[foot + k + 2] += z1;
		const anchor = k === 4 ? y : k === 8 ? z : k === 12 ? 1 : 0;
		ax += x1 * anchor;
		az += z1 * anchor;
	}
	bones[shin + 4] -= ax / (knee - y);
	bones[shin + 6] -= az / (knee - y);
	bones[shin + 12] += ax * knee / (knee - y);
	bones[shin + 14] += az * knee / (knee - y);
}

// 色を平方根で量子化し、暗い髪や革でも8bitの階調を残す。各人が最後に着た1段だけを再利用。
function cutFabric(person, model) {
	const { coat } = person;
	const p = model.points;
	const data = new Uint8ClampedArray(model.count * 4);
	let j = 0;
	for (let i=0; i<p.length; i+=pointSize) {
		const type = p[i+14], wool = p[i+12];
		const skin = type === SKIN ? person.skin - 1 : 0;
		const hair = type === HAIR ? person.hair : 0;
		const r = p[i+6] * (1+hair+0.942*skin) + coat.r*wool;
		const g = p[i+7] * (1+0.74*hair+1.074*skin) + coat.g*wool;
		const b = p[i+8] * (1+0.56*hair+1.071*skin) + coat.b*wool;
		data[j++] = Math.sqrt(r)*255;
		data[j++] = Math.sqrt(g)*255;
		data[j++] = Math.sqrt(b)*255;
		data[j++] = (6+type)*25.5;
	}
	return data;
}

// 人ごとに SkinnedMesh を用意せず、そのフレームの骨を補間し可視人物を一つに詰める。
function crowdBuffer(parent, capacity, previous = null) {
	const geometry = new THREE.BufferGeometry();
	const buffer = (type, n) => new THREE.BufferAttribute(new type(capacity * n), n, type !== Float32Array);
	const position = buffer(Float32Array, 3), tint = buffer(Uint8Array, 4);
	// GPU の頂点境界に合わせ、単位法線を三つの float から符号付き4バイトに収める。
	const normal = buffer(Int8Array, 4), textile = buffer(Uint16Array, 2);
	// WebGPU は DynamicDrawUsage だと毎フレーム全体を再送する。輪郭を組み直した時だけ更新する。
	const index = new THREE.BufferAttribute(new Uint16Array(capacity * 7), 1);
	geometry.setAttribute('position', position);
	geometry.setAttribute('aDye', tint);
	geometry.setAttribute('aTextile', textile);
	geometry.setAttribute('normal', normal);
	geometry.setIndex(index);
	const coat = previous?.coat ?? pedestrianMaterial();
	const daylight = coat.day;
	// 周回の先読みに登録した mesh と服の素材は保ち、頂点用の領域だけ交換する。
	const mesh = previous?.mesh ?? new THREE.Mesh(geometry, coat.material);
	if (previous) {
		const old = mesh.geometry;
		mesh.geometry = geometry;
		old.dispose();
	} else {
		mesh.name = 'HATARIA / pedestrians';
		mesh.frustumCulled = false;
		parent.add(mesh);
	}
	let vertices = 0, indices = 0, slot = 0, reindex = false;
	const layout = [], occupants = [];
	let changeStart = 0, firstIndex = 0, firstDye = capacity, lastDye = 0;
	const bones = new Float32Array(32 * 16);
	const contact = {};
	function append(person, figure, level, time, day, shadow) {
		daylight.value = day;
		let model = figure.levels[level];
		const full = () => vertices + model.count > capacity || indices + model.triangles.length > index.count;
		while (full() && level < figure.levels.length - 1) model = figure.levels[++level];
		if (full()) return false;
		const { mode, distance, height, width, depthScale, x, y, z, yaw } = person;
		const frames = figure.frames[mode];
		const phase = mode === walk ? distance / (figure.stride * depthScale) : time * person.tempo;
		const t = ((phase + person.offset) % 1) * frames.length, id = Math.floor(t), f = t - id;
		const a = frames[id], b = frames[(id + 1) % frames.length];
		for (let j = 0; j < a.length; j++) bones[j] = a[j] + (b[j] - a[j]) * f;
		// 減速しながら両足を寄せて立ち止まる。歩行の位相は滞在時間に影響されない。
		if (person.rest > 0) {
			const idle = figure.frames[actions[person.action] ?? (person.offset < 0.27 ? chat : browse)];
			const v = ((time * person.tempo + person.offset) % 1) * idle.length;
			const i = Math.floor(v), a = idle[i], b = idle[(i + 1) % idle.length];
			for (let j = 0; j < a.length; j++) {
				bones[j] += (a[j] + (b[j] - a[j]) * (v - i) - bones[j]) * person.rest;
			}
		}
		if (level < 3) {
			// 歩幅とは独立した視線。頭髪・瞼・眼球も同じ首の軸で回す。
			const cycle = time * (0.69 + person.offset * 0.44) + person.offset * 7.89;
			const passing = (0.113 + 0.24 * smoothstep(sin(cycle), 0.45, 0.92)) * sin(cycle * 0.57);
			const interest = person.interest ? -person.side * person.interest * 0.38 : 0;
			const partner = person.companion ? person.companion*person.side*0.43*smoothstep(sin(cycle*1.06),0.41,0.949) : 0;
			const glance = passing + interest*(1-person.rest) + partner;
			if (level < 2) {
				// 足運びと無関係な周期で瞬きする。眼球を同じ高さまで閉じ、瞼を突き抜けない。
				const phase = (time + person.offset*11.1) % (3.61 + person.offset*1.39);
				const blink = phase - 0.35*sin(0.67*time + person.id) - 1.36;
				const shut = 0.961*(1-smoothstep(Math.abs(blink),0.015,blink<0 ? 0.086 : 0.148));
				for (const eye of figure.eyes) for (let j = eye; j < eye + 3; j++) {
					const move = shut * bones[j + 4];
					bones[j + 4] -= move;
					bones[j + 12] += move * figure.eyeY;
				}
			}
			const u = cos(glance), v = sin(glance);
			for (const bone of figure.head) for (let j = bone; j < bone + 16; j += 4) {
				const px = bones[j], pz = bones[j + 2];
				bones[j] = u * px + v * pz;
				bones[j + 2] = u * pz - v * px;
			}
		}
		const c = cos(yaw), s = sin(yaw);
		const sx = c * depthScale, sz = s * depthScale, zx = s * width, zz = c * width;
		if (level < 3) {
			for (const leg of figure.ankles) {
				if (mode === walk && person.rest < 0.99) plantFoot(bones, person, leg, t / frames.length, figure.stride, contact, c, s);
				const k = leg.foot;
				const u = bones[k] * 0.051 + bones[k + 8] * leg.z + bones[k + 12];
				const v = bones[k + 1] * 0.051 + bones[k + 9] * leg.z + bones[k + 13];
				const w = bones[k + 2] * 0.051 + bones[k + 10] * leg.z + bones[k + 14];
				if (v < 0.061) shadow(x + sx * u + zx * w, y, z - sz * u + zz * w, yaw, 0.54 * height, 0.237 * width);
			}
		}
		const { points: p, triangles, shape } = model;
		const morph = shape && level === person.level ? person.morph : 0;
		const positions = position.array, normals = normal.array, ids = index.array;
		const previous = layout[slot];
		if (previous !== model && !reindex) {
			reindex = true;
			changeStart = vertices;
			firstIndex = indices;
		}
		// 色と織り目は歩行から独立。隊列と解像度が変わらないフレームはGPUへ再送しない。
		if (reindex || occupants[slot] !== person) {
			firstDye = Math.min(firstDye, vertices);
			lastDye = vertices + model.count;
			if (person.cut !== model) {
				person.cut = model;
				person.thread = cutFabric(person, model);
			}
			tint.array.set(person.thread, vertices * 4);
			occupants[slot] = person;
		}
		if (reindex) {
			textile.array.set(model.textile, vertices * 2);
			for (let k = 0; k < triangles.length; k++) ids[indices++] = vertices + triangles[k];
		} else indices += triangles.length;
		layout[slot++] = model;

		// 体の向きと体格を先に各ボーンへ合成。数千頂点に繰り返し同じ回転をかけない。
		for (let j = 0; j < a.length; j += 4) {
			const dx = bones[j], dz = bones[j + 2];
			bones[j] = sx*dx + zx*dz;
			bones[j + 1] *= height;
			bones[j + 2] = zz*dz - sz*dx;
		}
		const opacity = Math.round(person.opacity * 127);
		const gain = 114 / height;
		let offset = vertices * 3, frame = vertices * 4, sole = Infinity;
		for (let k = 0, n = 0; k < p.length; k += pointSize, n += 3) {
			const bone = p[k + 9], mix = p[k + 11];
			const hem = p[k + 13] * person.hem;
			let u = p[k], v = p[k + 1], w = p[k + 2];
			if (morph) {
				u += (shape[n] - u) * morph;
				v += (shape[n + 1] - v) * morph;
				w += (shape[n + 2] - w) * morph;
			}
			u *= 1 - hem;
			v += hem;
			let ax = bones[bone] * u + bones[bone + 4] * v + bones[bone + 8] * w + bones[bone + 12];
			let ay = bones[bone + 1] * u + bones[bone + 5] * v + bones[bone + 9] * w + bones[bone + 13];
			let az = bones[bone + 2] * u + bones[bone + 6] * v + bones[bone + 10] * w + bones[bone + 14];
			if (mix > 0) {
				const q = p[k + 10];
				ax += (bones[q] * u + bones[q + 4] * v + bones[q + 8] * w + bones[q + 12] - ax) * mix;
				ay += (bones[q + 1] * u + bones[q + 5] * v + bones[q + 9] * w + bones[q + 13] - ay) * mix;
				az += (bones[q + 2] * u + bones[q + 6] * v + bones[q + 10] * w + bones[q + 14] - az) * mix;
			}
			positions[offset++] = x + ax;
			positions[offset++] = ay;
			positions[offset++] = z + az;
			sole = Math.min(sole, ay);
			const dx = p[k + 3]*gain, dy = p[k + 4]*gain, dz = p[k + 5]*gain;
			normals[frame++] = Math.max(-127, Math.min(127, bones[bone]*dx + bones[bone+4]*dy + bones[bone+8]*dz));
			normals[frame++] = Math.max(-127, Math.min(127, bones[bone+1]*dx + bones[bone+5]*dy + bones[bone+9]*dz));
			normals[frame++] = Math.max(-127, Math.min(127, bones[bone+2]*dx + bones[bone+6]*dy + bones[bone+10]*dz));
			normals[frame++] = opacity;
		}
		// 靴底を合わせる。遠景用に頂点を統合したときも靴が浮かない。
		const ground = y - sole;
		for (let k = vertices * 3 + 1; k < offset; k += 3) positions[k] += ground;
		vertices += model.count;
		return true;
	}
	function upload(attribute, from, end) {
		if (from >= end) return;
		// 反射用の更新や扉の裏で一度描画を飛ばしても、前の未転送分を失わない。
		const pending = attribute.updateRanges[0];
		if (pending) {
			from = Math.min(from, pending.start);
			end = Math.max(end, pending.start + pending.count);
		}
		attribute.clearUpdateRanges();
		attribute.addUpdateRange(from, end - from);
		attribute.needsUpdate = true;
	}
	function flush() {
		geometry.setDrawRange(0, indices);
		mesh.visible = indices > 0;
		if (indices) {
			upload(position, 0, vertices*3);
			upload(normal, 0, vertices*4);
			upload(tint, firstDye*4, lastDye*4);
			if (reindex) {
				upload(textile, changeStart*2, vertices*2);
				// WebGLの16bit添字も4バイト境界から送る。
				upload(index, firstIndex & ~1, indices + indices % 2);
			}
		}
		occupants.length = layout.length = slot;
		vertices = indices = slot = lastDye = 0;
		firstDye = capacity;
		reindex = false;
	}
	flush();
	return { append, flush, mesh, capacity, coat };
}

export function createStreetPeople(parent, quality) {
	const people = itineraries();
	// 横長の視野（4:1、縦75度）で三経路をずらして測ったピークは順に約24.6k、33.4k、39.7k頂点。
	// 同時に近づく人に2割以上の余裕を残す。街を描く段階が替わったときだけ確保し直す。
	const capacityFor = size => size < 0.7 ? 32768 : size < 0.9 ? 40960 : 49152;
	let crowd = crowdBuffer(parent, capacityFor(quality.pixelRatio));
	const visible = [];
	const sphere = new THREE.Sphere(new THREE.Vector3(), 1.23);
	// 巡回の途中にモデルの生成待ちが入らないよう、姿勢はシーンの読み込み時に用意。
	const models = figures();
	const passer = { id: -1, beat: 0, x: 0, y: 0, z: 0, moving: true, dog: null };
	return (camera, sight, time, day, shadow) => {
		const size = quality.pixelRatio;
		const capacity = capacityFor(size);
		if (capacity !== crowd.capacity) crowd = crowdBuffer(parent, capacity, crowd);
		visible.length = 0;
		for (const person of people) {
			// 空を周回する間は地上の足運びを求めない。段差を含む上下動より広く余白を取る。
			if (Math.abs(camera.position.y - person.y) > 143) continue;
			if (person.path) advance(person, time);
			sphere.center.set(person.x, person.y + 0.91, person.z);
			const d = sphere.center.distanceToSquared(camera.position);
			if (d > 141 ** 2 || !sight.intersectsSphere(sphere)) continue;
			const distance = Math.sqrt(d);
			person.opacity = 1 - smoothstep(distance, 117, 141);
			person.depth = distance / size;
			let level = 0;
			while (person.depth >= ranges[level]) level++;
			person.level = level;
			const limit = ranges[level];
			person.morph = Number.isFinite(limit) ? smoothstep(person.depth, 0.854*limit, limit) : 0;
			visible.push(person);
		}
		visible.sort((a, b) => a.level - b.level || a.model - b.model || a.id - b.id);
		let near = 8 / size;
		passer.id = -1;
		for (const person of visible) {
			const model = models[person.model];
			if (!crowd.append(person, model, person.level, time, day, shadow)) break;
			// すでに描いた最寄りの歩行者だけ。同じ歩行クリップの一周期に二度着地する。
			if (person.mode === walk && person.rest < 0.3 && person.depth < near) {
				near = person.depth;
				passer.id = person.id + 4;
				passer.x = person.x;
				passer.y = person.y;
				passer.z = person.z;
				passer.beat = (person.distance / (model.stride * person.depthScale) + person.offset) * 2;
			}
			if (person.depth < 72) shadow(person.x, person.y, person.z, person.yaw, 1.12, 0.81);
		}
		crowd.flush();
		return passer.id < 0 ? null : passer;
	};
}
