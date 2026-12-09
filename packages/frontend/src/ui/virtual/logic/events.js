/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 船・カモメなどの出来事の間隔と、薪をくべたときの燃え上がり。three も DOM も使わない。

import { between } from './rng.js';

/** minMs〜maxMs のばらつきで、ときどき発火する。発火したフレームだけ update が true を返す。 */
export class EventScheduler {
	constructor({ minMs, maxMs, rng }) {
		this._min = minMs;
		this._max = maxMs;
		this._rng = rng;
		this._wait = between(rng, minMs, maxMs);
		this._forced = false;
	}

	update(dtMs) {
		if (this._forced) {
			this._forced = false;
			this._wait = between(this._rng, this._min, this._max);
			return true;
		}
		this._wait -= dtMs;
		if (this._wait <= 0) {
			this._wait = between(this._rng, this._min, this._max);
			return true;
		}
		return false;
	}

	trigger() {
		this._forced = true;
	}
}

const STOKE_STEP = 0.35;
const STOKE_DECAY_PER_MS = 0.1 / 1000;

/** 薪をくべたときの燃え上がり（0〜1）。くべるたびに増え、10秒かけて0に戻る。 */
export class FireStoke {
	constructor() {
		this._level = 0;
	}

	get level() { return this._level; }

	stoke() {
		this._level = Math.min(1, this._level + STOKE_STEP);
	}

	update(dtMs) {
		this._level = Math.max(0, this._level - dtMs * STOKE_DECAY_PER_MS);
	}
}
