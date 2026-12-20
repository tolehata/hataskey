/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { attribute, clamp, mix, normalWorld, smoothstep, texture, uv, varying, vec3 } from 'three/tsl';
import { createRng } from '../../logic/rng.js';
import { span } from './light-field.js';
import { marketPlots, pavilionBays } from './market-layout.js';

const { cos, sin, PI } = Math;
const ground = -70;
const leaves = [
	[0x3d734c, 0x548450, 0x87a653, 0x659043],
	[0x256253, 0x347957, 0x4c9159, 0x74a465],
	[0x53743d, 0x728b42, 0x97a54e, 0x81a247],
	[0x30664a, 0x487847, 0x639852, 0x7ea066],
];

// 枝先の葉を濃淡つきで焼く。見上げても真上から見ても幹と葉の隙間が残るよう、
// 同じ模様を奥行きと傾きが異なる小枝ごとに配置する。透過ソートは不要。
function sprayTexture() {
	const rng = createRng(42724);
	const size = 256, data = new Uint8Array(size * size * 4);
	const dab = (x, y, a, l, w, value, twig) => {
		const c = cos(a), s = sin(a);
		for (let j = Math.max(0, Math.floor(y - l)); j <= Math.min(size - 1, y + l); j++) {
			for (let i = Math.max(0, Math.floor(x - l)); i <= Math.min(size - 1, x + l); i++) {
				const v = ((i - x) * c + (j - y) * s) / l;
				const h = ((j - y) * c - (i - x) * s) / w;
				if (Math.abs(h) > 1 - v * v) continue;
				const k = (j * size + i) * 4;
				// 裏返る葉の主脈と縁。遠景ではミップに溶け込み、輪郭だけが残る。
				const rib = Math.abs(h) < 0.17 && !twig;
				const light = value * (rib ? 1.21 : h > 0 ? 1.06 : 0.69) * (0.93 + v * 0.19);
				data[k] = Math.min(255, light * (twig ? 227 : 207 + 39 * v + (rib ? 42 : 0)));
				data[k + 1] = Math.min(255, light * (twig ? 102 : 244));
				data[k + 2] = Math.min(255, light * (twig ? 69 : 189 - 37 * v));
				data[k + 3] = 255;
			}
		}
	};
	for (let branch = 0; branch < 24; branch++) {
		const a = 2.4 * branch + rng() * 0.25, r = 39 + 67 * rng();
		const x = 127 + cos(a) * r, y = 123 + sin(a) * r;
		const len = Math.hypot(x - 127, y - 46);
		dab((127 + x) / 2, (46 + y) / 2, Math.atan2(y - 46, x - 127), len * 0.49, 1.18, 0.45, true);
		const value = 0.32 + 0.41 * rng() + y * 0.0012;
		for (let j = 0; j < 77; j++) {
			const t = rng() * 2 * PI;
			const u = x + cos(t) * rng() * 31, v = y + sin(t) * rng() * 28;
			if (Math.hypot(u - 127, v - 127) > 119) continue;
			dab(u, v, t + 0.76 * rng(), 3.1 + rng() * 5.1, 1.32 + rng() * 2.06, value * (0.7 + 0.79 * rng()), false);
		}
	}
	const tex = new THREE.DataTexture(data, size, size);
	tex.magFilter = THREE.LinearFilter;
	tex.minFilter = THREE.LinearMipmapLinearFilter;
	tex.generateMipmaps = true;
	tex.needsUpdate = true;
	return tex;
}

// 枝の重なる樹冠の下を暗く、外に向いた新葉だけ黄緑にする。
// 木全体の色に加え、葉のまとまりごとに四隅の明るさを変える。
export function streetGroves(g, map, parent, sky) {
	const random = createRng(18271);
	const { width, height, data } = map.image;
	const step = span / width;
	const col = x => Math.floor(x / step + width / 2);
	const row = z => Math.floor(z / step + height / 2);
	const clear = (x, z, r) => {
		for (let j = row(z - r); j <= row(z + r); j++) {
			for (let i = col(x - r); i <= col(x + r); i++) if (data[4 * (j * width + i)]) return false;
		}
		return true;
	};
	const plots = new Set();
	// 補完された住宅は高さマップにまだ反映されていない。中庭の渡り廊下の
	// 寸法から、両翼の間の空地だけを拾う。壁側の植え込みは道路から離す。
	const p = g.positions;
	for (let i = 0; i < g.quadCount * 12; i += 12) {
		if (p[i + 1] !== ground || Math.abs(p[i + 3] - p[i]) !== 9 || Math.abs(p[i + 7] - ground - 5.6) > 0.001) continue;
		const x = Math.round((p[i] + p[i + 3]) / 64) * 32;
		const z = Math.round(p[i + 2] / 32) * 32;
		if (Math.abs(x) < 285 && z > -256 && z < 145) plots.add(x * 1024 + z + 512);
	}

	const blade = createRng(97136);
	const positions = [], indices = [], colors = [], texCoords = [];
	const dye = new THREE.Color();
	function crown(x, y, z, r, tall, tones, large) {
		const count = large ? 25 : r > 1.6 ? 19 : 8;
		const turn = blade() * 2 * PI;
		for (let i = 0; i < count; i++) {
			const a = turn + 2.39996 * i;
			const t = (i + 0.3) / count;
			const reach = Math.sqrt(1 - (t - 0.5) ** 2 * 3.51) * (0.34 + blade() * 0.41);
			const cx = x + cos(a) * r * reach, cz = z + sin(a) * r * reach;
			const cy = y + (t * 1.33 - 0.56) * tall;
			const w = r * (0.389 + blade() * 0.36);
			const slope = i % 3 === 0 ? 0.19 + blade() * 0.42 : 1.057 + blade() * 0.755;
			const angle = a + blade() * 0.6;
			const h = Math.min(tall * 0.73, w * 1.38);
			const start = positions.length / 3;
			const gain = 0.28 + 0.71 * t + blade() * 0.21;
			dye.set(tones[(i + (t > 0.6 ? 2 : 0)) % 4]);
			for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
				const along = h * cos(slope) * v;
				positions.push(cx + u * w * sin(angle) + along * cos(angle), cy + v * h * sin(slope), cz - u * w * cos(angle) + along * sin(angle));
				texCoords.push((u + 1) / 2, (v + 1) / 2);
				const reach = 0.5 + 0.5 * (u * sin(angle) + v * cos(angle) * cos(slope));
				const k = gain * (0.86 + 0.39 * v + 0.23 * reach);
				colors.push(dye.r * k * (0.84 + 0.69 * t), dye.g * k, dye.b * k * (1.19 - 0.32 * t));
			}
			indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
		}
	}
	function tree(x, z, r, rich) {
		const tones = leaves[Math.floor(random() * leaves.length)];
		const y = ground + 2.42 + r * (0.964 + random() * 0.42);
		const lean = (random() - 0.5) * 0.41;
		// 主幹を徐々に絞る。幹を囲む緑地も、道路に面した側は低く保つ。
		const trunk = (i, t) => {
			const a = i * PI / 2;
			const d = (0.104 + r * 0.033) * (1 - 0.61 * t);
			return [x + d * cos(a) + lean * t, ground + t * (y - ground), z - d * sin(a)];
		};
		for (let i = 0; i < 4; i++) g.quad(trunk(i, 0), trunk(i + 1, 0), trunk(i + 1, 1), trunk(i, 1), i === 1 ? 0x85674d : 0x53463d);
		crown(x + lean, y, z, r, r * (0.78 + 0.48 * random()), tones, rich);
		if (!rich) return;
		g.block(x, ground, z, 1.43, 0.16, 4.66, 0x5b6157, 0, 0, 0.27);
		for (let i = 0; i < 3; i++) {
			const a = 2.094 * i + x + z;
			crown(x + lean + 0.611 * r * cos(a), y + r * (random() * 0.77 - 0.546),
				z + 0.73 * r * sin(a), r * (0.45 + 0.128 * random()), 0.617 * r, tones, false);
			crown(x + 0.14 * cos(a), ground + 0.436, z + 1.36 * (i - 1), 0.786, 0.433 + random() * 0.34, tones, false);
		}
	}

	// 幹は歩行者の外側。交差点、灯柱、駅入口と車道が曲がる区間には間を空ける。
	for (const side of [-1, 1]) {
		for (let i = 0; i < 37; i++) {
			const z = -37 - i * 6 + 0.64 * (random() - 0.5);
			if (Math.abs(z + 115) < 11 || Math.abs(z - 32 * Math.round((z - 16) / 32) - 16) < 3.7) continue;
			const bend = z < -121 && z > -151 ? 1.41 : z < -181 && z > -216 ? 0.97 : 0;
			const x = side * (6.371 + random() * 0.41) - bend;
			// 車道が西へ寄る所でも既設灯の柱は x=±4.9 に残っている。
			if (Math.abs(Math.abs(x) - 4.9) < 1.05 && Math.abs((z + 79) / 12 - Math.round((z + 79) / 12)) < 0.23) continue;
			if (clear(x, z, 1.44)) tree(x, z, 2.59 + random() * 0.564, true);
			const station = 153 + side * 6.49;
			if (z > -97 && clear(station, z, 2.1)) tree(station, z, 2.33 + 0.52 * random(), false);
		}
		for (let x = -15; x > -155; x -= 7.24) {
			if (Math.abs(x - 32 * Math.round((x - 16) / 32) - 16) < 3.7) continue;
			const z = -115 + side * 6.23;
			if (clear(x, z, 1.98)) tree(x, z, 2.31 + random() * 0.58, false);
		}
	}
	for (const key of plots) {
		const x = Math.round(key / 1024 - 0.5);
		const z = key - x * 1024 - 512;
		if (Math.abs(z + 115) < 17) continue;
		tree(x + 0.89, z + 3.73, 2.07, false);
		tree(x + 1.039, z + 8.54, 2.34, false);
	}
	// 温室の鉢と街路樹。手前は実際に反った大葉、枝の内側は小葉をまとめた層。
	// 街区や車道の植栽に重ね、別のマテリアルや描画呼び出しを増やさない。
	for (const { side, x, z, i, style, type, width } of marketPlots()) {
		const tones = leaves[(style+i)%leaves.length];
		if (!(i%2)) {
			const u = x - side*0.261, v = -115 + side*5.87;
			crown(u,ground+3.06,v,0.881,0.812,tones,true);
			for (const k of [-1,1]) crown(u+0.601*k,ground+2.682+k*0.171,v+side*0.084,
				0.679,0.565,tones,false);
			for (let j=-1; j<=1; j++) crown(x+0.747*j,ground+0.763,v,0.515,0.391,tones,false);
		}
		if (type !== 'greenhouse') continue;
		for (const bay of pavilionBays(width-0.41)) {
			if (bay.i===2) continue;
			const u = x-side*bay.x;
			const form = (bay.i+i)%3;
			const foliage = leaves[(bay.i+style)%leaves.length];
			crown(u, ground+1.632+0.151*form+0.094*cos(bay.x*5),z-side*1.44,
				0.765-form*0.082,0.589+0.218*form,foliage,false);
			crown(u, ground+3.996+sin(bay.i*0.78)*0.78,z-side*1.89,0.825,0.44,foliage,false);
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setIndex(indices);
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(texCoords, 2));
	geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	const mapLeaves = sprayTexture();
	const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.28 });
	const coord = varying(uv()).setInterpolation('perspective', 'centroid');
	const spray = texture(mapLeaves, clamp(coord,0,1));
	const tint = clamp(varying(attribute('color','vec3')).setInterpolation('perspective', 'centroid'),0,1.4);
	const exposure = smoothstep(-0.67, 0.85, normalWorld.y).mul(0.65).add(0.69);
	const daylight = mix(vec3(0.269,0.314,0.272), vec3(1.34,1.18,1.19), sky.day);
	material.colorNode = tint.mul(spray.rgb).mul(daylight).mul(exposure);
	material.opacityNode = spray.a;
	material.addEventListener('dispose', () => mapLeaves.dispose());
	const mesh = new THREE.Mesh(geometry, material);
	mesh.name = 'HATARIA / street trees';
	// 一列の街路樹を交差点単位でまとめない。道路の片側だけ見える時の葉の重ね描きを抑える。
	mesh.userData.visibilityCell = 10;
	parent.add(mesh);
	return mesh;
}
