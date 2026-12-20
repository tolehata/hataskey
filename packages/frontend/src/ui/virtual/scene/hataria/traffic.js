/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { TRACK } from '../../logic/hataria-blocks.js';
import { Facades, CABIN, ENGINE, LAMP } from './facades.js';

const steel = 0x384855;
const alloy = 0x697985;
const ceramic = 0xd5d7cf;
const amber = 0xf8b365;
const cyan = 0x99d6ec;

// 箱形の車体の角だけを丸め、継ぎ目のゴムと車輪は奥へ引っ込める。
// 前後は断面を細めながら斜めに落とし、張り出した運転席を作る。
function express(rail, mat) {
	const cars = new Facades();
	const graphite = 0x151c21;
	const ivory = 0xd6b994;
	const copper = 0x9b6642;
	function shell(x, halfLength, isCab) {
		const profile = [
			[0.23, 0.63], [0.35, 0.83], [0.67, 0.84], [1.28, 0.8],
			[1.47, 0.72], [1.58, 0.48], [1.58, -0.48], [1.47, -0.72],
			[1.28, -0.8], [0.67, -0.84], [0.35, -0.83], [0.23, -0.63],
		];
		const colors = [alloy, ivory, graphite, alloy, ivory, alloy, ivory, alloy, graphite, ivory, alloy, graphite];
		const taper = [0.63, 0.94, 0.994, 0.994, 0.94, 0.63];
		const sections = [-1, -0.935, -0.76, 0.76, 0.935, 1];
		const rings = sections.map((val, j) => {
			const nose = isCab && j > 3;
			const k = nose && j === 5 ? 0.4 : taper[j];
			return profile.map(([y, z]) => [x + halfLength * val, 0.68 + (y - 0.68) * k, z * k]);
		});
		for (let i = 0; i < profile.length; i++) {
			const j = (i + 1) % profile.length;
			for (let r = 1; r < rings.length; r++) {
				const front = isCab && r >= 4 && i >= 3 && i <= 7;
				cars.quad(rings[r - 1][i], rings[r][i], rings[r][j], rings[r - 1][j], front ? graphite : colors[i]);
			}
		}
		for (let i = 1; i < 11; i += 2) {
			cars.quad(rings[0][0], rings[0][i], rings[0][i + 1], rings[0][i + 2], graphite);
			cars.quad(rings[5][0], rings[5][i + 2], rings[5][i + 1], rings[5][i], ivory);
		}
	}
	for (let i = 0; i < 4; i++) {
		const x = (i - 1.5) * 4.16;
		shell(x, 2.04, i === 3);
		cars.block(x, 0.12, 0, 3.28, 0.23, 1.15, graphite);
		cars.block(x, 1.57, 0, 2.84, 0.084, 0.71, steel);
		cars.block(x, 1.65, 0, 1.43, 0.04, 0.47, alloy);
		for (const side of [-1, 1]) {
			cars.block(x, 0.51, side * 0.831, 3.63, 0.092, 0.048, copper);
			cars.block(x, 0.694, side * 0.836, 3.71, 0.088, 0.058, 0x282e2e);
			cars.block(x, 1.37, side * 0.797, 3.51, 0.033, 0.044, 0x76644d, LAMP);
			cars.block(x, 1.31, side * 0.821, 3.6, 0.081, 0.061, graphite);
			cars.block(x, 0.39, side * 0.856, 2.67, 0.032, 0.025, 0x745841, LAMP);
			for (const end of [-1, 1]) {
				cars.block(x + end * 1.73, 0.45, side * 0.82, 0.266, 0.83, 0.093, alloy);
				cars.block(x + end * 1.73, 0.88, side * 0.869, 0.144, 0.28, 0.025, 0x172128);
				cars.block(x + end * 1.24, 0.068, side * 0.51, 0.55, 0.21, 0.35, graphite);
			}
			for (let j = 0; j < 6; j++) {
				const v = x + (j - 2.5) * 0.554;
				const tint = [0xe19148, 0x806044, 0xc9894b, 0xe6af74, 0xab643c, 0xd29162, 0x997049][(j + i * 3) % 7];
				// 木の隙間からも見える遠景。室内灯は上辺の乳白から座席の影へ落とす。
				// 車体に埋もれる箱の裏側は描かず、客室の窓は進行方向にかかわらず外表だけを張る。
				const left = v - side * 0.214, right = v + side * 0.214;
				const z = side * 0.849;
				cars.wash([left, 0.816, z], [right, 0.816, z], [right, 1.219, z], [left, 1.219, z],
					tint, LAMP, 0.54, 0.49, 0.94, 0.99);
				const lip = z + side * 0.006;
				cars.wash([left, 1.173, lip], [right, 1.173, lip], [right, 1.221, lip], [left, 1.221, lip],
					0xd9b17c, LAMP, 0.76, 0.77, 1, 1.06);
				cars.block(v - 0.25, 0.742, z, 0.096, 0.53, 0.067, graphite);
				// 椅子と人影の輪郭を一段手前に重ねる。
				const seat = z + side * 0.013;
				const px = v - 0.127;
				cars.quad([px - side * 0.063, 0.814, seat], [px + side * 0.063, 0.814, seat],
					[px + side * 0.049, 0.968, seat], [px - side * 0.053, 0.973, seat], 0x423c37);
				if ((j + i) % 3 !== 0) {
					const a = v + 0.026 + 0.019 * Math.sin(i + j * 2.13);
					const neck = 0.934 + 0.044 * Math.cos(j - i * 1.93);
					const head = a + side * 0.019;
					cars.quad([a - side * 0.099, 0.812, seat], [a + side * 0.091, 0.812, seat],
						[a + side * 0.056, neck + 0.012, seat], [a - side * 0.057, neck + 0.012, seat], graphite);
					cars.quad([head - side * 0.032, neck, seat], [head + side * 0.043, neck, seat],
						[head + side * 0.052, neck + 0.105, seat], [head - side * 0.051, neck + 0.113, seat], 0x3e3330);
				}
			}

		}
		if (i < 3) cars.block(x + 2.08, 0.36, 0, 0.41, 1.03, 1.25, graphite, 0, 0, 0.14);
	}
	for (const side of [-1, 1]) {
		cars.block(8.318, 0.553, side * 0.281, 0.139, 0.124, 0.21, 0xeecc94, ENGINE);
		// 前照灯の反射板、端部の斜めの風防と窓下の連続した帯。
		cars.block(8.007, 0.631, side * 0.666, 0.422, 0.067, 0.088, 0xc79250, ENGINE);
		cars.block(7.886, 0.96, side * 0.799, 0.337, 0.39, 0.067, 0x1f3043);
		cars.block(7.935, 1.153, side * 0.811, 0.266, 0.081, 0.055, 0xc2e6eb, LAMP);
		cars.block(-8.26, 0.68, side * 0.41, 0.091, 0.094, 0.1, 0xff4421, ENGINE);
	}
	const train = cars.mesh(rail, mat);
	train.name = 'HATARIA / express';
	return train;
}

function railway(parent, mat, fixed) {
	const rail = new THREE.Group();
	const rise = TRACK.rise + 0.024;
	const span = Math.hypot(1, TRACK.depth, rise);
	rail.position.set(0, TRACK.y + 3.1, TRACK.z - 48.5);
	rail.rotation.set(0, -Math.atan(TRACK.depth), Math.asin(rise / span), 'YXZ');
	parent.add(rail);

	const overpass = new Facades();
	const piers = new Facades();
	// 陰になった箱桁、鋼板の小口、上下フランジ、点検用の細い手すり。
	overpass.block(0, -0.86, 0, 690, 0.62, 1.22, 0x58686e);
	overpass.block(0, -0.96, 0, 690, 0.118, 1.52, 0x869297);
	overpass.block(0, -0.29, 0, 690, 0.19, 2.26, 0x9a9287);
	for (const side of [-1, 1]) {
		overpass.block(0, -0.68, side * 0.668, 690, 0.091, 0.065, 0x879393);
		overpass.block(0, -0.08, side * 0.619, 690, 0.15, 0.096, 0xc4c6bc);
		overpass.block(0, 0.085, side * 1.041, 690, 0.037, 0.049, 0x747c7c);
	}
	for (let i = -6; i < 7; i++) {
		const x = (i + 0.5) * 85;
		const y = rail.position.y + x * rise;
		const z = rail.position.z + x * TRACK.depth;
		piers.block(x, -78, z, 1.43, y + 76.6, 1.95, 0x9a978b, 0, 0, 0.29);
		piers.block(x, -67, z + 0.98, 0.34, y + 63, 0.12, 0x596069);
		for (const side of [-1, 1]) {
			const u = x + side * 0.51, v = z + 1.048;
			piers.block(u, -64, v, 0.159, y + 61.5, 0.141, 0x715a47);
			// 曲線を描く張り出しに沿って、明るい縁と陰になったリブを別々に立てる。
			const rim = t => side * (0.65 + t * t * 3.36);
			for (let j = 0; j < 7; j++) {
				const a = j / 7, b = (j + 1) / 7;
				const h = y - 5.5 + a * 4.35, k = y - 5.5 + b * 4.35;
				const ax = x + rim(a), bx = x + rim(b);
				const l = ax + Math.min(side * 0.53, 0), r = ax + Math.max(side * 0.53, 0);
				const delta = bx - ax;
				piers.quad([l, h, v], [r, h, v], [r + delta, k, v], [l + delta, k, v], 0x817566);
				piers.quad([l, h, v + 0.08], [l + 0.116, h, v + 0.08], [l + delta + 0.116, k, v + 0.08], [l + delta, k, v + 0.08], 0x373c3e);
			}
		}
		for (let h = y - 4.72; h > -21; h -= 5.86) {
			piers.block(x, h, z, 1.71, 0.22, 2.33, 0x4c504d, 0, 0, 0.19);
			piers.block(x, h - 0.16, z + 1.1, 0.137, 0.173, 0.109, 0xdf924a, LAMP);
		}
		for (let j = 0; j < 4; j++) {
			piers.block(x, y - 3.12 + j * 0.55, z, 1.76 + j * 0.69, 0.59, 1.99, j === 3 ? steel : alloy, 0, 0, 0.18);
		}
	}
	for (let x = -149; x < 149; x += 2.5) {
		overpass.block(x, -0.89, 0, 0.098, 0.63, 1.51, steel);
		overpass.block(x, -0.14, 1.045, 0.04, 0.24, 0.043, alloy);
		if (x % 10 === 1 || x % 10 === -9) overpass.block(x, -0.406, 1.11, 0.39, 0.091, 0.068, 0xe69f60, ENGINE);
	}
	// 駅舎の奥へ伸びる第二の軌道と、間に見えるホーム。
	overpass.block(113, -0.52, 8, 74, 0.77, 14, alloy);
	overpass.block(113, 0.24, 10.3, 72, 4.3, 7, steel, CABIN, 876);
	overpass.block(113, 4.57, 8.1, 78, 0.4, 13, ceramic);
	overpass.block(113, 4.38, 2, 76, 0.16, 0.24, amber, LAMP);
	overpass.block(180, -8.5, 16, 278, 1.2, 4, alloy);
	// 高架を越える時に見える継ぎ目と集電レール。
	for (const sign of [-1,1]) {
		overpass.block(180,-7.32,16+sign*0.82,278,0.16,0.148,ceramic);
		overpass.block(180,-7.46,16+sign*2,278,0.18,0.16,steel);
		overpass.block(180,-7.98,16+sign*2.024,278,0.071,0.076,amber,LAMP);
	}
	for(let x=43;x<318;x+=1.27) {
		overpass.block(x,-7.31,16,0.28,0.076,2.57,steel);
		overpass.block(x,-8.32,18.02,0.11,0.91,0.15,alloy);
	}
	for (let x = 78; x < 150; x += 7) overpass.block(x, 0.21, 3.7, 0.32, 4.51, 0.35, ceramic);
	const bridge = overpass.mesh(fixed ? parent : rail, mat);
	const supports = piers.mesh(parent, mat);
	if (fixed) {
		// 区画の判定は街と同じ座標系で行う。動く列車だけは傾いた線路に乗せたままにする。
		rail.updateMatrix();
		bridge.geometry.applyMatrix4(rail.matrix);
		bridge.name = 'HATARIA / viaduct';
		supports.name = 'HATARIA / piers';
		fixed.push(bridge, supports);
	}

	const train = express(rail, mat);
	train.scale.set(1.32, 1.38, 1.14);
	const ground = new THREE.Vector3();
	return time => {
		const phase = (time % 80) / 80;
		const distance = 690 * phase - 86.2 * Math.sin(Math.PI * 2 * phase);
		train.position.x = ((345 + 14.8 + distance) % 690 + 690) % 690 - 345;
		return train.getWorldPosition(ground);
	};
}

// 円形断面を押しつぶした滑らかな船殻。窓列、竜骨、甲板や整備区画は船体に重ねる。
function vessel(parent, mat, detailed) {
	const hull = new Facades();
	const cross = [[-220, 0.05], [-218, 0.64], [-185, 0.98], [-112, 1], [61, 0.88], [141, 0.71], [196, 0.39], [221, 0.015]];
	const segments = detailed ? 24 : 7;
	const point = ([x, scale], j) => {
		const angle = 2 * Math.PI * j / segments;
		return [x, 21 * scale * Math.cos(angle), 44 * scale * Math.sin(angle)];
	};
	for (let i = 1; i < cross.length; i++) {
		for (let j = 0; j < segments; j++) {
			const a = cross[i - 1], b = cross[i];
			const tint = Math.cos(2 * Math.PI * (j + 0.5) / segments) > 0 ? 0x9faeba : 0x4e616a;
			hull.quad(point(a, j), point(a, j + 1), point(b, j + 1), point(b, j), tint);
		}
	}
	// 小型艇では船体と窓列、尾灯だけを残す。大型船の細部は通過時の一隻に限定する。
	if (!detailed) {
		for (const side of [-1, 1]) hull.block(-19, -4, side * 39, 257, 8, 12, steel, CABIN, 19 + side);
		hull.block(-218, -5, 0, 6, 8, 44, cyan, ENGINE);
		return hull.mesh(parent, mat);
	}
	for (const side of [-1, 1]) {
		hull.block(-143, -7, 43 * side, 167, 13, 24, steel, CABIN, 21 + side, 10);
		hull.block(-126, 6, 43 * side, 139, 2, 23, alloy, 0, 0, 9);
		hull.block(-227, -5, 43 * side, 1.1, 7, 12, cyan, ENGINE);
		hull.block(-127, -5, 55 * side, 138, 0.72, 0.85, cyan, ENGINE);
		hull.block(44, -6, 34 * side, 206, 9, 17, steel, CABIN, 35 + side, 7);
		hull.block(39, -5.3, 42.5 * side, 171, 0.38, 0.42, amber, ENGINE);
		hull.block(-37, -23, 9 * side, 276, 8, 11, steel, CABIN, 96, 4);
	}
	hull.block(-92, 14, 0, 186, 12, 39, alloy, CABIN, 88, 16);
	hull.block(-112, 23, 0, 106, 8, 23, ceramic, CABIN, 212, 10);
	for (let i = 0; i < 32; i++) {
		const x = i * 9 - 181;
		hull.block(x, -23.6, 0, 6, 1.8, 21, i % 4 === 0 ? alloy : steel);
		hull.block(x, -24.03, 0, 3.6, 0.51, 2, i % 3 === 0 ? cyan : amber, LAMP);
		for (const side of [-1, 1]) {
			hull.block(x, -9, side * (i < 14 ? 51 : 39), 1.3, 16, 8.8, alloy);
			hull.block(x, -13.6, side * 24, 7.6, 5.6, 13, i % 4 ? steel : alloy, CABIN, i * 312);
		}
	}
	return hull.mesh(parent, mat);
}

export function createTraffic(parent, mat, hullMaterial, fixed = null) {
	const railwayAt = railway(parent, mat, fixed);
	const liner = vessel(parent, hullMaterial, true);
	const craft = vessel(parent, mat, false);
	parent.remove(craft);
	const traffic = new THREE.InstancedMesh(craft.geometry, mat, 72);
	traffic.frustumCulled = false;
	traffic.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
	parent.add(traffic);
	const model = new THREE.Object3D();
	const place = (x, y, z, length, yaw = 0, climb = 0) => {
		model.position.set(x, y, z);
		model.rotation.set(0, yaw, climb, 'YXZ');
		model.scale.setScalar(length / 440);
		model.updateMatrix();
		traffic.setMatrixAt(traffic.count++, model.matrix);
	};
	return (time, events, quality) => {
		traffic.count = 0;
		const crossing = events.find(e => e.kind === 'liner');
		const fleet = events.find(e => e.kind === 'fleet');
		liner.visible = Boolean(crossing);
		if (crossing) {
			const x = (crossing.progress - 0.5) * 1080;
			liner.position.set(x, 129, -382);
			liner.rotation.set(-0.06, -0.097, 0.055);
			for (let i = 0; i < 6; i++) place(x + 170 - i * 56, 115 + i * 3, -314 + i * 1.3, 12 + i * 1.8);
		}
		if (fleet) {
			for (let i = 0; i < 10; i++) {
				const side = (i % 2) * 2 - 1;
				place((fleet.progress - 0.5) * 837 - i * 14, 156 + side * (14 + i * 5), -282 - i * 27, 117 - i * 9);
			}
		}
		for (let i = 0; i < 5; i++) place(-209, 11, -90 + i * 25, i % 2 ? 25 : 45);
		// 貨物船は埠頭から離陸。巡回中、軌道付近では高いレーンにも入る。
		const lift = time % 55;
		place(-195 + lift * lift * 0.25, 10 + lift * 5.1, -74, 29, 0, 0.27);
		for (let i = 0; i < 16 + quality.particles * 29; i++) {
			const side = (i % 2) * 2 - 1;
			const x = side * (((i * 399 + time * (9.1 + i % 9)) % 1600) - 800);
			const y = i % 5 === 0 ? 245 + i * 14 : 108 + (i * 53) % 140;
			place(x, y, 114 - (i * 71) % 687, 4.6 + (i * 37 % 18), side > 0 ? 0 : Math.PI);
		}
		traffic.instanceMatrix.needsUpdate = true;
		return { train: railwayAt(time), liner: crossing ? liner.position : null };
	};
}
