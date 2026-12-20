/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { attribute, mix, smoothstep, texture, vec3 } from 'three/tsl';
import { createRng } from '../../logic/rng.js';

const TAU = Math.PI * 2;
const clamp = x => Math.max(0, Math.min(1, x));
const byte = x => Math.round(clamp(x) * 255);
const blend = (a, b, t) => a + t * (b - a);
const curve = t => t * t * (3 - 2 * t);
const ease = (a, b, t) => curve(clamp((t - a) / (b - a)));

// 格子の周期は2のべき乗。岩肌、木の皮、水の乱れで同じ標本を異なる縮尺で重ねる。
function noiseGrid(seed) {
	const sample = createRng(seed);
	const grid = Float32Array.from({ length: 256 * 256 }, () => sample() - 0.5);
	return (x, y, nx, ny = nx) => {
		x *= nx;
		y *= ny;
		const u = Math.floor(x), v = Math.floor(y);
		const i = u & (nx - 1), j = (u + 1) & (nx - 1);
		const k = (v & (ny - 1)) * 256, l = ((v + 1) & (ny - 1)) * 256;
		const t = curve(x - u);
		return blend(blend(grid[k + i], grid[k + j], t), blend(grid[l + i], grid[l + j], t), curve(y - v));
	};
}

export function gardenMaps() {
	const noise = noiseGrid(66179);
	const rng = createRng(16773);
	const textures = [];
	function map(n, data, name, color = false) {
		const result = new THREE.DataTexture(data, n, n);
		result.name = name;
		if (color) result.colorSpace = THREE.SRGBColorSpace;
		result.wrapS = result.wrapT = THREE.RepeatWrapping;
		result.magFilter = THREE.LinearFilter;
		result.minFilter = THREE.LinearMipmapLinearFilter;
		result.generateMipmaps = true;
		result.anisotropy = 4;
		result.needsUpdate = true;
		textures.push(result);
		return result;
	}

	const n = 512;
	const stone = new Uint8Array(n * n * 4), relief = new Uint8Array(stone.length), bark = new Uint8Array(stone.length);
	const grain = new Uint8Array(stone.length);
	for (let i = 0; i < n * n; i++) {
		const u = (i % n) / n, v = Math.floor(i / n) / n, at = i * 4;
		const silt = rng() - 0.5;
		const cloud = noise(u, v, 4), stain = noise(u + 0.173, v, 8);
		const dust = noise(u, v, 128), sand = noise(u, v, 256);
		const creases = noise(u, v, 32), chips = noise(u, v, 64);
		const x = u + 0.072 * cloud + 0.023 * creases + 0.007 * dust;
		const y = v + 0.075 * stain + 0.027 * noise(u, v, 16) + 0.009 * chips;
		const seam = Math.abs(noise(x, y, 4, 16));
		const cut = 1 - ease(0.003, 0.047, seam + 0.025 * dust);
		const quartz = 1 - ease(0.002, 0.021, Math.abs(noise(x + y, y, 8) + sand * 0.018));
		const grit = 0.22 * dust + 0.18 * sand + 0.17 * silt + 0.14 * chips;
		const stoneTone = 0.389 + cloud * 0.11 + stain * 0.116 + creases * 0.108 + grit + quartz * 0.169 - cut * 0.19;
		const wet = ease(-0.34, 0.28, noise(x, y, 16, 4) + 0.27 * grit);
		stone[at] = byte(stoneTone * (1 - wet * 0.34) + stain * 0.073);
		stone[at + 1] = byte(stoneTone * (1 - wet * 0.28) + 0.009);
		stone[at + 2] = byte(stoneTone * (0.94 - wet * 0.17) - stain * 0.047);
		stone[at + 3] = 255;
		// 赤は高低、緑は濡れた面の粗さ、青は苔の広がり、アルファは細い繊維の明度。
		relief[at] = byte(0.5 + grit * 0.86 + chips * 0.18 + creases * 0.27 - cut * 0.28 + quartz * 0.064);
		relief[at + 1] = byte(0.77 - wet * 0.5 + grit * 0.47);
		relief[at + 2] = byte(0.48 + noise(x, y, 8) * 0.59 + creases * 0.38 + chips * 0.24 + grit + cut * 0.09);
		relief[at + 3] = byte(0.49 + grit * 1.89 + stain * 0.42 + noise(x, y, 64, 128) * 0.47);
		// 縦に裂けた樹皮。溝の両側に細く巻いた明るい皮を残す。
		const fx = u + noise(u, v, 8, 4) * 0.039 + noise(u, v, 32, 8) * 0.012 + dust * 0.004;
		const ridge = Math.abs(noise(fx, v, 32, 4) + 0.23 * noise(fx, v, 64, 16) + 0.07 * sand);
		const lift = ease(0, 0.086, ridge) - ease(0.073, 0.16, ridge) * 0.39;
		const flake = noise(fx, v, 128, 32) * 0.24 + grit * 0.75 + cloud * 0.22;
		// 幹を這う薄い地衣類や、黒ずんだ縦の亀裂と剥がれた灰褐色の皮。
		const lichen = ease(0.206, 0.382, stain + 0.31 * creases + 0.39 * grit + 0.16 * sand);
		const plate = ease(0.12, 0.36, noise(fx, v, 16, 8) + 0.17 * flake);
		const tint = 0.399 + lift * 0.54 + flake + 0.14 * plate;
		bark[at] = byte(tint * 1.016 + 0.071 * lichen);
		bark[at + 1] = byte(tint - 0.028 + 0.18 * lichen + 0.042 * plate);
		bark[at + 2] = byte(tint * 0.91 + 0.08 * lichen + 0.044 * plate);
		bark[at + 3] = 255;
		grain[at] = byte(0.21 + lift * 0.52 + flake * 0.73 + 0.049 * lichen);
		// 同じテクスチャの空いているチャンネルに、製材した板の杢と石の鉱物斑を収める。
		const layers = Math.sin((u * 41 + cloud * 2.46 + stain * 0.63 + chips * 0.14) * TAU);
		grain[at + 1] = byte(0.52 + 0.23 * plate + 0.32 * cloud + 0.197 * layers + 0.28 * ridge - 0.087 + 0.24 * grit);
		grain[at + 2] = byte(0.5 + 0.51 * cloud + 0.35 * stain + grit * 1.36 - 0.18 * cut + quartz * 0.32);
		// 金物の酸化と石の目止め。マスクは色と粗さの両方で使う。
		grain[at + 3] = byte(0.52 + cloud * 0.42 + stain * 0.57 - cut * 0.23 + flake * 0.41 + 0.18 * layers + 1.76 * grit);
	}
	const m = 256;
	const foam = new Uint8Array(m * m * 4);
	for (let i = 0; i < m * m; i++) {
		const u = (i % m) / m, v = Math.floor(i / m) / m;
		const x = u + noise(u, v, 4) * 0.17 + noise(u, v, 32) * 0.027;
		const y = v + noise(v, u, 8) * 0.13;
		foam[i * 4] = byte(0.5 + noise(x, y, 8) * 0.78 + noise(x, y, 16) * 0.42 + noise(x, y, 64) * 0.22);
		foam[i * 4 + 1] = byte(0.5 + noise(x, y, 32, 8) * 0.77 + noise(x, y, 64, 32) * 0.45);
		foam[i * 4 + 2] = byte(0.5 + noise(x, y, 64) * 0.79 + noise(x, y, 128) * 0.63 + (rng() - 0.5) * 0.28);
		// 水膜の皺。途切れた筋が湾曲するところだけ強く日光を拾う。
		const wrinkle = noise(x, y, 16, 8) + noise(x + 0.31, y, 32, 16) * 0.38 + 0.14 * noise(x, y, 64);
		foam[i * 4 + 3] = byte(1 - ease(0.009, 0.113, Math.abs(wrinkle)));
	}
	// 逆光で透ける細い支脈、主脈、葉の縁。日陰の小葉はミップで自然に均す。
	const leaf = new Uint8Array(128 * 128 * 4);
	for (let i = 0; i < 128 * 128; i++) {
		const x = (i % 128 + 0.5) / 128, y = (Math.floor(i / 128) + 0.5) / 128;
		const u = Math.abs(2 * x - 1), grit = noise(x, y, 64);
		const cloud = noise(x, y, 4), cell = noise(x, y, 16), dust = noise(x, y, 128);
		const bend = Math.abs(2*x - 1 + 0.048 * Math.sin(y * TAU) * Math.sin(y * Math.PI));
		const warp = cell * 0.082 + grit * 0.05 + 0.097 * cloud;
		const phase = y * 8 - bend * (0.93 + y * 0.72 + 0.32 * bend) + warp + (x > 0.5 ? 0.091 : 0);
		const rib = Math.abs(Math.sin(Math.PI * phase));
		const fold = (1 - ease(0.027, 0.249, rib)) * (1 - u * 0.72);
		const vein = 1 - ease(0.012, 0.049 - y * 0.018, bend);
		const rim = ease(0.746, 1, u);
		const branch = Math.abs(Math.sin((u*9 + phase*1.77 + warp*3) * Math.PI));
		const web = (1 - ease(0.011, 0.313, branch)) * (1 - rib * 0.81);
		const tissue = 0.196 * cell + 0.132 * grit + 0.051 * dust + 0.35 * cloud;
		const fleck = ease(0.153, 0.411, cloud * 0.74 + cell * 0.33 + grit * 0.219 + rim * 0.081);
		const light = 0.687 + 0.16 * y - 0.152 * u + tissue + 0.201 * fold + 0.379 * vein + 0.103 * web;
		leaf[i * 4] = byte(light - fleck * 0.16);
		leaf[i * 4 + 1] = byte(0.457 + 0.183 * rib + 0.217 * rim + 0.56 * tissue + 0.118 * vein);
		leaf[i * 4 + 2] = byte(0.097 + 0.14 * web + 0.59 * rim + 0.342 * fold + 0.645 * vein);
		leaf[i * 4 + 3] = byte(0.288 + 0.168 * u + 0.28 * cloud + 0.284 * cell + 0.627 * fleck + 0.22 * vein);
	}
	return {
		leaf: map(128, leaf, 'garden / leaf'),
		stone: map(n, stone, 'garden / gneiss', true),
		relief: map(n, relief, 'garden / erosion'),
		bark: map(n, bark, 'garden / bark', true),
		grain: map(n, grain, 'garden / grain'),
		foam: map(m, foam, 'garden / eddies'),
		dispose: () => textures.forEach(t => t.dispose()),
	};
}

// 緯線を岩の層に合わせ、上端を磨耗させ、側面を削る。上面だけでなく亀裂にも苔を生やす。
export function createCrags(parent, maps) {
	const noise = noiseGrid(41896), random = createRng(25593);
	const pos = [], tri = [], tex = [], shade = [], growth = [], joins = [];
	const signedPow = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k);
	function place(x, y, z, a, b, c, rot, density) {
		const cols = a > 0.35 ? 15 : 8, rows = a > 0.35 ? 10 : 6;
		const start = pos.length / 3;
		const theta = random() * TAU, k = 0.66 + random() * 0.29;
		const shift = random() * 8, slope = (random() - 0.5) * 0.22;
		const pale = 0.73 + random() * 0.39;
		const cos = Math.cos(rot), sin = Math.sin(rot);
		const repeats = Math.max(1, Math.round((a + c) * 2.37));
		for (let j = 0; j <= rows; j++) {
			joins.push([start + j * (cols + 1), cols, j === 0 || j === rows]);
			const lat = j / rows * Math.PI - Math.PI / 2;
			const r = signedPow(Math.cos(lat), k), h = signedPow(Math.sin(lat), k);
			for (let i = 0; i <= cols; i++) {
				const u = i / cols, v = j / rows;
				const az = u * TAU;
				const lx = r * signedPow(Math.cos(az), k), lz = r * signedPow(Math.sin(az), k);
				const d = noise(lx * 0.331 + h * 0.24 + shift, lz * 0.291 + h * 0.14, 4);
				const seam = noise(lx * 0.15 + shift + d * 0.028, h * 0.26 + lz * 0.117, 16);
				const crack = 1 - ease(0.023, 0.098, Math.abs(seam));
				const depth = 1 + d * 0.26 + seam * 0.085 - crack * 0.062;
				const dx = (lx * depth + slope * h) * a;
				const dz = (lz * depth + Math.sin(theta) * h * 0.089) * c;
				const rise = Math.min(h, 0.831 + h * 0.022) + slope * lx * 0.51 + d * 0.084 + seam * 0.039;
				pos.push(x + dx * cos + dz * sin, y + b * rise, z - dx * sin + dz * cos);
				tex.push(shift + u * repeats, theta + v * Math.max(0.43, 2.2 * b));
				// 沢筋に沿って一段暗く濡れ、凸部は銀灰色に乾く。
				const corridor = Math.hypot(x + dx * cos + dz * sin + 2.35 + (y + b * rise) * 0.60,
					z - dx * sin + dz * cos + 3.78 + (y + b * rise) * 0.44);
				const wet = 1 - ease(0.18, 0.85, corridor + d * 0.17);
				const ambient = pale * (0.36 + 0.65 * ease(-0.48, 0.75, h)) * (1 - crack * 0.29) * (1 - 0.36 * wet);
				shade.push(ambient * (1 + d * 0.15), ambient, ambient * (0.94 - d * 0.22 + wet * 0.09));
				growth.push(0.23 + h * 0.43 + d * 0.59 + seam * 0.18 + crack * 0.15 + Math.min(0.17, density * 0.003) - 0.28 * wet, wet);
				if (j && i) {
					const p = start + j * (cols + 1) + i;
					if (j > 1) tri.push(p - cols - 2, p - 1, p - cols - 1);
					if (j < rows) tri.push(p - 1, p, p - cols - 1);
				}
			}
		}
		const point = (i, j) => new THREE.Vector3().fromArray(pos, 3 * (start + j * (cols + 1) + i));
		return {
			summit() {
				return point(Math.floor(random() * cols), rows - 1 - Math.floor(random() * rows * 0.14));
			},
			// 道側の凸凹に沿って地を這い、石の下端から垂れるつる用の点列。
			front(u) {
				const i = Math.round(cols * u);
				const path = [];
				for (let j = rows - 1; j >= Math.ceil(rows * 0.38); j--) {
					const p = point(i, j);
					p.z += 0.023;
					if (p.y > 0.063) path.push(p);
				}
				return path;
			},
		};
	}
	function finish() {
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
		geometry.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
		geometry.setAttribute('growth', new THREE.Float32BufferAttribute(growth, 2));
		geometry.setIndex(tri);
		geometry.computeVertexNormals();
		const n = geometry.attributes.normal, normal = new THREE.Vector3(), tmp = new THREE.Vector3();
		for (const [start, cols, pole] of joins) {
			// UVの継ぎ目と上下端で法線を揃える。光が当たっても分割線を残さない。
			const stride = pole ? 1 : cols;
			normal.set(0, 0, 0);
			for (let i = 0; i <= cols; i += stride) normal.add(tmp.fromBufferAttribute(n, start + i));
			normal.normalize();
			for (let i = 0; i <= cols; i += stride) n.setXYZ(start + i, normal.x, normal.y, normal.z);
		}
		const surface = new THREE.MeshStandardNodeMaterial({ vertexColors: true, bumpMap: maps.relief, bumpScale: 0.021 });
		const packed = texture(maps.relief);
		const weathering = attribute('growth', 'vec2');
		const mask = smoothstep(0.921, 1.129, packed.b.add(weathering.x));
		const moss = mix(vec3(0.009, 0.022, 0.012), vec3(0.138, 0.198, 0.042), packed.a.mul(packed.a));
		surface.colorNode = mix(texture(maps.stone).rgb, moss, mask);
		surface.roughnessNode = mix(mix(packed.g, packed.g.mul(0.271).add(0.112), weathering.y), 0.89, mask);
		const mesh = new THREE.Mesh(geometry, surface);
		mesh.name = 'HATARIA / moss and wet stone';
		mesh.receiveShadow = true;
		parent.add(mesh);
	}
	return { place, finish };
}
