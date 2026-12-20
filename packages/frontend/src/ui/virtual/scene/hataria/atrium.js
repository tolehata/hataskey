/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Facades, fadingDetail, HOME, OFFICE, LAMP, ENGINE, BEACON, LOUNGE } from './facades.js';

// 高架から庭を見下ろす区間は軽い遠景のまま通過し、接近して初めて水面と植栽の細部を描く。
export const gardenNear = 41, gardenFar = 56;
const dark = 0x303944, zinc = 0x536473, limestone = 0xb4b1a4, pearl = 0xd3cbb9;
const bronze = 0x9d7857, gold = 0xffb96a;
const { sin, cos, PI } = Math;

// 庭の両翼は地面まで続く独立したコアで支え、間の空隙へ共用階が張り出す。
// 各曲面の角度ごとに空を映す。側壁だけの帯は上下の重なる面を作らない。
function rounded(batch, x, y, z, width, height, depth, radius, color, kind = 0, seed = 1, inset = 0, close = true) {
	const loop = (h, cut) => {
		const points = [];
		for (let q = 0; q < 4; q++) {
			const cx = x + (q < 2 ? 1 : -1) * (width * 0.5 - radius);
			const cz = z + (q % 3 ? -1 : 1) * (depth * 0.5 - radius);
			for (let i = 0; i <= 4; i++) {
				const a = PI * (q + i / 4) * 0.5;
				points.push([cx + sin(a) * (radius - cut), h, cz + cos(a) * (radius - cut)]);
			}
		}
		return points;
	};
	const low = loop(y, 0), high = loop(y + height, inset);
	for (let i = 0; i < low.length; i++) {
		const j = (i + 1) % low.length;
		batch.quad(low[i], low[j], high[j], high[i], color, kind, seed + i * 17);
	}
	if (!close) return;
	for (let i = 1; i < high.length - 1; i += 2) {
		batch.quad(high[0], high[i], high[i + 1], high[i + 2], color);
		batch.quad(low[0], low[i + 2], low[i + 1], low[i], color);
	}
}

// 共用棟と庭園の両翼で同じ工法の住戸を組む。奥壁が Z=0、窓の外が +Z。
// 躯体、室内の小物、反射ガラスを分ける。遠くからも梁と窓の奥行きは残す。
export function gardenSuite(shell, { fine, glass }, x, y, z, yaw, width, height, depth, seed) {
	const starts = [shell, fine, glass].map(batch => batch.quadCount * 12);
	const side = seed % 2 ? 1 : -1;
	const half = width * 0.5, end = depth + 1.12 + 0.13 * cos(seed);
	const warm = seed % 5 !== 1;
	const lit = seed % 7 !== 4;
	const light = warm ? 0xffc584 : 0xb8d6df;
	const plaster = lit ? warm ? 0xd79a69 : 0x72909c : 0x4b5560;
	const frame = seed % 3 ? bronze : dark;
	const wood = 0x835538;
	// 天井の間接光を壁の四隅まで減衰させる。光源や影マップを部屋ごとに増やさない。
	const wash = (a, b, c, d, color, factors) => {
		shell.quad(a, b, c, d, color, lit ? LOUNGE : 0);
		const start = (shell.quadCount - 1) * 12;
		for (let k = 0; k < 12; k++) shell.tint[start + k] *= factors[Math.floor(k / 3)];
	};
	const wall = (batch, l, r, low, high, front, tint, kind = 0) => {
		batch.quad([l, low, front], [r, low, front], [r, high, front], [l, high, front], tint, kind);
	};
	const back = 0.043;
	const head = height - 0.18;
	shell.block(0, -0.21, (end - 0.36) / 2, width + 0.4, 0.23, end + 0.36, limestone, 0, 0, 0.21);
	shell.block(0, head, (end - 0.34) / 2, width + 0.29, 0.18, end + 0.34, 0x76706a);
	wash([-half, 0, back], [half, 0, back], [half, head, back], [-half, head, back],
		plaster, side > 0 ? [0.17, 0.32, 1.36, 0.78] : [0.34, 0.17, 0.69, 1.31]);
	wash([-half, head, back], [half, head, back], [half, head, depth], [-half, head, depth],
		light, [0.49, 0.72, 0.18, 0.27]);
	wash([-half, 0.024, depth], [half, 0.024, depth], [half, 0.024, back], [-half, 0.024, back],
		wood, [0.27, 0.23, 0.84, 0.55]);
	for (const dir of [-1, 1]) {
		const u = dir * (half - 0.12);
		shell.block(u, 0, depth * 0.5, 0.24, head, depth, 0x725849);
		shell.block(u, -0.04, depth + 0.12, 0.28, height - 0.06, 0.32, frame);
		const p = dir * (half - 0.243), a = dir > 0 ? back : depth, b = dir > 0 ? depth : back;
		wash([p, 0, a], [p, 0, b], [p, head, b], [p, head, a], plaster, [0.21, 0.12, 0.48, 0.61]);
	}
	// 窓台・方立・欄間のガラスは手すりより一歩奥に納める。
	shell.block(0, 0.025, depth, width, 0.109, 0.116, dark);
	shell.block(0, head - 0.13, depth, width, 0.13, 0.116, dark);
	const panes = Math.max(3, Math.round(width / 1.54));
	for (let j = 1; j < panes; j++) {
		const u = width * (j / panes - 0.5);
		shell.block(u, 0.12, depth, 0.066, head - 0.22, 0.104, dark);
		wall(fine, u - 0.028, u - 0.007, 0.12, head - 0.13, depth + 0.056, bronze);
	}
	wall(glass, -half + 0.15, half - 0.15, 0.12, head - 0.11, depth, 0x6c8b9d);
	wall(fine, -half, half, head - 0.55, head - 0.505, depth + 0.031, dark);
	wall(shell, -half, half, -0.163, -0.088, end + 0.005, bronze);
	shell.block(0, 1.01, end - 0.11, width, 0.061, 0.087, frame);
	for (const dir of [-1, 1]) {
		shell.block(dir * (half - 0.039), 1.01, (depth + end) / 2, 0.078, 0.061, end - depth - 0.16, frame);
	}
	for (let j = 0; j <= panes; j++) {
		const u = (width - 0.084) * (j / panes - 0.5);
		shell.block(u, 0, end - 0.11, 0.052, 1.02, 0.065, zinc);
	}
	wall(glass, -half, half, 0.22, 1, end - 0.108, 0x93a8ad);
	wall(fine, -half, half, 0.18, 0.23, end - 0.069, frame);
	const lamp = lit ? ENGINE : 0;
	const spot = side * Math.min(width * 0.207, half - 1.24);
	fine.block(spot, head - 0.093, depth * 0.52, 1.52, 0.063, 0.123, light, lamp);
	fine.block(0, head - 0.032, 0.16, width - 0.69, 0.033, 0.16, light, lamp);
	// 壁際の低いソファ、布張りの背、突板のテーブル。反対側は本棚か書き物机。
	const couch = [0x6e8073, 0xb07652, 0x826761, 0x59656c][seed % 4];
	const seat = -spot;
	fine.block(seat, 0.11, 0.68, 1.92, 0.33, 0.84, couch);
	fine.block(seat, 0.38, 0.32, 1.92, 0.49, 0.21, couch);
	for (const dir of [-1, 1]) {
		fine.block(seat + dir * 0.89, 0.3, 0.71, 0.143, 0.36, 0.76, couch);
		fine.block(seat + dir * 0.396, 0.43, 0.737, 0.77, 0.081, 0.69, couch);
	}
	fine.block(seat + 0.16, 0.055, 1.53, 0.48, 0.306, 0.34, dark);
	fine.block(seat + 0.16, 0.36, 1.53, 1.19, 0.065, 0.56, wood, lit ? LAMP : 0);
	fine.block(seat + 0.31, 0.43, 1.48, 0.32, 0.051, 0.21, pearl);
	wall(fine, seat - 0.71, seat + 0.71, 1.13, 2.04, 0.082, dark);
	wall(fine, seat - 0.65, seat + 0.65, 1.19, 1.98, 0.092, seed % 3 ? 0x528287 : 0x8b493c, lit ? LAMP : 0);
	wall(fine, seat - 0.65, seat + 0.65, 1.19, 1.41, 0.099, 0x464848);
	if (seed % 3) {
		const books = [0x89412a, 0xd8b477, 0x54606c, 0x807c58, 0xad7554];
		wall(fine, spot - 0.81, spot + 0.81, 0.1, 1.85, 0.21, 0x412f28);
		for (const dir of [-1, 1]) {
			const u = spot + dir * 0.81;
			const a = dir > 0 ? 0.46 : 0.21, b = dir > 0 ? 0.21 : 0.46;
			fine.quad([u, 0.04, a], [u, 0.04, b], [u, 1.85, b], [u, 1.85, a], wood);
			wall(fine, u - 0.035, u + 0.035, 0.04, 1.85, 0.462, wood);
		}
		for (let j = 0; j < 4; j++) {
			const base = 0.21 + j * 0.415;
			wall(fine, spot - 0.84, spot + 0.84, base - 0.073, base, 0.45, wood);
			fine.quad([spot - 0.81, base, 0.45], [spot + 0.81, base, 0.45], [spot + 0.81, base, 0.21], [spot - 0.81, base, 0.21], wood);
			for (let k = 0; k < 9; k++) {
				if ((k + seed + j * 3) % 8 === 1) continue;
				const u = spot - 0.75 + k * 0.17;
				wall(fine, u, u + 0.156, base, base + 0.27 + 0.047 * cos(j + k), 0.427, books[(j * 3 + k) % 5], lit ? LAMP : 0);
			}
		}
	} else {
		fine.block(spot, 0.03, 0.63, 1.57, 0.64, 0.68, 0x503c32);
		fine.block(spot, 0.67, 0.63, 1.74, 0.075, 0.84, wood);
		fine.block(spot, 0.73, 0.43, 0.11, 0.25, 0.11, dark);
		fine.block(spot, 0.94, 0.43, 0.81, 0.43, 0.089, dark);
		wall(fine, spot - 0.38, spot + 0.38, 0.97, 1.34, 0.48, 0x486976, lit ? LOUNGE : 0);
	}
	const pendulum = 1.56 + 0.13 * cos(seed * 0.83);
	fine.block(spot, pendulum, 1.24, 0.025, head - pendulum, 0.025, dark);
	fine.drum(spot, pendulum - 0.18, 1.24, 0.285, 0.22, light, lamp, 1, 8);
	fine.drum(spot, pendulum + 0.04, 1.24, 0.126, 0.094, bronze, 0, 1, 6);
	// 畳んだままのカーテン。裾の出を交互に変え、斜めからは襞の影を見せる。
	for (let j = 0; j < 5 + seed % 5; j++) {
		const u = side * (half - 0.26 - j * 0.124), v = depth - 0.16 + 0.042 * cos(j * PI);
		wall(fine, u - 0.065, u + 0.065, 0.14, head - 0.09, v, j % 2 ? 0x986f54 : 0xd2b795, lit ? LAMP : 0);
	}
	if (seed % 3 !== 1) {
		const px = side * width * 0.25;
		fine.block(px, 0.012, end - 0.4, 1.61, 0.39, 0.44, 0x574139);
		for (let k = -2; k <= 2; k++) {
			const h = 0.37 + 0.16 * sin(seed + k * 2.1);
			fine.drum(px + k * 0.28, 0.32, end - 0.4, 0.24, h, k % 2 ? 0x537451 : 0x405a42, 0, 1, 6);
		}
	}
	const c = cos(yaw), s = sin(yaw);
	for (const [i, batch] of [shell, fine, glass].entries()) {
		const p = batch.positions;
		for (let j = starts[i]; j < batch.quadCount * 12; j += 3) {
			const u = p[j], v = p[j + 2];
			p[j] = x + u * c + v * s;
			p[j + 1] += y;
			p[j + 2] = z - u * s + v * c;
		}
	}
}

export function createAtrium(parent, mat, rooms) {
	const mass = new Facades(), ribs = new Facades(), distant = new Facades();
	// 中央シャフトと、階ごとに左右へ少しずつ振れる集合住宅。
	rounded(mass, 0, -72, 1.48, 12.75, 70.7, 14.4, 3.1, zinc, OFFICE, 730);
	for (let floor = 0; floor < 20; floor++) {
		const y = -69.8 + floor * 3.349;
		const publicFloor = floor % 5 === 4;
		const w = publicFloor ? 15.9 : 14.42;
		const x = 0.772 * sin(floor * 0.541);
		const z = -0.38 + 0.33 * cos(floor * 0.93);
		rounded(mass, x, y, z, w, 3.354, 14.9, 3.4, publicFloor ? 0x998978 : 0x617482, publicFloor ? OFFICE : HOME, 700 + floor * 61);
		rounded(mass, x, y, z, w + 1.31, 0.291, 16.02, 3.73, publicFloor ? pearl : 0x908e84, 0, 1, 0.058);
		rounded(ribs, x, y - 0.087, z, w + 1.21, 0.131, 15.94, 3.71, dark, 0, 1, 0, false);
		if (publicFloor) rounded(mass, x, y + 0.087, z, w + 1.34, 0.068, 16.043, 3.73, gold, LAMP, 1, 0, false);
		if (rooms && (floor > 12 || publicFloor)) {
			gardenSuite(mass, rooms, x, y + 0.25, z - 7.46, PI, w - 7.1, 3.139, 2.27 + 0.18 * sin(floor), floor);
			continue;
		}
		for (let j = -3; j <= 3; j++) {
			const px = x + 1.21 * j;
			ribs.block(px, y + 0.25, z - 7.882, 0.051, 0.843, 0.063, bronze);
			if ((floor * 13 + j) % 4 === 0) {
				ribs.block(px, y + 0.28, z - 7.706, 1.14, 0.25, 0.433, dark);
				ribs.block(px, y + 0.53, z - 7.706, 1.08, 0.245, 0.39, 0x384836, 0, 0, 0.16);
			}
		}
		ribs.block(x, y + 1.065, z - 7.882, 7.36, 0.055, 0.081, zinc);
	}
	// 水盤は深さ 0.52 m。受け梁と埋め込みの帯照明は水底より下に収める。
	rounded(mass, 0, -2.848, 1.439, 19.9, 2.19, 20.58, 3.3, dark, OFFICE, 27);
	rounded(mass, 0, -1.036, 1.439, 20.44, 0.385, 20.86, 3.25, limestone, 0, 1, 0.095);
	rounded(mass, 0, -1.125, 1.439, 20.313, 0.066, 20.79, 3.25, 0xda9c63, LAMP, 1, 0, false);
	rounded(mass, 0, -0.684, 5.209, 16.65, 0.694, 6.087, 1.4, 0x5b5551);
	// 前縁を横切る遊歩道の下。水底に板が突き抜けないよう中央を空ける。
	mass.block(0, -0.667, -7.11, 14.1, 0.666, 1.88, zinc, 0, 0, 0.17);
	mass.block(0, -0.212, -8.063, 13.61, 0.037, 0.041, bronze);
	for (const side of [-1, 1]) {
		const right = side > 0, inner = right ? 10.59 : 8.8;
		const x = side * (inner + 3.22);
		const top = right ? 11.06 : 10.61;
		rounded(mass, x, -72, 0.23, 6.44, top + 72, 20.89, 1.82, right ? 0x5e6877 : 0x646461, HOME, right ? 673 : 296);
		// 花壇のある斜めの別棟にも地下まで連続する脚を付ける。
		const wing = right ? 12.36 : -10.45;
		const wingTop = right ? -5.95 : -4.91;
		rounded(mass, wing, -72, -12.46, 7.78, 72 + wingTop, 8.3, 2.34, zinc, OFFICE, right ? 349 : 539);
		rounded(mass, wing, wingTop - 0.465, -12.46, 8.98, 0.54, 9.7, 2.34, limestone);
		// 斜めの棟の裏側は周遊の帰路に見える。庭側の居室の奥に通路と外窓を通す。
		// terrace.js の角の支点と回転に揃えて、梁が窓の手前へ突き出さないようにする。
		const yaw = right ? -0.51 : 0.307, length = right ? 4.58 : 8.66;
		const wall = (u, h, depth) => {
			const dx = side * (0.58 + u), dz = -1.23 - depth;
			return [(right ? 8.93 : -5.05) + dx * cos(yaw) + dz * sin(yaw), h,
				(right ? -11.52 : -10.67) - dx * sin(yaw) + dz * cos(yaw)];
		};
		const from = right ? -5.75 : -4.7, to = from + 3.14 * (right ? 3 : 4);
		if (rooms) {
			const [bx, , bz] = wall((length + 0.75) / 2, from, 5.58);
			for (let j = 0; j < (right ? 3 : 4); j++) {
				gardenSuite(mass, rooms, bx, from + 0.24 + j * 3.14, bz, yaw + PI, right ? 4.02 : 7.39, 2.93, 2.31, (right ? 12 : 31) + j);
			}
		}
		const line = [[0.13, 3.34], [0.13, 4.74], [0.45, 5.243], [0.99, 5.55], [length - 0.24, 5.55], [length - 0.24, 3.31]];
		if (right) line.reverse();
		for (let j = 1; j < line.length; j++) {
			const [ax, az] = line[j - 1], [bx, bz] = line[j];
			mass.quad(wall(ax, from, az), wall(bx, from, bz), wall(bx, to, bz), wall(ax, to, az), zinc, HOME, 311 + j);
			for (let h = from; h < to - 0.1; h += 3.14) {
				ribs.quad(wall(ax, h + 0.22, az + 0.012), wall(bx, h + 0.22, bz + 0.012),
					wall(bx, h + 0.32, bz + 0.012), wall(ax, h + 0.32, az + 0.012), bronze);
			}
		}
		for (let f = -7; f <= 1; f++) {
			const y = f * 6.98;
			rounded(mass, x, y - 0.19, 0.23, 7.03, 0.335, 21.52, 2.13, limestone);
			if (f < 0) rounded(mass, wing, y - 0.118, -12.46, 8.26, 0.308, 8.74, 2.4, 0x939087);
		}
		for (const dir of [-1, 1]) {
			const px = x + dir * 1.508;
			mass.block(px, -70, -10.193, 0.311, 70 + top, 0.42, 0x817d75, 0, 0, 0.09);
			ribs.block(px, -68, -10.421, 0.092, 68 + top, 0.039, bronze);
			for (let y = -63; y < 10; y += 6.98) ribs.block(px, y + 0.2, -10.447, 0.087, 0.39, 0.023, gold, LAMP);
		}
		rounded(mass, x, top - 0.19, 0.23, 7.36, 0.39, 21.641, 2.01, pearl);
		rounded(mass, x, top + 0.19, 0.26, 4.87, 1.21, 14.46, 1.84, dark, OFFICE, 88);
		rounded(ribs, x, top + 1.4, 0.26, 5.1, 0.117, 14.69, 1.93, bronze);
		for (let i = -3; i <= 3; i++) {
			ribs.block(x, top + 1.58, i * 1.67, 3.06, 0.095, 1.38, 0x394d63);
			ribs.block(x, top + 1.41, i * 1.67, 1.07, 0.17, 1, zinc);
		}
		ribs.drum(x, top + 1.38, -6.13, 0.063, 1.86, dark, 0, 1, 8);
		ribs.drum(x, top + 3.21, -6.13, 0.079, 0.126, 0xff4a35, BEACON, 1, 8);
	}
	// 奥のホールは実際に窓の内側を作るので壁を引き、下層は左右を結ぶ背骨にする。
	rounded(mass, 0, -71, 11.715, 22.39, 78.56, 3.53, 1.497, 0x696b70, OFFICE, 276);
	rounded(mass, 0, -6.968, 8.11, 19.32, 6.959, 7.67, 1.441, 0x706b66, HOME, 963);
	rounded(mass, 0, 7.24, 8.83, 20.64, 0.489, 8.83, 1.541, limestone);
	rounded(mass, 0, 7.66, 9.03, 16.89, 1.66, 5.92, 2.29, zinc, OFFICE, 418);
	rounded(mass, 0, 9.31, 9.03, 17.81, 0.221, 6.741, 2.61, pearl);
	// 地上のポルティコは外周に灯りを回し、細い柱で上のデッキを受ける。
	rounded(mass, 0, -70.39, 0, 32.81, 4.62, 25.53, 4.191, 0x655a52, OFFICE, 128);
	rounded(mass, 0, -65.78, 0, 35.45, 0.494, 28.82, 4.812, 0x90887e);
	for (let i = -4; i <= 4; i++) {
		ribs.drum(i * 2.383, -70.1, -13.79, 0.168, 4.36, limestone, 0, 1, 10);
		ribs.block(i * 2.383, -66.11, -13.39, 1.83, 0.071, 0.14, gold, LAMP);
	}
	// 廊下や植栽が消える遠距離だけ、庭の輪郭と奥の吹き抜けを外皮で補完。
	distant.block(0, -0.634, -1, 14.31, 0.69, 14.203, 0x676f5b, 0, 0, 1.28);
	rounded(distant,0,0.034,-1.81,6.47,0.09,7.43,2.79,0x3c6e71);
	distant.block(0, 0.114, -7.84, 12.62, 0.1, 0.093, gold,LAMP);
	for(let i=-4;i<=4;i++){
		distant.block(i*1.51,0.035,-7.84,0.083,1.01,0.083,bronze);
		distant.block(i*1.51,1.07,-7.84,1.52,0.056,0.089,limestone);
		if(i%2) distant.drum(i*1.51,0.99,-7.84,0.091,0.26,gold,BEACON,1,8);
	}
	distant.block(0, 0, 7.15, 18.374, 7.268, 4.12, 0x615a52, OFFICE, 568, 0.65);
	for (const side of [-1, 1]) {
		const x = side < 0 ? -8.93 : 10.72;
		distant.block(x, -6.777, 0, 3.06, 17.26, 20.841, zinc, HOME, 381, 0.93);
		distant.block(side < 0 ? -10.42 : 12.39, -6, -12.47, 8.56, side < 0 ? 13.92 : 9.771, 8.4, zinc, HOME, 572, 1.43);
		for (let i = 0; i < 4; i++) {
			const px=side*(4.42+0.71*sin(i)),pz=2.39-i*2.43;
			distant.drum(px,0,pz,1.28,1.66+cos(i)*0.73,0x384632,0,1,8);
			distant.drum(px-0.32,0.85+cos(i)*0.36,pz-0.23,0.82,1.47+cos(i)*0.65,0x43583e,0,1,10);
			distant.block(px*0.84,0.27,pz+0.52,0.19,0.27,0.17,gold,BEACON);
		}
	}
	// 庭の真下は市街地の 24m 区画だと、足元の床に隠れる構造まで一緒に映る。
	const foundations = mass.mesh(parent, mat);
	foundations.name = 'HATARIA / garden foundations';
	foundations.userData.visibilityCell = 3;
	const details = fadingDetail(ribs.mesh(parent, mat));
	const remote = fadingDetail(distant.mesh(parent, mat), { distant: true });
	return camera => {
		const d = camera.position.length();
		details(d, 122, 190);
		remote(d, gardenNear, gardenFar);
	};
}
