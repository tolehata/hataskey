/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createRng } from './rng.js';

export const animals = ['cat', 'dog', 'bird', 'butterfly', 'firefly', 'fish', 'squirrel', 'dragonfly'] as const;
export const robots = ['sweeper', 'hover', 'rail'] as const;

// 早朝・日中・夕方・夜・深夜。平日と休日の最少・最多。
const ranges = [[0, 2, 1, 3], [5, 10, 8, 15], [8, 12, 10, 15], [3, 7, 5, 10], [0, 1, 0, 2]];

/** 人数は庭園全体の目安。水辺の通路を通る人と、外周のテラスへ向かう人を分ける。 */
export function lifeAt({ hour, weekend, weather, district, seed, quality }: {
	hour: number; weekend: boolean; weather: string; district: string; seed: number; quality: number;
}) {
	const slot = hour < 5 || hour >= 24 ? 4 : hour < 8 ? 0 : hour < 16 ? 1 : hour < 19 ? 2 : hour < 23 ? 3 : 4;
	const rng = createRng(seed + slot * 71 + (weekend ? 31 : 0));
	const offset = weekend ? 2 : 0;
	const low = ranges[slot][offset], high = ranges[slot][offset + 1];
	const shelter = weather === 'rainHeavy' || weather === 'thunderstorm';
	const wet = shelter || weather === 'rainLight' || weather === 'snow';
	const residents = shelter ? 0 : low + Math.floor(rng() * (high - low + 1));
	const active: Array<typeof animals[number]> = ['fish'];
	const working: Array<typeof robots[number]> = [];
	if (!shelter) {
		if (!wet) {
			if (slot <= 2) active.push('bird', 'butterfly');
			if (slot >= 3) active.push('firefly');
			if (slot < 2) active.push('squirrel');
			if (slot !== 4) active.push('cat');
			if (residents) active.push('dog');
			if (slot === 2 || slot === 3) active.push('dragonfly');
			if (slot !== 4) working.push('hover');
		}
		if (wet || slot === 0 || slot === 4) working.push('sweeper');
		if (!wet && slot < 2) working.push('rail');
	}
	const path = district === 'garden' && !wet ? Math.min(quality < 0.5 ? 2 : 4, Math.ceil(residents / 3)) : 0;
	return { residents, path, active, working };
}

/** 1m以内の魚だけ、指先に近いほど強く避ける。 */
export function fishImpulse(dx: number, dz: number): number {
	return Math.max(0, 1 - Math.hypot(dx, dz)) ** 2;
}
