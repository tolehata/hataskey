/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 庭から見える室内。窓を正面にして奥行きを +d とし、棟の向きだけを切り替える。
// 家具の背と底は隠れるので作らず、照明と接地影を頂点に焼いて一つの描画にまとめる。
import * as THREE from 'three/webgpu';
import { mix, texture, uv, vec3 } from 'three/tsl';

export function furnishings(parent, day, maps) {
	const pos = [], colors = [], indices = [], tex = [];
	const tint = new THREE.Color();
	const frame = new THREE.Matrix4(), p = new THREE.Vector3();
	let level = 1, temperature = 1, lamp = 0;

	function place(x, y, z, yaw, lit, transform) {
		frame.makeRotationY(yaw).setPosition(x, y, z);
		if (transform) frame.premultiply(transform);
		const seed = Math.sin(x*1.363 + y*6.311 + z*2.85);
		level = lit ? 0.928 + 0.152*seed : 0.195;
		temperature = 1 - 0.206*seed;
		lamp = 0.783*Math.cos(y*3.66 + x*2.94);
	}
	function face(a, b, c, d, paint, strength, shade = 0.61) {
		const start = pos.length / 3;
		indices.push(start, start + 1, start + 2, start + 2, start + 3, start);
		tint.set(paint).multiplyScalar(strength * level);
		let i = 0;
		for (const [x, y, depth] of [a, b, c, d]) {
			p.set(x, y, -depth).applyMatrix4(frame);
			pos.push(p.x, p.y, p.z);
			tex.push((x + depth) * 0.58, y * 0.91 + depth * 0.17);
			const light = 0.732 + 0.558 / (1 + (x-lamp)**2*1.741 + (y-1.73)**2*0.291);
			const k = (i++ < 2 ? shade : 1) * light;
			colors.push(tint.r * k, tint.g * k * temperature, tint.b * k * temperature**2);
		}
	}
	// 本の背や引き出しには正面だけ、脇から見える家具には小口と上面も付ける。
	function panel(x, y, z, w, h, paint, strength = 0.65, shade) {
		const a = x - w / 2, b = x + w / 2;
		face([a,y,z], [b,y,z], [b,y+h,z], [a,y+h,z], paint, strength, shade);
	}
	function surface(x, y, z, w, d, paint, strength = 0.91, shade = 0.87) {
		const a = x - w / 2, b = x + w / 2, n = z - d / 2, f = z + d / 2;
		face([a,y,n], [b,y,n], [b,y,f], [a,y,f], paint, strength, shade);
	}
	function box(x, y, z, w, h, d, paint, strength = 0.58, lean = 0) {
		const a = x - w / 2, b = x + w / 2, n = z - d / 2, f = z + d / 2, t = y + h;
		face([a,y,n], [b,y,n], [b,t,n+lean], [a,t,n+lean], paint, strength, 0.47);
		for (const s of [a, b]) face([s,y,n], [s,y,f], [s,t,f+lean], [s,t,n+lean], paint, strength * 0.64);
		surface(x, t, z + lean, w, d, paint, strength * 1.29);
	}
	function print(x, y, d, w, h, variant) {
		// 壁ごとに風景の掛け軸、組み額、彫刻、飾り棚を選ぶ。絵の稜線は部屋の位置から決める。
		const style = variant % 7;
		const palette = [[0x284241,0x778477,0xc5c4aa], [0x624536,0x9b6442,0xe8c489],
			[0x313d56,0x697990,0xd0c39a], [0x21343d,0x438276,0xded6ac], [0x432f3b,0x8a625b,0xe7b078]][variant % 5];
		if (style === 0) {
			box(x, y + h*0.17, d - 0.212, w*0.89, 0.053, 0.317, 0x97613f);
			for (let j = 0; j < 3; j++) {
				const u = x + (j-1)*w*0.266;
				const height = h * [0.35,0.48,0.22][j];
				const base = y + h*0.17 + 0.053;
				box(u, base, d - 0.246, w*0.161, height, 0.194, palette[j]);
				box(u, base + height, d - 0.226, w*0.079, h*0.057, 0.116, 0x936e4e);
			}
			return;
		}
		if (style === 1 || style === 5) {
			const n = style === 1 ? 3 : 2;
			for (let j = 0; j < n; j++) {
				const u = x + w*((j+0.5)/n - 0.5), height = h * (0.63 + 0.291*Math.sin(j + variant));
				const base = y + (h-height)*0.5;
				panel(u, base, d, w*0.848/n, height, 0x342a23);
				panel(u, base+0.031, d-0.017, w*0.848/n-0.062, height-0.062, palette[(j+variant)%3]);
				panel(u, base+height*0.38, d-0.029, w*0.59/n, height*0.052, palette[(j+variant+1)%3], 0.883);
			}
			return;
		}
		if (style === 4) {
			for (let j = -3; j <= 3; j++) {
				const height = h*(0.74+0.212*Math.cos(variant*2.414+j*1.16));
				box(x + j*w*0.125, y+(h-height)*0.5, d, 0.054, height, 0.103, j%2 ? 0x875137 : 0xd49348);
			}
			return;
		}
		const breadth = style === 3 ? w*0.479 : w;
		const height = style === 2 ? h*0.709 : h;
		panel(x, y, d, breadth, height, 0x352c24);
		panel(x, y + 0.029, d - 0.014, breadth - 0.058, height - 0.058, palette[2], 0.75, 0.711);
		const low = y + height * 0.087;
		for (let k = 0; k < 2; k++) {
			const depth = d-0.031-k*0.011;
			const point = i => [x + breadth*(i*0.144-0.432), y+height*(0.579-0.217*k+
				0.138*Math.sin(variant+1.572*i+2*k) + 0.069*Math.cos(i*0.658+4*k)), depth];
			for (let i = 0; i < 6; i++) {
				const a = point(i), b = point(i+1);
				face([a[0],low,depth],[b[0],low,depth],b,a,palette[1-k],0.824);
			}
		}
	}
	function lounge(width, variant) {
		// 段差のある厚手の絨毯。周囲の縁を明るく、ソファや卓の下を暗くする。
		const tint = [0x876444,0x405957,0x803e29,0x45526c,0x674749][variant % 5];
		const fabric = [0xc2a88b,0x718271,0xb2856a,0x978478,0xd0b993][variant % 5];
		if (variant % 4 === 1) {
			// 二人掛けの食卓。椅子と天板の下は一段暗い。
			surface(0, 0.009, 1.48, width, 1.732, tint, 0.374);
			surface(0, 0.013, 1.54, width*0.79, 0.84, 0x261d1a, 0.34);
			box(0, 0.715, 1.478, width*0.89, 0.058, 0.836, 0xbd895c);
			for (const side of [-1, 1]) {
				const x = side*width*0.271;
				box(x, 0.017, 1.48, 0.076, 0.699, 0.657, 0x544339);
				box(x, 0.019, 2.119, 0.398, 0.412, 0.491, 0x64442f);
				box(x, 0.431, 2.298, 0.423, 0.608, 0.123, fabric, 0.954, 0.119);
				surface(x, 0.776, 1.509, 0.389, 0.39, 0xc1b395);
			}
			box(0, 0.773, 1.534, 0.145, 0.28, 0.134, 0x487566);
			return;
		}
		surface(0, 0.005, 1.48, width + 0.28, 2.32, 0xb59a71, 0.49);
		surface(0, 0.009, 1.48, width + 0.19, 2.22, tint, 0.58, 0.63);
		surface(0, 0.012, 1.96, width + 0.07, 1.08, 0x2c211d, 0.42);
		surface(-0.12, 0.012, 0.826, 0.88, 0.53, 0x3c2d23, 0.32);
		box(0, 0.016, 1.98, width - 0.23, 0.146, 0.759, 0x4e3625);
		box(0, 0.162, 1.939, width, 0.183, 0.889, fabric);
		for (const sign of [-1, 1]) {
			box(sign * (width / 2 - 0.074), 0.314, 1.954, 0.147, 0.32, 0.872, fabric);
		}
		const half = (width - 0.3) / 2;
		for (const sign of [-1, 1]) {
			box(sign * half * 0.5, 0.35, 1.856, half - 0.019, 0.137, 0.723, fabric, 0.92);
			box(sign * half * 0.5, 0.428, 2.173, half - 0.021, 0.573, 0.185, fabric, 0.72, 0.109);
			box(sign * (half - 0.225), 0.485, 1.91, 0.382, 0.335, 0.119, sign < 0 ? tint : 0xa45b33, 0.84, 0.14);
		}
		box(-0.087, 0.016, 0.818, 0.491, 0.322, 0.32, 0x716050);
		box(-0.09, 0.338, 0.816, 1.03, 0.059, 0.522, 0xba8050);
		box(-0.24, 0.397, 0.814, 0.28, 0.048, 0.194, 0xe9d3ad);
		surface(-0.24, 0.446, 0.814, 0.286, 0.203, tint);
	}
	// 窓際の片引きカーテン。折りの陰影と裾の厚みを頂点色で付ける。
	function drape(seed) {
		const side = seed % 2 === 0 ? -1 : 1;
		const span = 0.296 + 0.486 * Math.abs(Math.sin(seed * 1.547));
		const cloth = [0x9c8974, 0xc5bda9, 0x678085, 0xd0ab7d][seed % 4];
		const point = (j, top) => [
			side * (1.047 - j * span * (top ? 0.081 : 0.088)),
			top ? 2.976 : 0.052 + 0.027 * Math.cos(j * 1.214),
			0.121 + 0.052 * Math.cos(j * Math.PI) + (top ? 0.019 : 0),
		];
		for (let j = 0; j < 12; j++) {
			face(point(j, false), point(j + 1, false), point(j + 1, true), point(j, true), cloth, (j % 2 ? 0.77 : 0.459) * (0.75 + j * 0.028), 0.493);
		}
		panel(side * (1.043 - span * 0.54), 2.81, 0.082, span, 0.064, 0xb3865c);
	}
	function suite(seed) {
		if (seed % 5 !== 2 && seed % 4 !== 3) drape(seed);
		// 翼棟の奥行きの浅い出窓。室内側の壁に沿って飾り棚と埋め込み机が交互に続く。
		const wood = seed % 3 ? 0x825336 : 0x514239;
		if (seed % 5 === 3) {
			// 浅い出窓の作業机。寄せた机と引き出しの脇は足元まで見通す。
			box(-0.373, 0.013, 0.451, 0.483, 0.712, 0.474, wood);
			box(0.738, 0.013, 0.451, 0.051, 0.712, 0.428, 0x725536);
			box(0.107, 0.725, 0.397, 1.639, 0.058, 0.557, 0xc29868);
			box(-0.39, 0.783, 0.458, 0.259, 0.128, 0.161, 0xe6cb99);
			box(0.326, 0.814, 0.568, 0.691, 0.412, 0.042, 0x242732, 0.823, 0.058);
			panel(0.326, 0.856, 0.542, 0.628, 0.311, 0x6791af);
			return;
		}
		if (seed % 7 === 2) {
			// 読書のための出窓。書架の代わりに背の低いベンチと壁の絵を置く。
			const wool = seed % 2 ? 0x626e61 : 0xaf714b;
			box(0, 0.081, 0.422, 1.967, 0.224, 0.537, wood);
			box(0, 0.305, 0.398, 1.952, 0.128, 0.552, wool);
			for (const sign of [-1, 1]) {
				box(sign * 0.402, 0.435, 0.563, 0.793, 0.374, 0.103, wool, 0.811, 0.056);
			}
			box(-0.479, 0.442, 0.358, 0.369, 0.293, 0.064, 0xcdac80, 0.78, 0.115);
			print(0.247, 1.207, 0.675, 1.126, 1.147, seed);
			return;
		}
		box(0, 0.006, 0.489, 1.937, 0.164, 0.395, 0x44301d);
		box(0, 0.17, 0.46, 2.015, 0.567, 0.46, wood);
		for (let j = -1; j <= 1; j++) {
			panel(j * 0.658, 0.187, 0.221, 0.639, 0.528, 0xb78a59);
			panel(j * 0.658, 0.589, 0.209, 0.169, 0.027, 0xfcd39a);
		}
		if (seed % 3 !== 0) {
			print(0.179*Math.sin(seed*1.712), 1.034, 0.668, 1.194, 1.271, seed + Math.floor(seed/7));
			box(-0.627, 0.741, 0.47, 0.32, 0.085, 0.246, 0xe3c49b);
		} else {
			for (let row = 0; row < 3; row++) {
				const y = 0.76 + row * 0.555;
				box(0.32, y, 0.541, 1.308, 0.046, 0.315, wood);
				for (let j = 0; j < 6; j++) {
					const h = 0.209 + 0.175 * Math.abs(Math.sin(j * 1.34 + seed + row));
					panel(-0.231 + j * 0.138, y + 0.044, 0.429, 0.127, h, [0xc6875e,0x584933,0x2d4849,0xb69a73][(seed + j + row) % 4]);
				}
			}
		}
	}
	function finish(name) {
		if (!indices.length) return;
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
		geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
		geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
		geo.setIndex(indices);
		geo.computeVertexNormals();
		const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, vertexColors: true });
		const ink = texture(maps.grain, uv());
		const grain = ink.b.mul(0.285).add(ink.g.mul(0.305)).add(ink.a.mul(0.156)).add(0.639);
		mat.colorNode = mix(vec3(1.03, 0.674, 0.421), vec3(0.921, 0.909, 0.874), day).mul(grain);
		const mesh = new THREE.Mesh(geo, mat);
		mesh.name = name;
		parent.add(mesh);
	}
	return { place, panel, box, print, lounge, suite, finish };
}
