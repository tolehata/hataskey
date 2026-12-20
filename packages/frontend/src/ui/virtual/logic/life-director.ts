/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { GardenAmbient, Point, WalkingSound } from './hataria-sound.js';
import type { LifeSound } from './life-sounds.js';
import { soundAt } from './hataria-sound.js';

export type LifeCue = { id: LifeSound; gain: number; hz: number; pan: number; rate: number };

const soles = ['sole1', 'sole2', 'sole3', 'sole4'] as const;

// 秒数は AudioContext の時計にそろえる。タイマーを予約せず、着地をまたいだコマでだけ鳴らす。
export function createLifeDirector(emit: (cue: LifeCue) => void, random = Math.random) {
	let floor = 0;
	let last = -Infinity;
	let stepAt = 0, clothAt = 0, pantAt = 0, barkAt = 0;
	let cupAt = 0, laughAt = 0, pageAt = 0;
	let previousSole = -1;
	let previouslyStoking = false;
	const feet = new Map<number, number>();
	const seen = new Set<number>();

	function reset() {
		last = -Infinity;
		floor = 0;
		feet.clear();
	}

	function update(now: number, here: number, garden: GardenAmbient | null, stoking: boolean) {
		const newFloor = floor !== here;
		if (newFloor || now - last > 0.45 || now < last) {
			feet.clear();
			stepAt = now;
			clothAt = now + 2.7;
			pantAt = now + 4 + random() * 4;
			barkAt = now + 28 + random() * 49;
			cupAt = now + 0.6;
			laughAt = now + 4.8;
			pageAt = now + 11 + random() * 17;
			previouslyStoking = stoking;
			floor = here;
		} else if (now - last < 0.028) return;
		last = now;
		if (here === 1) {
			if (stoking && !previouslyStoking) emit({ id: 'rustle', gain: 0.136, pan: -0.17, hz: 4600, rate: 0.86 });
			previouslyStoking = stoking;
			return;
		}
		if (here === 2) {
			if (now >= pageAt) {
				emit({ id: 'page', gain: 0.18, pan: random() * 1.15 - 0.575, hz: 8100, rate: 0.86 + random() * 0.21 });
				pageAt = now + 32 + random() * 49;
			}
			return;
		}
		if (!garden || here !== 3) return;
		const { frame, camera, ctx } = garden;
		const hour = ctx.hour ?? 12;
		const daytime = hour >= 8 && hour < 19;
		const rain = ctx.weather.kind.startsWith('rain');
		seen.clear();
		let nearest: WalkingSound | null = null;
		let range = 9 ** 2;
		// 歩幅は人物ごとに違う。立ち止まり・視界への再入場・経路の切替時に、過去の歩数を再生しない。
		const consider = (actor: WalkingSound) => {
			const { id, beat, x, y, z, moving } = actor;
			const old = feet.get(id);
			feet.set(id, beat);
			seen.add(id);
			if (!moving || old == null || old > beat || beat > old + 1 || now < stepAt) return;
			// promenade.foot の遊脚が着くのは各歩の 0.909 の時点。
			if (Math.floor(old + 0.091) === Math.floor(beat + 0.091)) return;
			const d = (camera.position.x - x) ** 2 + (camera.position.y - y) ** 2 + (camera.position.z - z) ** 2;
			if (d < range) {
				range = d;
				nearest = actor;
			}
		};
		const nearby = (id: LifeSound, point: Point, radius: number, gain: number, hz: number, rate: number) => {
			const cue = soundAt(camera, point, radius, gain, hz);
			if (cue.gain >= 0.012) emit({ id, rate, ...cue });
		};
		if (frame.walkers) for (const actor of frame.walkers) {
			consider(actor);
			if (!actor.dog || now < pantAt) continue;
			const { x, z } = actor.dog;
			const dog = { x, y: actor.y + 0.39, z };
			if ((x - camera.position.x) ** 2 + (z - camera.position.z) ** 2 > 5.6 ** 2) continue;
			if (now >= barkAt && daytime && !rain && !actor.moving) {
				nearby('bark', dog, 4.1, 0.101, 3850, 0.91);
				barkAt = now + 92 + random() * 76;
				pantAt = now + 8;
			} else if (actor.moving) {
				nearby('pant', dog, 2.8, 0.149, 5100, 0.91 + random() * 0.14);
				pantAt = now + 10 + random() * 17;
			}
		}
		if (frame.passer) consider(frame.passer);
		for (const id of feet.keys()) if (!seen.has(id)) feet.delete(id);
		if (nearest) {
			let index = Math.floor(random() * (previousSole < 0 ? soles.length : soles.length - 1));
			if (previousSole >= 0 && index >= previousSole) index++;
			previousSole = index;
			const walker: WalkingSound = nearest;
			const step = Math.floor(walker.beat + 0.091);
			const wood = walker.y > 0 && walker.z > 0;
			const id = wood ? (step % 2 ? 'board1' : 'board2') : soles[index];
			nearby(id, walker, 3.9, (wood ? 0.099 : 0.167) * (rain ? 0.71 : 1), 7150, 0.89 + (walker.id % 5) * 0.044 + random() * 0.054);
			stepAt = now + 0.102;
			if (now >= clothAt && range < 4.5 ** 2) {
				nearby('rustle', walker, 3.1, 0.079, 5100, 0.87 + random() * 0.23);
				clothAt = now + 3.5 + random() * 6.2;
			}
		}
		// 柱や客の位置と一致する、最寄りのカフェのカウンターからだけ聞こえる。
		if (frame.cafe && hour >= 6 && hour < 23) {
			if (now >= cupAt) {
				nearby(random() < 0.56 ? 'spoon' : 'cup', frame.cafe, 7.2, 0.221, 7500, 0.94 + random() * 0.12);
				cupAt = now + 3.91 + random() * 6.22;
				laughAt = Math.max(laughAt, now + 1.9);
			} else if (now >= laughAt && daytime && !rain && now < cupAt - 1.85) {
				nearby('laugh', frame.cafe, 7.9, 0.086, 2900, 1);
				laughAt = now + 46 + random() * 61;
			}
		}
	}

	return { update, reset };
}
