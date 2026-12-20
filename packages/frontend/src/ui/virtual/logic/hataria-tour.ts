/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { District } from './hataria-districts.js';

export const LAP_MS = 300000;

// 時刻（秒）、眼の位置（m）、方位と仰角（度）、近くの地区。方位0は -Z、90は +X。
type Key = [number, number, number, number, number, number, District];

const garden: Key[] = [
	[0, 0, 1.55, 4, 0, -3, 'garden'],
	[8, 0.15, 1, 2.4, -7, -10, 'garden'],
	[19, 0, 0.52, -1.7, -20, -5, 'garden'],
	[30, 0, 2.3, -6.8, 38, 0, 'garden'],
	[45, 2, 5, -14, 174, -17, 'garden'],
	[51, 2.8, 6.2, -17, 161, -15, 'garden'],
	[60, 4, 9, -25, 22, -9, 'garden'],
];

const streets: Key[][] = [
	[
		[72, 0, -12, -62, 0, -38, 'lower'],
		[84, 0, -48, -106, 53, -35, 'lower'],
		[92, 12, -65, -115, 88, -12, 'lower'],
		// 並木を抜けた先で店先へ目線を下ろす。車道の中心を守り、背の高い車の屋根も越える。
		[99, 36, -67.13, -115, 68, -6, 'market'],
		[105, 58, -67.46, -115, 53, -3, 'market'],
		[112, 85, -65, -115, 82, 4, 'market'],
		[118, 108, -62, -115, 94, 11, 'market'],
		[128, 147, -27, -115, 142, 26, 'market'],
		[135, 154, 22, -82, 214, 9, 'rail'],
		[144, 147, 30, -32, 239, -16, 'rail'],
		[156, 78, 22, -49, 223, -18, 'rail'],
		[165, 17, 21, -69, 172, -9, 'rail'],
		[178, 0, 160, -68, 104, 0, 'rail'],
	],
	[
		[72, 0, -8, -54, -20, -19, 'residential'],
		[85, 0, -16, -110, -94, 4, 'residential'],
		[97, -46, -9, -115, -125, 9, 'residential'],
		[112, -96, 19, -115, -44, 1, 'science'],
		[124, -146, 33, -115, 3, -14, 'science'],
		[135, -170, 40, -97, -72, -19, 'port'],
		[149, -170, 31, -50, -111, -18, 'port'],
		[165, -176, 56, 6, -73, 0, 'port'],
		[178, -180, 176, 55, -16, -19, 'port'],
	],
	[
		[72, 0, -6, -61, 23, -1, 'business'],
		[90, 0, -10, -151, -17, 23, 'business'],
		[105, 0, 15, -236, 6, -22, 'business'],
		[122, 18, -31, -334, 63, -12, 'coast'],
		[135, 91, -65, -348, 119, 1, 'coast'],
		[150, 167, -46, -330, 174, 9, 'coast'],
		[165, 210, 88, -304, 148, -12, 'coast'],
		[178, 254, 233, -137, 92, -21, 'coast'],
	],
];

const home: Key[] = [
	[195, 145, 510, 278, -12, -31, 'business'],
	[211, 18, 834, 580, -3, -16, 'business'],
	[225, -235, 860, 680, 16, -8, 'business'],
	[240, -270, 739, 312, 29, -30, 'business'],
	[257, -92, 294, -10, 30, -59, 'garden'],
	[270, 0, 38, -36, -6, -31, 'garden'],
	[278, 0, 7, -17, -8, -11, 'garden'],
	[287, 0, 2.3, -6.8, 5, -3, 'garden'],
	[295, 0, 1.35, 1, 1, -4, 'garden'],
	[300, 0, 1.55, 4, 0, -3, 'garden'],
];

const paths = streets.map(way => [...garden, ...way, ...home]);

export function routeFor(lap: number, seed = 0) {
	return (lap + (seed >>> 0)) % paths.length;
}

// 端点での急発進と、カーブでの通路からのはみ出しを防ぐ単調3次補間。
function slope(path: Key[], i: number, axis: 1 | 2 | 3 | 4 | 5) {
	if (i <= 0 || i >= path.length - 1) return 0;
	const a = path[i - 1], b = path[i], c = path[i + 1];
	const left = (b[axis] - a[axis]) / (b[0] - a[0]);
	const right = (c[axis] - b[axis]) / (c[0] - b[0]);
	return left * right > 0 ? 2 * left * right / (left + right) : 0;
}

export function tourAt(ms: number, seed = 0) {
	const lap = Math.floor(ms / LAP_MS);
	const offset = ms % LAP_MS;
	const route = routeFor(lap, seed);
	const path = paths[route];
	const sec = offset / 1000;
	const i = path.findIndex(key => key[0] > sec) - 1;
	const a = path[i], b = path[i + 1];
	const duration = b[0] - a[0];
	const t = (sec - a[0]) / duration;
	const value = (axis: 1 | 2 | 3 | 4 | 5) => a[axis] + (b[axis] - a[axis]) * t * t * (3 - 2 * t) +
		duration * t * (1 - t) * ((1 - t) * slope(path, i, axis) - t * slope(path, i + 1, axis));
	return {
		lap, offset, route, district: a[6],
		position: [value(1), value(2), value(3)] as const, yaw: value(4), pitch: value(5),
	};
}
