/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// 首の付け根を原点とし、以下の造形は mm、出力は m。+X が顔の正面。
const { sin, cos, PI, abs, max, min, sqrt, exp } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const sat = x => max(0, min(1, x));
const ease = x => sat(x) ** 2 * (3 - 2 * sat(x));
const bell = x => exp(-(x * x));
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const scale = (v, k) => v.map(c => c * k);
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const unit = v => scale(v, 1 / max(1e-8, Math.hypot(...v)));
const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];

// 水平断面の高さ、前端、側頭部の最も広い位置、後端、半幅、鼻の隆起。
const sections = [
	[-96, 60, 57, 54, 1, 0], [-93, 69, 49, 33, 12, 0], [-89, 75, 41, 17, 21, 0],
	[-83, 78, 34, 9, 30, 0], [-76, 78.6, 29, -1, 38, 0], [-68, 76.5, 19, -10, 46, 0],
	[-60, 77, 14, -23, 52, 0], [-53, 80, 11, -35, 56.5, 0], [-43, 82, 10, -50, 60, 0],
	[-32, 84, 8, -68, 64, 0], [-23, 85, 7, -78, 66, 2], [-18, 85, 7, -82, 67, 6.5],
	[-15, 85, 7, -84, 68, 12.9], [-12, 85, 7, -86, 69, 19.4], [-9, 85, 7, -88, 69.5, 23.7], [-6, 85, 7, -89, 70, 24.6],
	[-3, 85, 7, -91, 71, 24], [3, 85, 7, -94, 72, 19.8], [10, 84, 6, -96, 72, 15.8],
	[18, 83, 5, -98, 72, 12.1], [25, 84, 4, -98, 72, 9.47], [34, 86, 2, -96, 72, 6.32],
	[45, 85, 0, -94, 72, 3], [60, 84, -3, -91, 71, 0], [75, 80, -4, -87, 69, 0],
	[87, 74, -6, -83, 65, 0], [99, 65, -7, -74, 58, 0], [111, 51, -8, -63, 47, 0],
	[122, 32, -8, -48, 33, 0], [129, 13, -8, -29, 17, 0], [132, -7, -8, -9, 1, 0],
];

function section(y) {
	let k = 1;
	while (sections[k][0] < y && k < sections.length - 1) k++;
	const a = sections[k - 1], b = sections[k], l = sections[k - 2] ?? a, r = sections[k + 1] ?? b;
	const h = b[0] - a[0], t = sat((y - a[0]) / h);
	return a.map((x, i) => lerp(x, b[i], ease(t)) + t * (1 - t) * h *
		((1 - t) * (b[i] - l[i]) / (b[0] - l[0]) - t * (r[i] - x) / (r[0] - a[0])));
}

export function portrait(index, skinHex, close = true) {
	const id = index % 4;
	const male = id % 2 === 1;
	const skin = new THREE.Color(skinHex).toArray();
	const hair = new THREE.Color([0x302021, 0x1e191a, 0x493026, 0x302820][id]).toArray();
	const brow = mix(hair, skin, 0.075);
	const lip = mix(skin, new THREE.Color(male ? 0x8f493f : 0xa03e3d).toArray(), male ? 0.62 : 0.81);
	const cavity = scale(mix(lip, hair, 0.68), 0.54);
	const eyeY = [17, 16, 17.5, 16.8][id];
	const eyeZ = [30.8, 32, 31.9, 31][id];
	const width = [0.988, 1.038, 1.061, 1.011][id];
	const mandible = [-0.102, 0.097, -0.048, 0.018][id];
	const positions = [], colors = [], indices = [], lids = [], focus = [];
	let seed = id * 1431 + 737;
	const rnd = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
	function grid(n, m, sample, loop = false, flip = false) {
		const start = colors.length / 3;
		const stride = loop ? n : n + 1;
		for (let j = 0; j <= m; j++) {
			for (let i = 0; i < stride; i++) {
				const [p, c] = sample(i / n, j / m);
				positions.push(...scale(p, 0.001));
				colors.push(...c);
				if (j < m && i < n) {
					const a = start + j * stride + i;
					const b = start + j * stride + (i + 1) % stride;
					if (flip) indices.push(a, b, a + stride, b, b + stride, a + stride);
					else indices.push(a, a + stride, b, b, a + stride, b + stride);
				}
			}
		}
	}
	// 各束に沿って断面の向きを運び、先端で細くする。
	function filament(points, radii, color, sides = 5, flat = 1) {
		let axis = [0, 0, 1];
		const frames = points.map((p, i) => {
			const tangent = unit(sub(points[i + 1] ?? p, points[i - 1] ?? p));
			if (abs(tangent[2]) > 0.98 && !i) axis = [0, 1, 0];
			const normal = unit(cross(tangent, axis));
			axis = unit(cross(normal, tangent));
			return [axis, normal];
		});
		grid(sides, points.length - 1, (u, v) => {
			const j = Math.round(v * (points.length - 1)), angle = u * 2 * PI;
			const [a, b] = frames[j];
			const delta = add(scale(a, cos(angle)), scale(b, sin(angle) * flat));
			return [add(points[j], scale(delta, radii[j])), scale(color, 0.89 + 0.17 * cos(angle) + 0.07 * v)];
		}, true, true);
	}
	function bead(p, r, color, n = 8, m = 5) {
		grid(n, m, (u, v) => {
			const a = u * PI * 2, f = PI * (v - 0.5);
			return [add(p, [r[0] * cos(a) * cos(f), r[1] * sin(f), r[2] * sin(a) * cos(f)]), color];
		}, true);
	}
	function head(y, theta, row, depthOnly = false) {
		const [, front, mid, rear, half, rise] = row;
		const jaw = bell((y + 65) / 25);
		const wide = half * width * (1 + jaw * mandible);
		const z = sin(theta) * wide;
		const a = abs(z), cc = cos(theta);
		if (cc < 0) return [[mid + (mid - rear) * cc, y, z], scale(skin, 0.78 + 0.21 * ease((y + 44) / 56))];
		const orbit = bell((a - eyeZ) / 17.5);
		const cheeks = bell((a - 39) / 19) * bell((y + 3) / 18);
		const nasalWidth = [8.23, 9.44, 8.58, 8.71][id] + bell((y + 5) / 7) * 1.74;
		const nose = bell((z - 0.68 * sin(y / 18 + id)) / nasalWidth) * [0.91, 1.073, 0.87, 1.04][id];
		const ala = bell((a - 11.9) / 5.14) * bell((y + 10.5) / 6.16);
		const socket = bell((y - eyeY) / 11.7) * orbit;
		const chin = bell((y + 76) / 11) * bell(z / (male ? 19.7 : 15.6));
		const profile = mid + (front - mid) * cc ** (0.735 + jaw * 0.198);
		const fold = bell((a - 15.7 - (-y - 18) * 0.39) / 3.9) * bell((y + 26) / 16);
		const smile = [2.64, 1.03, 1.62, 0.42][id] + 0.68 * sin(theta * 2.9 + id);
		const cheekRise = bell((a - 34) / 18) * bell((y + 18 - smile) / 21);
		const tear = bell((a - 27.5) / 13) * bell((y - 8 - (a - 27.5) * 0.22) / 4.4);
		const underLip = bell((y + 53) / 5) * bell(z / 16);
		const columella = bell(z / 3.5) * bell((y + 16.5) / 3.41);
		const muzzle = bell(z / 29) * (5.93 * bell((y + 37) / 21) + 5.77 * bell((y + 71) / 20));
		const dimple = bell((a-24.5)/4.07)*bell((y+39-smile)/4.73);
		const sidePlane = bell((a - 54) / 11) * bell((y + 26) / 23);
		const cupid = bell((a - 3.89) / 2.64) * bell((y + 27) / 7.23);
		const x = profile + muzzle - 1.24*dimple - 2.51*sidePlane + 0.87*cupid + 4.3 * bell((y - 48) / 29) * bell(z / 47)
			+ rise * nose + 8.36 * ala + 5.71 * cheeks - 6.14 * socket + (2.41 + 0.47 * smile) * cheekRise - 1.06 * tear - 1.65 * underLip + 1.64 * columella
			+ (male ? 5.36 : 3.17) * orbit * bell((y - 33) / 8.7) + (male ? 4.05 : 2.31) * chin
			+ 3.1 * bell(z / 21) * bell((y + 40) / 15) - fold * 0.72 - 0.47 * bell(z / 2.8) * bell((y + 28) / 7);
		if (depthOnly) return x;
		const warmth = cheeks * 0.129 + nose * 0.092 * bell((y + 8) / 11) + ala * 0.19;
		const grain = 1 + 0.021 * sin(0.34 * y + z) * sin(0.13 * z - y) + 0.037 * sin(0.19*z+0.23*y)*sin(0.132*y-0.097*z);
		const temple = ease((a - 47) / 23) * ease((y + 11) / 56);
		const hollow = bell((a - 49) / 13.5) * bell((y + 32) / 17);
		const philtrum = bell((y + 28) / 6.5) * bell(z / 3.7);
		const hairline = ease((y - [41,46,25,29][id] + 7 * sin(theta * 4 + id)) / 29);
		const flush = cheekRise * 0.067 + 0.043 * nose * bell(y / 19);
		const beard = [0,0.274,0,0.421][id] * ease((-y - 22 + 19 * ease((a - 30) / 20)) / 23)
			* (0.81 + 0.087 * sin(2.34*z + y) - 0.38 * bell((a - 16) / 9) * bell((y + 54) / 7));
		// 上瞼に眉骨の影、下瞼の外へ短い涙袋。白目を囲む輪郭と頬を同じ明度にしない。
		const underEye = bell((y - eyeY + 7.77 + 0.067 * (a - eyeZ)) / 2.57) * orbit;
		const crease = bell((y - eyeY + 10.58 + 0.097 * (a - eyeZ)) / 1.8) * orbit;
		const shade = (1 - 0.566 * socket - 0.18 * fold - 0.211 * tear - 0.31 * dimple - 0.17 * hollow - 0.274 * philtrum
			+ 0.142 * underEye - 0.114 * crease) *
			(1 - 0.249 * temple - 0.493 * hairline) * (1 - 0.34 * ease((-y - 77) / 19));
		const warmthShadow = bell((y + 15.4) / 5.1) * bell(z / 15.8) * 0.281
			+ 0.241 * underLip + 0.093 * tear + 0.135*bell((a-9.3)/4.1)*bell((y+3)/18.3);
		const rosy = 0.036 * cheekRise + 0.137 * bell((y + 40) / 8) * bell(z / 23);
		const hue = [skin[0] * (1 + warmth * 0.42 + rosy), skin[1] * (1 - warmth * 0.59 - rosy), skin[2] * (1 - warmth * 0.3)];
		const skinTone = [hue[0]*(1 + flush - beard), hue[1]*(1 - flush - 0.81*beard), hue[2]*(1 - 0.43*flush - 0.46*beard)];
		return [[x, y, z], scale(skinTone, grain * shade * (1 - warmthShadow))];
	}
	const surface = (y, z) => {
		const row = section(y);
		const w = row[4] * width * (1 + bell((y + 65) / 25) * mandible);
		return head(y, Math.asin(max(-1, min(1, z / w))), row, true);
	};
	// 園路の全景では鼻梁・口・顎を通る断面を残し、その間の補間と細い毛束を省く。
	const levels = !close ? sections.map(row => row[0]) : sections.flatMap(([y], i) => i === sections.length - 1 ? [y] : [y, (y + sections[i + 1][0]) / 2]);
	const columns = close ? 96 : 48;
	// 緯度ごとに断面は共通。鼻梁・目のまわりは密に、後頭部ほど粗く配る。
	const rows = levels.map(section);
	grid(columns, levels.length - 1, (u, v) => {
		const q = (u - 0.5) * 2, theta = PI * q * (0.39 + 0.61 * abs(q) ** 2);
		const j = Math.round(v * (levels.length - 1));
		return head(levels[j], theta, rows[j]);
	}, true);

	// 目は眼窩に沿った紡錘形の曲面。虹彩、瞳孔、上下のまぶたと目尻を重ねる。
	for (const side of [-1, 1]) {
		const start = positions.length/3;
		const center = eyeZ + side * 0.27;
		const open = [0.949, 0.853, 0.977, 0.889][id] + side * (0.039 + 0.016 * sin(id));
		const socket = t => {
			const z = side * (center + 14.46 * t);
			// 上瞼の頂点は鼻寄り、下瞼は外側。目頭へ向かって涙丘のくぼみが下がる。
			const inner = bell((t + 0.86) / 0.19);
			const y = eyeY + side * 0.24 + t * [1.26, 0.51, 1.61, 0.68][id] - 0.61 * inner;
			const a = max(0, 1 - t * t) ** 0.86 * open;
			return { z, y, lo: -3.15 * a * (1 + 0.23 * t), hi: 4.73 * a * (1 - t * 0.41) };
		};
		const cornea = (y, z) => surface(y, z) + 1.06 + 3.18 * bell((abs(z) - center) / 11.2) * bell((y - eyeY) / 8);
		grid(close ? 36 : 18, close ? 12 : 6, (u, v) => {
			const { z, y: line, lo, hi } = socket(u * 2 - 1);
			const y = line + lerp(lo, hi, v);
			const dz = z - side * (center - 0.55), dy = y - eyeY - 0.29;
			const r = Math.hypot(dz, dy);
			const sclera = mix([0.487, 0.429, 0.391], [0.229, 0.089, 0.081], 0.62 * abs(2 * u - 1) ** 2 + 0.36 * bell(u / 0.14));
			// 虹彩下側の透過光と輪部の濃い縁。左右の角膜に同じ方向から窓明かりが入る。
			const theta = Math.atan2(dy, dz);
			const ring = 0.489 + 0.84 * (1 - v) + 0.23 * sin(17 * theta + r) + 0.14 * sin(29 * theta);
			const hue = [[0.162,0.082,0.042],[0.137,0.077,0.039],[0.186,0.134,0.061],[0.105,0.058,0.049]][id];
			const iris = mix(scale(hue, ring), [0.012, 0.009, 0.009], ease((r - 3.96) / 1.21));
			const color = mix(mix([0.002, 0.002, 0.003], iris, ease((r - 2.52) / 0.67)), sclera, ease((r - 5.28) / 0.94));
			const shade = (0.643 + 0.405 * sin(PI * v) - 0.445 * v ** 1.74) * (1 - 0.31 * abs(2 * u - 1) ** 3);
			const sky = bell((dy - 1.54) / 1.43) * bell(dz / 4.84);
			return [[cornea(y, z), y, z], add(scale(color, shade), scale([0.04,0.049,0.061], sky))];
		}, false, side < 0);
		focus.push([start, positions.length / 3]);
		const lashes = [], taper = [];
		for (let j = 0; j <= 13; j++) {
			const { z, y, hi } = socket(j / 6.5 - 1);
			lashes.push([cornea(y + hi, z) + 0.56, y + hi, z]);
			taper.push((male ? 0.34 : 0.49) * sin(j * PI / 14) + 0.12);
		}
		filament(lashes, taper, scale(hair, 0.45), 4);
		if (close) {
			for (let j=0; j<18; j++) {
				const t = (j + rnd()*0.57)/11.8 - 0.57;
				const { z, y, hi } = socket(t);
				const x=cornea(y+hi,z)+0.56;
				const h = (male?1.17:2.43) * (0.61+0.44*rnd());
				filament([[x,y+hi,z],[x+1.3,y+hi+0.24,z+side*0.26],[x+2.43,y+hi+h,z+side*(t+0.76)]],
					[0.159,0.093,0.016],scale(hair,0.67),3);
			}
		}
		const reflection = positions.length / 3;
		const glintZ = side * (center - 0.55) + 1.96, glintY = eyeY + 1.57;
		bead([cornea(glintY, glintZ) + 0.48, glintY, glintZ], [0.32, 0.52, 0.76], [0.81, 0.871, 0.917], 6, 3);
		if (close) {
			const z = glintZ - 4.91, y = eyeY - 1.41;
			bead([cornea(y, z) + 0.37, y, z], [0.19, 0.22, 0.48], [0.394,0.354,0.269], 5, 3);
		}
		focus.push([reflection, positions.length / 3]);
		for (const upper of [false, true]) {
			grid(close ? 23 : 10, close ? 7 : 3, (u, v) => {
				const t = u * 2 - 1, { z, y: line, lo, hi } = socket(t);
				const edge = line + (upper ? hi : lo);
				const y = edge + v * (upper ? 6.08 : -4.88) * (1 - 0.74 * t * t);
				const x = lerp(cornea(edge, z) + 0.34, surface(y, z) - 0.26, v) + 1.13 * sin(PI * v);
				const crease = upper ? 0.5 * bell((v - 0.67 + 0.14 * t) / 0.142) : 0.128 * bell((v - 0.8) / 0.253);
				const crest = upper ? 0.414 + 0.234 * sin(1.23 * PI * v) : 0.634 + 0.158 * sin(1.08 * PI * v);
				const edgeTone = upper ? mix(brow, hair, 0.48) : mix(lip, skin, 0.37);
				const flush = mix(skin, lip, (upper ? 0.15 : 0.27) * (1 - v) + 0.29 * bell(u / 0.17));
				const color = v === 0 ? scale(edgeTone, upper ? 0.716 : 0.964) : scale(flush, crest * (1 - crease));
				return [[x, y, z], color];
			}, false, upper === (side < 0));
		}
		lids.push([start,positions.length/3]);
		grid(14, 3, (u, v) => {
			const z = side * (12.9 + 41.4 * u);
			const arch = sin(u * (male ? 3.09 : 2.81)) * (1.47 + u * (male ? 3.84 : 5.26));
			const y = 31.08 + arch - 2.51 * u + side * 0.71 + (v - 0.5) * (male ? 6.48 : 4.63) * (1 - u ** 3) * (0.72+0.39*sin(u*PI));
			return [[surface(y, z) + 0.67, y, z], mix(brow, skin, 0.035 + 0.18 * v + 0.102 * u + 0.516 * (1 - u) ** 7 + 0.059 * sin(u * 27 + v))];
		}, false, side < 0);
		if (close) for (let j=0; j<26; j++) {
			const u=(j+rnd())/28, z=side*(12.31+39.72*u);
			const y=28.6+sin(u*2.74)*(2.6+u*4.21)-1.39*u+rnd()*2.26+side*0.67;
			const end = z + side*(1.29+3.64*u), rise=(3.97-5.31*u)+1.13*rnd();
			filament([[surface(y,z)+1.15,y,z],[surface(y+rise,end)+1.19,y+rise,end]],
				[0.218,0.048],scale(hair,1.38),3);
		}
		// 鼻翼の下へ斜めに回り込む鼻孔。鼻先からは丸く、横からは細く見える。
		grid(9, 3, (u, v) => {
			const z = side * (4.11 + 7.83 * u);
			const y = -15.81 + 2.32 * u + (v - 0.5) * 2.36 * sin(PI * u);
			return [[surface(y, z) + 0.53, y, z], mix(cavity, lip, 0.18 + 0.53 * abs(v * 2 - 1))];
		}, false, side < 0);
		// 耳輪、対耳輪、耳珠と耳たぶ。
		grid(close ? 20 : 10, close ? 6 : 3, (u, v) => {
			const angle = u * 2 * PI;
			const y = sin(angle) * 30 * v + 1;
			const x = cos(angle) * v * (12 + y * 0.083) - y * 0.19 - 0.72;
			const z = 72.6 + 8.1 * bell((v - 0.79) / 0.19) + 3.1 * bell((v - 0.39) / 0.11) - v ** 8 * 7;
			return [[x, y, side * z * width], scale(mix(lip, skin, 0.51 + v * 0.41), 0.46 + v * 0.56)];
		}, true, side < 0);
		bead([8, -3, side * 74 * width], [3.8, 5.7, 4.11], skin);
		bead([2, -23, side * 73 * width], [6.4, 7.1, 5.1], scale(skin, 0.86));
		if (!male) {
			const gold = [0.74, 0.51, 0.24], z = side * 78.3 * width;
			bead([3.2, -23, z], [1.8, 1.8, 1.61], gold);
			if (id === 0) {
				filament([[3.2, -23, z], [3.7, -29, z], [3.8, -33, z]], [0.61, 0.43, 0.64], gold, 4);
				bead([3.8, -33.5, z], [2.56, 3.28, 2.52], [0.84, 0.74, 0.56]);
			}
		}
		// 細いべっ甲のフレーム。頬の曲面に沿って外側で後ろへ回り、耳の付け根に掛ける。
		if (id === 1) {
			const frame = [0.093, 0.047, 0.028];
			const contour = [], thickness = [];
			for (let j = 0; j <= 20; j++) {
				const a = j * PI * 0.1;
				const round = x => Math.sign(x) * abs(x) ** 0.79;
				const z = 33.4 + round(cos(a)) * 24.7;
				contour.push([101.5 - z * 0.197, 15.49 + 16.4 * round(sin(a)), z * side]);
				thickness.push(1.41 + sin(a) * 0.42);
			}
			filament(contour, thickness, frame, 5);
			filament([[89.3, 22, 57 * side], [82, 23.7, 66 * side], [57, 24.8, 69.1 * side],
				[15, 24.9, 73 * side], [-7, 22.2, 74 * side], [-17, 8, 74 * side]], [2.2, 1.94, 1.57, 1.35, 1.16, 1.37], frame);
			bead([88.1, 23, 61 * side], [1.6, 1.5, 2.44], [0.72, 0.463, 0.173]);
		}
	}
	if (id === 1) filament([[99.4, 20, -10], [102.1, 22, -5], [102.8, 22.7, 0], [102.1, 22, 5], [99.4, 20, 10]],
		[1.72, 1.57, 1.42, 1.57, 1.72], [0.285, 0.163, 0.083]);
	for (const upper of [true, false]) {
		grid(close ? 29 : 15, close ? 6 : 3, (u, v) => {
			const t = u * 2 - 1, z = t * (male ? 25.51 : 24.34), weight = max(0, 1 - t * t);
			const line = -40.12 + t*t*[5.29,3.12,4.96,3.46][id] + (0.63+0.52*cos(id))*t
				+ 0.63*bell((abs(t)-0.24)/0.17) - 0.79*bell((abs(t)-0.87)/0.14);
			const y = line + v * weight * (upper ? 5.94 + 0.81 * bell((abs(t) - 0.21) / 0.128) - bell(t / 0.163) * 1.46 : -7.08);
			const x = surface(y, z) + 0.13 + weight * (1 - v) * (1.52 + sin(PI * v) * (upper ? 1.28 : 2.13));
			const ridges = 0.043 * sin(71*t+2.1*v) * bell(t / 0.74);
			const lipShade = ridges + (upper ? 0.473 + 0.104 * v : 0.683 + 0.274 * sin(PI * v) * bell(t / 0.626));
			const hue = v === 0 ? mix(cavity, lip, 0.106 + 0.308 * t*t) : mix(scale(lip, lipShade), skin, 0.072 + 0.699 * v ** 2.41 + 0.172 * abs(t));
			return [[x, y, z], hue];
		}, false, !upper);
	}

	// つむじから生え際へ。前髪は額に沿って分け、襟足は首との境目へ潜らせる。
	function scalp(angle, t) {
		const sweep = (id === 0 ? -0.75 * sin(angle) : 0.41 * sin(angle + 0.8));
		const a = angle + (1 - t) * sweep;
		const front = cos(angle);
		const temple = ease((front - 0.18) / 0.57);
		const nape = ease((-front + 0.04) / 0.74);
		const peak = bell((sin(angle) + 0.18) / 0.19);
		const browLine = [72,69,76,72][id] - 19 * sin(angle) ** 2 - 5.9 * peak
			+ 5.1 * sin(4 * angle + 1.2 * id) - 4.7 * bell((sin(angle)-0.62)/0.32);
		let edge = lerp(23, browLine, temple) - nape * [65, 62, 73, 71][id] - 19 * bell((front - 0.225) / 0.128);
		edge += 2.89 * sin(15 * angle + id) + 1.36 * sin(22 * angle);
		if (id === 2) edge -= ease((front - 0.31) / 0.54) * (11 - 16 * sin(angle));
		if (id === 3) edge -= ease((front - 0.18) / 0.73) * (5 + 14 * sin(angle));
		const y = 132 - (132 - edge) * (1 - cos(t * PI * 0.5));
		const p = head(y, a, section(y))[0];
		// 分け目を額の中央からずらし、髪の流れで片側だけを持ち上げる。
		const part = sin(a) - [-0.22, -0.48, -0.39, 0.53][id];
		const volume = sin(PI*t) * temple * (4.92 * bell(part / 0.72) - 6.21 * bell(part / 0.092));
		const crown = 1.91 * sin(angle * 5 - t * 2.7) + 1.42 * sin(angle * 3 + t * 0.78) + volume;
		const lift = ([12.9, 15.7, 13.4, 15.9][id] + crown * t + 3.6 * sin(PI*t)*temple*(1+sin(angle*3+id))) * (1 - (0.52 + 0.27 * ease(front)) * ease((t - 0.76) / 0.24));
		return [p[0] + lift * cos(a) * t, p[1] + lift * (1 - t), p[2] + lift * sin(a) * t];
	}
	const hairStart = positions.length / 3;
	// 髪の細かな筋を毛束に沿わせる。一本ずつ形状を増やさず、服と同じ生地マップの畝を使う。
	const hairUV = [];
	function strandUV(u, v) {
		const at = 2 * (positions.length / 3 - hairStart);
		hairUV[at] = u;
		hairUV[at + 1] = v;
	}
	grid(close ? 68 : 32, close ? 18 : 9, (u, v) => {
		const a = u * 2 * PI;
		const p = scalp(a, 1 - v);
		strandUV(sin(a) * 1.52 + 0.093 * sin(1.82*v), v * 0.69);
		const sheen = 0.18 * sin(PI * v) + 0.22 * sin(6 * a + v * 2.26) + 0.126 * sin(21 * a - v);
		const c = scale(hair, 0.86 + 0.15 * rnd() + sheen);
		return [p, v === 0 ? mix(c, skin, 0.067 + 0.159 * rnd()) : c];
	}, true);
	// 毛束を円柱にすると輪郭に縦縞が出る。頭の曲面に沿う薄い帯を幅、反り、根元を変えて重ねる。
	function lock(path, widths, tint, sweep = 0.13) {
		const offset = (positions.length % 971) / 971;
		const along = path.map((p, i) => unit(sub(path[i + 1] ?? p, path[i - 1] ?? p)));
		const outward = path.map(([x, y, z]) => unit([x, y - 44, z * 1.37]));
		const lateral = along.map((v, i) => unit(cross(outward[i], v)));
		grid(2, path.length - 1, (u, v) => {
			const j = Math.round(v * (path.length - 1)), k = 2 * u - 1;
			const t = widths[j];
			const edge = add(path[j], scale(lateral[j], k * t));
			const p = add(edge, scale(outward[j], t * sweep * (1 - k * k)));
			strandUV(offset + k * (0.014 + t * 0.014), 0.42 * v + offset);
			const reflected = 0.62 + 0.42 * cos(PI * k / 2) + 0.21 * sin(PI * v) + k * 0.115;
			return [p, scale(tint, reflected)];
		});
	}
	const locks = close ? 64 : 14;
	for (let i = 0; i < locks; i++) {
		const a = 2 * PI * (i + 1.16 * rnd()) / locks;
		const points = [], widths = [];
		const thick = i % 4 === 0 ? 5.9 + 4.7 * rnd() : 0.53 + 1.92 * rnd();
		const start = 0.048 + rnd() * 0.25;
		const end = 0.83 + rnd() * 0.169;
		const wave = 0.27 + rnd() * 0.4;
		for (let j = 0; j <= 9; j++) {
			const t = j / 9;
			const b = a + wave * (1 - t) * (id === 0 ? -sin(a + 0.29) : 0.93) + 0.047 * sin(t * 6 + a);
			const p = scalp(b, lerp(start, end, t));
			const r = (0.77 + thick * 0.21 + 1.32 * sin(7*a + 2*t)) * sin(PI * t);
			points.push(add(p, [cos(b) * r, r * (1 - t), sin(b) * r]));
			widths.push((0.041 + Math.sin(t * 3.08)) * thick);
		}
		lock(points, widths, scale(hair, 0.64 + rnd() * 1.22));
	}
	if (id === 0) {
		// 低く束ねた毛先は重力で下がり、肩の外へ風になびく。結び目より先は親の風で揺らせる。
		for (let j = 0; j < (close ? 17 : 8); j++) {
			const a = j * 2.399 + 0.28 * sin(2.34 * j);
			const side = sin(a), h = cos(a);
			const length = 0.75 + rnd() * 0.28;
			const points = [
				[-61, 24 + 31 * h, side * 46], [-91, 2 + 18 * h, 24 * side],
				[-101, -19 + h * 9, side * 10], [-112, -27 + h * 7, side * 8],
				[-126 - h * 8, -42 + h * 8, 14 * side + 1], [-133 - h * 12, -71, side * 18 + 5],
				[-133 - h * 13, -75 - 35 * length, 14 * side + 9 + 4 * cos(a * 2)],
				[-137 - h * 9.4, -75 - 72 * length, 12 * side + 17 + 7 * sin(a * 3)],
				[-148 - h * 12, -76 - 106 * length, 15 * side + 27 + 5 * sin(a * 4)],
				[-163 - h * 17, -75 - 133 * length, side * 24 + 35],
			];
			filament(points, [12, 9, 5, 4, 7, 8, 7.2, 5.9, 3.6, 0.24], scale(hair, 0.89 + rnd() * 0.64), 6);
			const thin = points.map(([x, y, z], k) => [x - h * (2.9 + 4.5 * sin(k + a)), y + 4.38 * sin(a + k), z + side * (3.9 + 4.2 * sin(k * 0.72 + a))]);
			lock(thin, [0, 0.4, 0.44, 0.29, 0.91, 1.37, 0.82, 0.61, 0.34, 0.01], scale(hair, 1.28));
		}
		filament([[-105, -22, 0], [-111, -27, 0], [-116, -30, 0]], [13, 13.3, 12.2], [0.019, 0.013, 0.011], 12);
	}
	for (const side of [-1, 1]) {
		if (id === 2 || id === 3) {
			// 耳から襟足までを連続した面にして地肌を包み、横に流れる毛先だけを房に分ける。
			// 頭頂の丸みから側頭部を経て、首のほうへ徐々に巻き込む。
			const bob = id === 2;
			const sweep = (u,v) => {
				const angle = (bob ? 1.041 : 1.128) + (bob ? 2.12 : 2.041)*u;
				const a = angle + (bob ? -0.097 : 0.097)*sin(v*PI) + 0.031*sin(u*9+v*3.48) + (bob ? 0.054 * side * sin(v*5) : 0);
				const end = bob ? -77 - 6*sin(5*u + side) + 3.9*cos(13*u) : 11 - 49*ease(u*1.75) - 5.8*sin(6*u);
				const h = end + 1.7*sin(26*u + 2.12*side);
				const y = lerp(112,h,v);
				const root = ease((114 - y) / 72);
				const curl = ease((12-y)/(bob?89:48));
				const bend = 0.7*sin(14*u+2.4*v) + 2.1*cos(7*u+4*v+0.87*side) + 1.5*sin(19*u-5*v);
				const shift = (bob ? -5.1*sin(v*PI)+6.6*curl : -3.5*root) + 0.7*bend;
				const width = 50.6 + 34.4*root - (bob?7.2:10.1)*curl + 0.93*bend;
				const depth = 64 + 42*root - 6*curl + 0.57*bend;
				return [cos(a)*depth+shift-1, y, side*sin(a)*width];
			};
			grid(close?24:12,close?13:8,(u,v) => {
				strandUV(1.64 * u + 0.054*sin(PI*v), v * 0.67);
				return [sweep(u,v), scale(hair,0.91+0.124*sin(u*21+v*4)+0.139*sin(u*43-v*2.8)-0.21*v**5)];
			},false,side>0);
			const count = close ? 23 : 10;
			for (let j=0; j<count; j++) {
				const at = (j+rnd()*0.81)/count;
				const f = rnd()*PI*2, bits = j%4===1;
				const thick = bits ? 1.34+0.49*rnd() : 5.51+3.7*rnd();
				const end = 1 + (bob ? 0.03 : 0.056) * rnd();
				const wave = 0.039 + 0.091*rnd();
				const path=[],widths=[];
				for (let k=0; k<=8; k++) {
					const t=k/8;
					const u=at+wave*(1-t)+0.024*sin(PI*t*2+f) - (bob && j < 3 ? 0.058 * t*t : 0);
					const p=sweep(u,lerp(0.153,end,t));
					const d=sin(t*PI)*(2.39+2.06*cos(t*5+f)) + t*t*(bits?3.7:1.56);
					path.push(add(p, [d*cos(1.17+u*2.03),0,d*side*sin(1.17+u*2.03)]));
					widths.push(thick*(0.96*sin(PI*(0.136+0.858*t))));
				}
				lock(path,widths,scale(hair,0.81+0.68*rnd()),0.17);
			}
		} else {
			// 耳前のもみあげは頬に沿わせ、途中で切れて浮く線を残さない。
			for (let j = 0; j < (close ? 6 : 3); j++) {
				const a = side * (1.208+j*0.027);
				const end = (id===1 ? 4 : -13) + j*1.3;
				const row = [], widths=[];
				for (let k=0;k<=6;k++) {
					const v=k/6, y=lerp(57,end,v);
					const angle=a + side*0.054*v;
					const p=head(y,angle,section(y))[0];
					const d = 1.96 + 0.61*j + 1.25*sin(PI*v);
					row.push(add(p,[d*cos(angle),0,d*sin(angle)]));
					widths.push(0.13 + (4.39-0.34*j)*(1-v*v));
				}
				lock(row,widths,scale(hair,0.85+0.44*rnd()));
			}
		}
	}
	// 風にほぐれた前髪。毛先の高さと流れを左右で変え、こめかみの産毛へつなぐ。
	if (close) {
		// 生え際を覆う短い毛と額に離れる細い一筋。毛束の間に肌を残す。
		for (let j=0; j<62; j++) {
			const a = (j+rnd())*2.53/62-1.265;
			const curl = (id===3?1:-1)*(0.026+rnd()*0.103);
			const loose = rnd()**2 * [19, 13, 24, 21][id];
			const path = [];
			for (let k=0;k<=5;k++) {
				const v=k/5, d=a+curl*v-0.043*sin(v*PI);
				const p=scalp(d,0.81+0.19*v);
				const lift = 1.46 + 1.37*sin(2*a+v) + v*v*loose*0.62;
				path.push([p[0]+cos(d)*lift, p[1]-loose*v**3, p[2]+sin(d)*lift]);
			}
			lock(path,[0.46,0.68,0.56,0.338,0.135,0.019],scale(hair,0.68+rnd()*1.28));
		}
	}
	const longFringe = id === 2 || id === 3;
	const count = close ? (longFringe ? 32 : 27) : (longFringe ? 13 : 10);
	for (let j = 0; j < count; j++) {
		const a = (j + 0.85 * rnd()) * 2 / count - 1;
		const b = a * 1.06 + 0.064 * sin(a * 8);
		const shift = [-0.385, -0.34, -0.52, 0.46][id] * (1 + 0.31 * sin(3.14*a));
		const strand = [];
		const volume = 0.49 + rnd() * 0.55;
		const part = bell((a + (id === 3 ? 0.21 : -0.26)) / 0.53);
		const loose = longFringe ? 7.4 + rnd() ** 1.74 * 16.7 + 8.3 * sin(5*a) : 3.81 + rnd() ** 1.53 * 12.27 + part * (id === 1 ? 9.1 : 5.87);
		for (let k = 0; k <= 8; k++) {
			const t = k / 8;
			const angle = b + shift * (t * t - 0.46) + 0.18 * sin(PI * t) * sin(b * 2.31) + shift * part * t * 0.31;
			const p = scalp(angle, 0.41 + 0.59 * t);
			const sweep = (longFringe ? 8.71 : 5.13)*t*t + 7.12*sin(PI*t) + 0.87;
			const fall = (loose + 2.7 * sin(4 * b)) * t ** 3 * (0.8 + 0.21 * sin(13.2 * b + id));
			const front = p[0] + sweep * cos(angle);
			const z = p[2] + sweep * sin(angle);
			const y = p[1] - fall;
			// 沿額の毛束を横に流しても、途中で額の内側に隠さない。
			const x = t > 0.63 && abs(z) < 62 && y < 90 ? max(front, surface(y,z) + 1.3 + volume*3.97) : front;
			strand.push([x, y, z]);
		}
		const thickness = longFringe ? [1, 4, 6, 8, 8.4, 5.84, 3.42, 1.15, 0.083] : [0.15, 2, 5.1, 6.89, 6.31, 5.24, 3.57, 2.3, 0.27];
		lock(strand, thickness.map(v => v * volume), scale(hair, 0.41 + rnd() * 1.52));
	}
	if (id === 0) {
		for (const side of [-1, 1]) for (let j = 0; j < 9; j += close ? 1 : 3) {
			const a = 1.22 * j + rnd() * 1.99;
			const drop = 19 + rnd() * 25;
			const path = [
				[31 + a, 83, side * 43], [42 + a, 64, side * (51 + j * 0.59)],
				[46 + a, 47, side * (62 + j * 0.58)], [44 + a * 0.7, 26, side * (68 + j * 0.7)],
				[33 + a * 0.6, 7, side * (72 + j * 0.61)], [28 + a * 0.3, -9, side * (73 + j * 0.33)],
				[26 + a * 0.8, -drop * 0.65, side * (72 + j * 0.27)], [30 + a * 1.27, -drop, side * (68 + j * 0.54)],
			];
			lock(path, [1.5, 2.22, 2.57, 1.88, 1.39, 0.78, 0.42, 0.04], scale(hair, 0.83 + rnd() * 0.67));
		}
	}
	// 鼻翼から口元までをわずかに下げ、下顎へなだらかにつなぐ。
	// 眼鏡の蝶番や耳、首の支点は動かさない。
	for (let k=0;k<hairStart*3;k+=3) {
		const y=positions[k+1]*1000;
		const front=ease((positions[k]-0.017)/0.053);
		const bridge=ease((eyeY-3-y)/25) * ease((y+91)/41);
		positions[k+1]+=front*(0.0011*ease((-y-79)/17) - [0.0071,0.0098,0.0081,0.0103][id]*bridge);
	}
	const geometry = new THREE.BufferGeometry();
	geometry.userData.eyes={lids,focus,hairStart,hairUV,headEnd:columns*levels.length,y:eyeY/1000,z:eyeZ/1000};
	geometry.setIndex(indices);
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	// 頬は少ない断面を補間した横筋が残りやすい。鼻背と顎の稜を避けて法線だけを平滑化。
	const normal = geometry.attributes.normal;
	const source = normal.array.slice();
	const filtered = new THREE.Vector3();
	for (let j=2; j<levels.length-2; j++) for (let i=0; i<columns; i++) {
		const n = j*columns+i, at=n*3;
		const lateral = ease((abs(positions[at+2])-0.013)/0.024);
		const amount = 0.114 + 0.69*lateral;
		filtered.set(0,0,0);
		for (let d=-2; d<=2; d++) {
			const weight = d===0 ? 1-0.63*amount : (abs(d)===2 ? 0.09 : 0.225)*amount;
			const p=at+d*columns*3;
			filtered.x+=source[p]*weight;
			filtered.y+=source[p+1]*weight;
			filtered.z+=source[p+2]*weight;
		}
		filtered.normalize();
		normal.setXYZ(n,filtered.x,filtered.y,filtered.z);
	}
	return geometry;
}
