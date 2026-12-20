/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, clamp, dot, float, max, mix, normalWorld, normalize, positionWorld, pow, reflect, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { createRng } from '../../logic/rng.js';

const { PI, sin, cos } = Math;
export const wheelbases = [1.08, 1.14, 1.05, 1.19, 0.84, 1.11];
export const fleetColors = [0xb3d4e8, 0xf5a035, 0xcf4035, 0x449d94, 0xf0e4bf, 0x726496];
export const heights = [1.33, 1.51, 1.161, 1.81, 1.45, 1.46, 1.36];
export const tireRadius = 0.286;

// 上半分のホイールの隣を使う。後窓は座席の背だけを左右対称に描く。
const windshield = { x: 65, width: 94 };
const sideWindow = { x: 161, width: 58 };
const rearWindow = { x: 221, width: 34 };

// 塗膜と窓の映り込み用の街並み。下段の通りに店の庇、看板、格子と窓。
// 上段にはホイールの意匠を描き、車輪だけ走行距離に応じて参照方向を回す。
function streetAtlas() {
	const w = 256, h = 128;
	const pixels = new Uint8Array(w * h * 4);
	const random = createRng(9186);
	function rect(x, y, width, height, rgb, light) {
		for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) {
			const index = (j * w + i % w) * 4;
			for (let c = 0; c < 3; c++) pixels[index + c] = Math.min(255, rgb[c] * light);
			pixels[index + 3] = 255;
		}
	}
	for (let x = 0; x < w; ) {
		const width = 11 + Math.floor(26 * random()), cornice = 20 + Math.floor(15 * random());
		const color = random() < 0.32 ? [119, 216, 255] : [255, 132 + 58 * random(), 53];
		rect(x, 7, width, 52, [13, 21, 36], random() * 0.48);
		for (let j = cornice + 4; j < 55; j += 7) {
			for (let i = 1; i < width - 3; i += 4) {
				rect(x + i, j, 3, 4, color, 0.018 + 0.46 * random() ** 4);
			}
		}
		for (let i = 1; i < width - 4; i += 5) {
			rect(x + i, 10, 4, cornice - 13, color, 0.06 + random() * 0.45);
		}
		rect(x + 1, cornice, width - 2, 2, color, 0.49 + random() * 0.61);
		rect(x, 9, 1, cornice + 9, color, random() * 0.62);
		x += width;
	}
	for (let i = -32; i < 32; i++) for (let j = -32; j < 32; j++) {
		const r = Math.hypot(i, j), angle = Math.atan2(j, i);
		const spoke = Math.abs(sin(angle * 3 + 0.017 * r));
		const light = r > 27 || r < 5 ? 0.79 : r < 7 ? 0.29 : spoke < 0.09 ? 0.17 :
			spoke < 0.29 ? 0.89 : spoke < 0.35 ? 0.31 : r < 22 && r > 12 ? 0.14 : 0.028;
		rect(32 + i, 96 + j, 1, 1, [190, 204, 221], light);
	}
	// リム横の空き領域を、前後と側面から見た車室に使う。外の反射と違い、席は車体と一緒に動く。
	for (const pane of [windshield, sideWindow, rearWindow]) {
		const side = pane === sideWindow, back = pane === rearWindow;
		for (let j = 0; j < 62; j++) for (let i = 0; i < pane.width; i++) {
			const x = back ? Math.abs(i - 5) / (pane.width - 11) : (i + 0.5) * 2 / pane.width - 1;
			const y = j / 61;
			const roof = y > 0.93 - 0.15 * x*x;
			const post = side ? Math.abs(x - 0.05 + y * 0.09) < 0.071 : Math.abs(x) > 0.89 - 0.17*y;
			const dash = y < (side ? 0.14 : back ? 0.29 : 0.23) - 0.048 * x * x;
			const dx = Math.abs(x) - (side ? 0.55 - y * 0.14 : 0.46);
			const seat = Math.abs(dx) < 0.325 - 0.26*y*y && y < 0.47 - dx*dx*1.65;
			const headrest = (dx / 0.169) ** 4 + ((y - 0.537) / 0.181) ** 4 < 1;
			const sx = side ? x - 0.436 : x - 0.38;
			const jaw = Math.abs(sx) < 0.063 + 0.24 * (y - 0.438) && y > 0.438 && y < 0.589;
			const driver = ((sx + 0.011) / 0.125) ** 2 + ((y - 0.648) / 0.168) ** 2 < 1 || jaw;
			const collar = (sx / 0.296) ** 2 + ((y - 0.223) / 0.198) ** 2 < 1;
			const wheel = pane === windshield && Math.abs((sx / 0.231) ** 2 + ((y - 0.244) / 0.254) ** 2 - 1) < 0.195;
			const blocked = roof || post || dash;
			const afternoon = Math.max(0, Math.min(1, y * 1.19 - 0.27 * Math.abs(x)));
			const grain = (random() - 0.5) * 0.023;
			let shade = [49, 79, 98], value = 0.24 + 0.64 * afternoon;
			if (seat || headrest) {
				// 座席の側面と丸い縫い目にだけ、反対側の窓から光が入る。
				const rim = Math.max(0, 1 - Math.abs(dx - 0.126) * 13);
				value = 0.136 + 0.22 * rim + 0.12 * y;
				shade = [73, 66, 56];
			}
			if (!back && (collar || Math.abs(sx) < 0.068 && y > 0.4 && y < 0.49)) {
				value = 0.29 + 0.31 * y - (Math.abs(sx + y * 0.79 - 0.29) < 0.031 ? 0.16 : 0);
				shade = [73, 83, 91];
			}
			if (driver && !back) {
				const hair = y > 0.708 + 0.04 * sin(sx * 11) || sx < -0.096 || side && sx < -0.014;
				const temple = Math.max(0, 0.52 + sx * 2.1 - Math.abs(y - 0.588) * 1.14);
				shade = hair ? [42, 39, 36] : [143, 94, 63];
				const cheek = Math.max(0, 1 - Math.abs(y - 0.56) * 17);
				value = hair ? 0.15 + afternoon * 0.23 : 0.101 + temple * (0.46 + 0.17 * cheek);
				if (!side && Math.abs(y - 0.604) < 0.017 && Math.abs(Math.abs(sx) - 0.061) < 0.031) value *= 0.47;
				if (Math.abs(sx) < 0.047 && Math.abs(y - 0.498) < 0.012) value *= 0.58;
			}
			if (wheel || blocked) {
				value = dash ? 0.134 + 0.177 * Math.max(0, 1 - 27 * Math.abs(y - 0.198)) : 0.106;
				shade = [47, 55, 69];
			}
			if (back && !blocked && j % 7 === 2) value *= 0.87;
			rect(pane.x + i, j + 65, 1, 1, shade, value + grain);
		}
	}
	const map = new THREE.DataTexture(pixels, w, h);
	map.wrapS = THREE.RepeatWrapping;
	map.magFilter = THREE.LinearFilter;
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.needsUpdate = true;
	return map;
}

export function vehicleFinish(u) {
	const map = streetAtlas();
	const material = new THREE.MeshBasicNodeMaterial();
	material.addEventListener('dispose', () => map.dispose());
	material.colorNode = Fn(() => {
		const base = varying(attribute('aTint', 'vec4')).setInterpolation('perspective', 'centroid');
		const panel = varying(attribute('aFinish', 'vec4')).setInterpolation('perspective', 'centroid');
		const paint = attribute('aPaint', 'vec4');
		const rotation = attribute('aWheel', 'vec2');
		const wheel = step(panel.x, -0.01);
		const glazing = step(1, panel.x);
		const normal = normalWorld;
		const eye = normalize(cameraPosition.sub(positionWorld));
		const ray = reflect(eye.negate(), normal);
		// 仮想の道路沿いに投影。車両が街灯の下を通過するとボンネット、窓、天井の順に光が流れる。
		const street = positionWorld.x.sub(positionWorld.z.mul(0.66)).mul(0.029);
		const row = street.add(ray.x.mul(0.31)).sub(ray.z.mul(0.127));
		const env = vec2(row, clamp(ray.y.mul(0.41).add(0.117), 0.015, 0.432));
		const spin = vec2(dot(panel.zw, rotation), panel.z.mul(rotation.y).sub(panel.w.mul(rotation.x)));
		const rim = spin.mul(vec2(0.115, 0.23)).add(vec2(0.125, 0.75));
		const sample = texture(map, mix(env, rim, wheel)).rgb;
		const sky = mix(u.horizon, u.zenith, smoothstep(0.1, 0.85, ray.y));
		const signs = sample.mul(float(1).sub(wheel)).mul(u.lights.mul(1.17).add(0.67));
		// クリア塗装の反射を広げる。カーブで屋根だけが瞬間的に白く飽和しないようにする。
		const flash = pow(clamp(dot(ray, u.sun), 0, 1), 64).mul(u.day).mul(float(1).sub(u.cloud)).mul(1.39);
		const mirror = signs.add(sky.mul(smoothstep(-0.14, 0.51, ray.y)).mul(float(1).sub(u.day.mul(0.41)))).add(flash);
		const edge = pow(float(1).sub(clamp(dot(normal, eye), 0, 1)), 3);
		const gloss = abs(panel.x.sub(glazing));
		const sheen = gloss.mul(gloss.mul(0.57).add(edge.mul(0.72)).add(0.075));
		const sun = max(dot(normal, u.sun), 0).mul(u.day).mul(float(1).sub(u.cloud));
		const ambient = mix(vec3(0.231, 0.268, 0.336), vec3(0.451, 0.515, 0.591), u.day);
		const lighting = ambient.mul(normal.y.mul(0.37).add(0.91)).add(sun.mul(0.45)).add(u.flash)
			.add(vec3(0.52, 0.247, 0.105).mul(abs(normal.z).mul(u.lights)));
		const enamel = paint.rgb.mul(panel.z).add(vec3(0.163, 0.132, 0.107).mul(panel.w));
		const cabinUV = panel.zw.add(vec2(ray.x.sub(ray.z).mul(0.008),ray.y.mul(0.013)));
		const cabin = texture(map, clamp(cabinUV, 0, 1)).rgb;
		const pigment = mix(mix(base.rgb, enamel, base.a), cabin, glazing);
		const surface = mix(pigment, sample, wheel).mul(lighting).mul(mix(1, 0.4, step(0.01, abs(panel.y))));
		const light = max(panel.y, 0).mul(u.lights.mul(0.94).add(0.061))
			.add(max(panel.y.negate(), 0).mul(paint.a.mul(2.22).add(u.lights).add(0.199)));
		// 正面からガラス越しに覗く時は室内が勝り、斜めでは街並みが強く映る。
		const skyLine = smoothstep(0.55, 0.83, cabinUV.y);
		const coat = mix(1, edge.mul(0.58).add(0.237).add(skyLine.mul(0.35)), glazing);
		return surface.add(mirror.mul(sheen).mul(coat)).add(base.rgb.mul(light).min(1.84));
	})();
	return material;
}

const rubber = 0x121922, trim = 0x202832, alloy = 0x9cacba;
const glass = 0x101e2d, rear = 0xff210e, led = 0xc0ebff;
// null は車種と個体ごとの塗装色。ガラス、ゴム、金属と位置を共有しても法線は別にする。
function shell() {
	const points = [], finish = [], colors = [], indices = [];
	const color = new THREE.Color();
	function vertex(p, tint, gloss, glow = 0) {
		const index = points.length / 3;
		points.push(p[0], p[1], p[2]);
		if (tint == null) {
			// 車輪のUVと同じ二成分を、塗装面では足回りの陰と路面からの埃に使う。
			const skirt = 1 - THREE.MathUtils.smoothstep(p[1], 0.09, 0.723);
			const dust = skirt * (0.159 + 0.197 * Math.cos(p[0] * 2.63) ** 2);
			const crease = Math.exp(-(((p[1] - 0.64) / 0.112) ** 2));
			const belt = THREE.MathUtils.smoothstep(p[1], 0.28, 0.741);
			const sheen = 0.603 + 0.317 * belt + 0.213 * crease + 0.077 * Math.cos(p[2] * 7.142 + p[0] * 0.648);
			finish.push(gloss * (1 - skirt * 0.36), glow, sheen - 0.4 * skirt, dust);
		} else {
			finish.push(gloss, glow, p[3] ?? 0, p[4] ?? 0);
		}
		color.set(tint ?? 0);
		colors.push(color.r, color.g, color.b, tint == null ? 1 : 0);
		return index;
	}
	function surface(rows, tint, gloss, glow = 0, close = false, cap = false) {
		let previous;
		for (const row of rows) {
			const ring = row.map(p => vertex(p, tint, gloss, glow));
			if (previous) {
				for (let i = 0; i < ring.length - (close ? 0 : 1); i++) {
					const j = (i + 1) % ring.length;
					indices.push(previous[i], previous[j], ring[j], previous[i], ring[j], ring[i]);
				}
			}
			previous = ring;
		}
		if (cap) {
			for (let k = 1; k < previous.length - 1; k++) indices.push(previous[0], previous[k], previous[k + 1]);
		}
	}
	function geometry(count) {
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
		geo.setAttribute('aTint', new THREE.Float32BufferAttribute(colors, 4));
		geo.setAttribute('aFinish', new THREE.Float32BufferAttribute(finish, 4));
		for (const [key, size] of [['aPaint', 4], ['aWheel', 2]]) {
			const data = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size);
			geo.setAttribute(key, data.setUsage(THREE.DynamicDrawUsage));
		}
		geo.setIndex(indices);
		geo.computeVertexNormals();
		return geo;
	}
	return { surface, geometry };
}

// 左右と前後の面にもふくらみを付けて、映る空と窓枠の境目を連続させる。
function contour(y, left, right, z, edge, steps = 3) {
	const row = [];
	for (let i = 0; i < 4; i++) {
		const x0 = i === 0 || i === 3 ? left + edge : right - edge;
		const z0 = i < 2 ? z - edge : edge - z;
		for (let j = 0; j <= steps; j++) {
			const a = (i - 1 + j / steps) * PI / 2;
			row.push([x0 + edge * sin(a), y, z0 + edge * cos(a)]);
		}
		if (steps < 3) continue;
		const middle = (left + right) / 2;
		if (i % 2 === 0) {
			for (const t of [-0.63, 0.02, 0.63]) {
				const side = i === 0 ? 1 : -1;
				row.push([middle + side * t * ((right - left) / 2 - edge), y, side * (z + 0.018 * (1 - t * t))]);
			}
		} else row.push([i === 1 ? right + 0.018 : left - 0.018, y, 0]);
	}
	return row;
}

function wheel(surface, x, side, scale) {
	const ring = (r, depth, uv = 0, n = 16) => Array.from({ length: n }, (_, i) => {
		const a = side * i * PI * 2 / n;
		return [x + cos(a) * r / scale, tireRadius + sin(a) * r, side * depth, uv * cos(a), uv * sin(a)];
	});
	const lip = (r, depth) => Array.from({ length: 11 }, (_, k) => {
		const a = side * (k / 10 * PI + 0.023) + (side < 0 ? PI : 0);
		return [x + r * cos(a) / scale, tireRadius + r * sin(a), side * depth];
	});
	// 車軸を囲む内張りと塗装したアーチの見切り。側面はなだらかにリムに落とす。
	surface([lip(0.354, 0.795), lip(0.331, 0.823)], null, 0.46);
	surface([lip(0.331, 0.823), lip(0.269, 0.796)], 0x07090d, 0.01);
	surface([ring(tireRadius, 0.565), ring(tireRadius, 0.779), ring(0.262, 0.814), ring(0.202, 0.821)], rubber, 0.076, 0, true);
	surface([ring(0.205, 0.821), ring(0.192, 0.826), ring(0.183, 0.819)], alloy, 0.79, 0, true);
	const hub = ring(0.184, 0.819, 1);
	const center = [x, tireRadius, side * 0.832, 0, 0];
	for (let k = 0; k < hub.length; k += 2) {
		surface([[hub[k], hub[k + 1]], [center, hub[(k + 2) % hub.length]]], alloy, -0.28);
	}
}

export function chassis(variant, count) {
	const { surface, geometry } = shell();
	const distant = variant === fleetColors.length;
	const coupe = variant === 2, van = variant === 3, mini = variant === 4, pickup = variant === 5;
	const h = heights[variant];
	const [left, right, back, front, taper] = [
		[-1.467, 1.071, -0.946, 0.427, 0.594],
		[-1.54, 1.238, -1.271, 0.842, 0.624],
		[-1.395, 0.975, -0.741, 0.326, 0.548],
		[-1.55, 1.369, -1.482, 0.974, 0.665],
		[-1.426, 1.152, -1.074, 0.703, 0.623],
		[-0.354, 1.201, -0.27, 0.649, 0.613],
		[-1.472, 1.086, -1.06, 0.566, 0.606],
	][variant];
	const ring = (y, a, b, z, radius) => contour(y, a, b, z, radius, distant ? 1 : 3);
	const sill = ring(0.774, left, right, 0.711, 0.239);
	const shoulder = ring(0.718, -1.559, 1.463, 0.748, 0.271);
	const crown = ring(h - 0.105, back, front, taper, 0.182);
	const roof = ring(h - 0.011, back + 0.115, front - 0.118, taper - 0.087, 0.173);
	const waist = ring(0.534, -1.627, 1.626, 0.777, 0.254);
	const lower = ring(0.283, -1.568, 1.594, 0.756, 0.21);
	if (distant) {
		surface([ring(0.048, -1.341, 1.358, 0.68, 0.16), lower], rubber, 0.05, 0, true);
		surface([lower, waist, sill], null, 0.31, 0, true);
		surface([sill, crown], glass, 0.59, 0, true);
		surface([crown, roof], null, 0.36, 0, true, true);
		for (const side of [-1, 1]) {
			for (const z of [-0.447, 0.447]) {
				const lamps = y => [[side * 1.634, y, z + side * 0.145], [side * 1.634, y, z - side * 0.145]];
				surface([lamps(0.491), lamps(0.592)], side > 0 ? led : rear, 0.11, side > 0 ? 4.7 : -2);
			}
			const pillar = (y, z) => [[-0.12 - side * 0.066, y, side * z], [-0.12 + side * 0.066, y, side * z]];
			surface([pillar(0.775, 0.719), pillar(h - 0.105, taper + 0.011)], trim, 0.25);
		}
		return geometry(count);
	}
	surface([ring(0.157, -1.423, 1.456, 0.695, 0.18), lower], trim, 0.139, 0, true);
	surface([lower, ring(0.353, -1.601, 1.617, 0.765, 0.22), waist,
		ring(0.64, -1.615, 1.599, 0.774, 0.272), shoulder, sill], null, 0.399, 0, true);
	const tween = (t, extra = 0) => {
		const mix = (a, b) => a + (b - a) * t;
		return ring(mix(0.774, h - 0.105), mix(left, back) - extra, mix(right, front) + extra,
			mix(0.711, taper) + extra, mix(0.239, 0.182));
	};
	surface([sill, tween(0.04)], alloy, 0.68, 0, true);
	surface([tween(0.04), tween(0.137, 0.012)], trim, 0.285, 0, true);
	// 角の柱でUVを分割。既存のホイール用座標を使うため車ごとの属性も描画回数も増えない。
	const panes = [tween(0.137, 0.012), tween(0.51, 0.043), tween(0.89, 0.014)];
	for (const start of [1, 9, 13, 21]) {
		const side = start === 1 || start === 13;
		const pane = side ? sideWindow : start === 9 ? windshield : rearWindow;
		const count = side ? 8 : 4;
		const rows = panes.map((ring, j) => {
			const axis = side ? 0 : 2;
			const a = ring[start][axis], b = ring[(start + count) % ring.length][axis];
			return Array.from({ length: count + 1 }, (_, k) => {
				const p = ring[(start + k) % ring.length];
				// 反対側の側窓は頂点順が逆になる。横顔と運転席はどちらからも進行方向へ向ける。
				const offset = (p[axis] - a) / (b - a);
				const u = pane === rearWindow ? Math.abs(2 * offset - 1) : start === 13 ? 1 - offset : offset;
				return [...p, (pane.x + 5.5 + (pane.width - 11) * u) / 256, (69 + 26 * j) / 128];
			});
		});
		surface(rows, glass, 1.578);
	}
	surface([tween(0.89, 0.014), crown], 0x18232a, 0.317, 0, true);
	// フロントの両端に太いモール。天井から覗くルームミラーも同じ傾斜面に重ねる。
	for (const sign of [-1, 1]) {
		const post = [[0, 0], [0.137, 0.012], [0.51, 0.043], [0.89, 0.014], [1, 0]].map(([t, extra]) => {
			const arc = tween(t, extra + 0.006);
			const start = sign === 1 ? 9 : 12;
			return [arc[start], arc[start + 1]];
		});
		surface(post, trim, 0.371);
	}
	const mirror = (t, w) => {
		const [x, y] = tween(t, 0.044 - 0.061 * (t - 0.51))[11];
		return [[x, y, w], [x, y, -w]];
	};
	surface([mirror(0.765, 0.127), mirror(0.886, 0.119)], trim, 0.089);
	const roofPaint = van ? 0xfaf4dc : mini ? 0x21565a : null;
	surface([crown, ring(h - 0.047, back + 0.038, front - 0.047, taper - 0.024, 0.178), roof,
		ring(h, back + 0.231, front - 0.26, taper - 0.231, 0.13)], roofPaint, 0.433, 0, true, true);
	const box = (x, y, z, w, height, depth, tint, gloss, glow = 0) => {
		const profile = (v, d) => contour(v, x - w / 2 + d, x + w / 2 - d, depth / 2 - d, Math.min(w, depth) * 0.22, 1)
			.map(([a, b, c]) => [a, b, c + z]);
		surface([profile(y, 0), profile(y + height, Math.min(w, depth, height) * 0.19)], tint, gloss, glow, true, true);
	};
	const middle = (back + front) / 2;
	if (variant === 1) {
		box(-0.087, h - 0.004, 0, 0.321, 0.041, 0.737, trim, 0.28);
		box(-0.087, h + 0.037, 0, 0.254, 0.088, 0.654, 0xffc059, 0.29, 0.817);
		for (const x of [-0.217, 0.043]) box(x, h + 0.052, 0, 0.012, 0.037, 0.438, 0x433325, 0.24);
	}
	else if (van) {
		for (const z of [-0.413, 0, 0.413]) box(-0.256, h, z, 1.703, 0.042, 0.041, alloy, 0.27);
	} else if (!mini) box(middle, h - 0.008, 0, (front - back) * 0.631, 0.021, 0.759, 0x172237, 0.79);
	if (pickup) {
		box(-0.944, 0.741, 0, 1.159, 0.039, 1.207, trim, 0.106);
		for (const z of [-0.638, 0.638]) box(-0.94, 0.716, z, 1.213, 0.127, 0.091, alloy, 0.32);
		box(-0.742, 0.779, -0.139, 0.6, 0.276, 0.647, 0x9b7954, 0.07);
	}
	if (coupe) {
		for (const z of [-0.48, 0.48]) box(-1.43, 0.723, z, 0.069, 0.143, 0.054, trim, 0.22);
		box(-1.435, 0.861, 0, 0.1, 0.049, 1.317, trim, 0.46);
	}

	for (const side of [-1, 1]) {
		// ドアピラーもガラスと同じ断面に沿わせる。配送車は後席部をパネルで塞ぐ。
		function frame(x0, x1, width, color, gloss) {
			const rows = [0, 0.51, 1].map(t => {
				const x = x0 + (x1 - x0) * t;
				const z = 0.735 + (taper - 0.711) * t + 0.047 * (t === 0.51 ? 1 : 0);
				const y = 0.774 + (h - 0.879) * t;
				return [[x - side * width / 2, y, z * side], [x + side * width / 2, y, z * side]];
			});
			surface(rows, color, gloss);
		}
		frame(left + 0.23, back + 0.185, 0.12, null, 0.403);
		frame(right - 0.237, front - 0.18, 0.077, trim, 0.39);
		if (van) frame(-0.613, -0.61, 1.451, null, 0.37);
		else if (!pickup) frame(coupe ? -0.413 : -0.121, coupe ? -0.365 : -0.084, 0.104, trim, 0.28);
		if (van) box(-0.622, 0.97, 0.745 * side, 1.478, 0.084, 0.022, 0xe8a153, 0.155);
		const handle = (x, width, y, z, height, tint, shine) => {
			const row = v => [[x - side * width / 2, v, side * z], [x + side * width / 2, v, side * z]];
			surface([row(y), row(y + height)], tint, shine);
		};
		handle(0.024, 0.158, 0.654, 0.795, 0.029, alloy, 0.72);
		if (!pickup && !coupe) handle(-0.724, 0.158, 0.65, 0.79, 0.029, alloy, 0.72);
		handle(-0.04, 1.243, 0.242, 0.771, 0.022, alloy, 0.45);
		if (!pickup) handle(-0.106, 0.011, 0.283, 0.796, 0.456, trim, 0.1);
		box(right - 0.289, 0.777, side * 0.782, 0.169, 0.086, 0.216, trim, 0.41);
		box(right - 0.289, 0.819, side * 0.81, 0.164, 0.058, 0.177, null, 0.42);
		for (const x of [-1.037, 1.057]) wheel(surface, x, side, wheelbases[variant]);

		// 灯具はバンパーの角を回り込む一筆の光と、奥に沈んだ発光部で構成。
		const frontEnd = side > 0;
		const strip = (height, depth) => {
			const row = [];
			for (const hand of [-1, 1]) {
				const sign = -side * hand;
				for (let k = 0; k <= 4; k++) {
					const a = (hand < 0 ? 4 - k : k) * PI / 8;
					row.push([side * (1.371 + depth * cos(a)), height, sign * (0.519 + depth * sin(a))]);
				}
			}
			return row;
		};
		const y = frontEnd ? 0.557 : 0.602;
		const color = frontEnd ? led : rear;
		surface([strip(y - 0.068, 0.272), strip(y + 0.044, 0.269)], trim, 0.73);
		surface([strip(y, 0.282), strip(y + (frontEnd ? 0.021 : 0.034), 0.28)], color, 0.14, frontEnd ? 2.71 : -1.64);
		for (const z of [-0.461, 0.461]) {
			const lens = v => [[side * 1.659, v, z + side * 0.071], [side * 1.659, v, z - side * 0.071]];
			surface([lens(y - 0.052), lens(y - 0.01)], color, 0.26, frontEnd ? 7.5 : -2.6);
		}
		const grille = v => [[side * 1.646, v, side * 0.531], [side * 1.646, v, -side * 0.531]];
		surface([grille(0.267), grille(0.389)], trim, 0.275);
		const plate = v => [[side * 1.653, v, side * 0.152], [side * 1.653, v, -side * 0.152]];
		surface([plate(0.296), plate(0.371)], frontEnd ? 0xbfc4cf : 0xffbe6b, 0.05, 0.141);
	}
	return geometry(count);
}
