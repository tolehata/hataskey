/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import { test } from 'vitest';
import { marketLamps, marketPlots } from './market-layout.js';
import { advance, itineraries } from './street-people.js';

type Shopper = {
	side?: number;
	x: number;
	y: number;
	z: number;
	yaw: number;
	rest: number;
	action: string;
	path?: { duration: number };
};

test('商店街を三往復しても歩行者が重ならず、街灯や植木鉢をよけて店に立ち寄る', () => {
	const actors: Shopper[] = itineraries();
	const lamps = [...marketLamps()];
	const actions = new Set<string>();
	const step = 0.25;
	let closest = Infinity, clearance = Infinity, quickest = 0, spin = 0;
	for (const side of [-1, 1]) {
		const plots = [...marketPlots()].filter(p => p.side === side);
		const passers = actors.filter(p => p.side === side);
		const regulars = actors.filter(p => !p.side && p.y < -69.8 && p.x > 12 && p.x < 141 &&
			Math.sign(p.z + 115) === side && Math.abs(p.z + 115) < 10);
		const crowd = [...regulars, ...passers];
		assert.ok(passers.length > 0);
		const first = passers[0];
		assert.ok(first.path);
		for (let t = 0; t <= first.path.duration + step; t += step) {
			for (let i = 0; i < crowd.length; i++) {
				const p = crowd[i];
				const { x, z, yaw } = p;
				if (p.path) advance(p, t);
				if (!p.side) continue;
				if (t > 0) {
					quickest = Math.max(quickest, Math.hypot(p.x - x, p.z - z) / step);
					const turn = p.yaw - yaw;
					spin = Math.max(spin, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / step);
				}
				if (p.y > -69.9 && p.rest > 0.99) actions.add(p.action);
				for (let j = 0; j < i; j++) {
					const q = crowd[j];
					closest = Math.min(closest, (q.x - p.x) ** 2 + (q.z - p.z) ** 2);
				}
				for (const lamp of lamps) {
					if (Math.abs(lamp.x - p.x) > 1) continue;
					clearance = Math.min(clearance, Math.hypot(p.x - lamp.x, p.z - lamp.z) - 0.14);
				}
				for (const plot of plots) {
					if (Math.abs(plot.x - p.x) > 2) continue;
					const post = plot.i % 2;
					const dx = Math.max(0, Math.abs(p.x - plot.x) - (post ? 0.124 : 1.387));
					const dz = Math.max(0, Math.abs(p.z + 115 - side * (post ? 5.62 : 5.92)) - (post ? 0.13 : 0.308));
					clearance = Math.min(clearance, Math.hypot(dx, dz));
				}
			}
		}
	}
	assert.ok(closest > 0.83 ** 2);
	assert.ok(clearance > 0.29);
	assert.ok(quickest < 1.8);
	assert.ok(spin < 3.5);
	assert.deepEqual([...actions].sort(), ['browse', 'order', 'sign', 'talk']);
});

test('周回の中断や巻き戻しを挟んでも、同じ時刻なら通行人の位置・向き・行動が一致する', () => {
	const shoppers: Shopper[] = itineraries().filter((person: Shopper) => person.side);
	assert.ok(shoppers.length > 0);
	const pose = ({ x, y, z, yaw, rest, action }: Shopper) => [x, y, z, yaw, rest, action];
	for (const person of shoppers) {
		assert.ok(person.path);
		const { duration } = person.path;
		const initial = { ...person };
		for (const t of [duration - 0.2, duration + 0.3, 17.2, 131.8, 0, 7 * duration + 141.1, 0.008]) {
			const fresh = { ...initial };
			advance(fresh, t);
			advance(person, t);
			assert.deepEqual(pose(person), pose(fresh));
		}
	}
});
