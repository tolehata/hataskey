/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// はぜる火の粉の段取り。ときどき（数秒〜十秒に一度）薪がはぜて火の粉が飛ぶ。
// 薪をくべたときは、すぐに強くはぜる。描く側は「どの枠で・どれくらいの強さで」だけを受け取る。

import { between } from './rng.js';

export class SparkBursts {
	constructor({ rng, minMs = 2500, maxMs = 9000, slots = 4 }) {
		this.rng = rng;
		this.minMs = minMs;
		this.maxMs = maxMs;
		this.slots = slots;
		this.nextSlot = 0;
		this.waitMs = between(rng, minMs, maxMs);
	}

	/** 時間を進め、このあいだに自然にはぜたものを返す */
	update(dtMs) {
		this.waitMs -= dtMs;
		if (this.waitMs > 0) return [];
		const burst = this.#start(between(this.rng, 0.35, 0.8));
		return [burst];
	}

	/** すぐにはぜる（薪をくべたとき） */
	pop(strength = 1) {
		return this.#start(strength);
	}

	#start(strength) {
		const slot = this.nextSlot;
		this.nextSlot = (this.nextSlot + 1) % this.slots;
		this.waitMs = between(this.rng, this.minMs, this.maxMs);
		return { slot, strength, seed: this.rng() };
	}
}
