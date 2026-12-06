/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 月ごとの天気と、強さ・風の移り変わり。three も DOM も使わない。

import { between } from './rng.js';

export function seasonOf(month) {
	if (month >= 3 && month <= 5) return 'spring';
	if (month >= 6 && month <= 8) return 'summer';
	if (month >= 9 && month <= 11) return 'autumn';
	return 'winter';
}

// 月ごとの天気の出やすさ（足して 1）。その季節らしい天気を多めに出し、季節外れの天気（夏の雪・秋の桜など）は出さない
const MONTH_WEIGHTS = {
	1: { clear: 0.3, wind: 0.1, rainLight: 0.05, snow: 0.55 },
	2: { clear: 0.3, wind: 0.1, rainLight: 0.1, snow: 0.5 },
	// 春一番と菜種梅雨。下旬から桜
	3: { clear: 0.35, wind: 0.25, rainLight: 0.2, sakura: 0.2 },
	4: { clear: 0.3, wind: 0.1, rainLight: 0.15, sakura: 0.45 },
	// 五月晴れと青嵐
	5: { clear: 0.5, wind: 0.25, rainLight: 0.25 },
	// 梅雨
	6: { clear: 0.2, wind: 0.05, rainLight: 0.5, rainHeavy: 0.25 },
	// 夕立
	7: { clear: 0.4, wind: 0.1, rainLight: 0.15, rainHeavy: 0.35 },
	8: { clear: 0.4, wind: 0.15, rainLight: 0.1, rainHeavy: 0.35 },
	// 台風と秋雨
	9: { clear: 0.3, wind: 0.25, rainLight: 0.3, rainHeavy: 0.15 },
	10: { clear: 0.35, wind: 0.15, rainLight: 0.15, leaves: 0.35 },
	11: { clear: 0.3, wind: 0.15, rainLight: 0.05, leaves: 0.5 },
	12: { clear: 0.35, wind: 0.15, rainLight: 0.1, snow: 0.4 },
};

/** その月の天気の出やすさ（1〜12 月。範囲の外は 1 月とみなす） */
export function weatherWeights(month) {
	return MONTH_WEIGHTS[month] ?? MONTH_WEIGHTS[1];
}

const WIND = { clear: 0.15, wind: 0.7, rainLight: 0.3, rainHeavy: 0.5, snow: 0.2, sakura: 0.4, leaves: 0.45 };

const RAMP_MS = 90000;
// メニューで選んだときの移り変わり（いまの天気が引くのと、選んだ天気が満ちるのを、それぞれこの長さで）。
// 季節の流れの 90 秒のままだと、選んでもしばらく何も変わらないように見えるため
export const PICK_RAMP_MS = 6000;
const WIND_MS = 20000;
const MIN_MS = 8 * 60000;
const MAX_MS = 20 * 60000;

const smooth = t => t * t * (3 - 2 * t);

/** その月の出やすさに従って天気を1つ選ぶ。 */
export function pickWeather(month, rng) {
	const weights = weatherWeights(month);
	let r = rng();
	for (const [kind, w] of Object.entries(weights)) {
		if (r < w) return kind;
		r -= w;
	}
	return 'clear';
}

export class WeatherDirector {
	constructor({ month, rng }) {
		this._month = month;
		this._rng = rng;
		this._kind = pickWeather(month, rng);
		// 強さの元になる進み具合。強さは smooth(_p)。開いたときは弱いところから始める。
		this._p = 0;
		this._phase = 'in';
		this._next = null;
		this._fixed = null;
		this._remaining = between(rng, MIN_MS, MAX_MS);
		this._wind = { from: WIND[this._kind], to: WIND[this._kind], elapsed: WIND_MS, strength: WIND[this._kind] };
		this._time = 0;
		// いまの移り変わりの長さ。選んだ天気が満ちきったら、いつもの長さに戻す
		this._rampMs = RAMP_MS;
	}

	get state() {
		return {
			kind: this._kind,
			intensity: this._kind === 'clear' ? 0 : smooth(this._p),
			wind: { strength: this._wind.strength, dir: -0.4 + 0.5 * Math.sin(this._time / 180000) },
		};
	}

	get fixed() { return this._fixed; }

	/** @param {string|null} kind null で季節の流れに戻す @param {{ rampMs?: number }} [opts] rampMs はこの 1 回の移り変わりの長さ（メニューから選んだときは PICK_RAMP_MS） */
	setFixed(kind, { rampMs = RAMP_MS } = {}) {
		this._fixed = kind;
		this._rampMs = rampMs;
		if (kind == null) {
			this._remaining = between(this._rng, MIN_MS, MAX_MS);
			return;
		}
		this._changeTo(kind);
	}

	update(dtMs) {
		this._time += dtMs;
		const step = dtMs / this._rampMs;
		if (this._phase === 'out') {
			this._p = Math.max(0, this._p - step);
			if (this._p === 0) this._swap();
		} else if (this._phase === 'in') {
			this._p = Math.min(1, this._p + step);
			if (this._p === 1) {
				this._phase = 'hold';
				this._rampMs = RAMP_MS;
			}
		} else if (this._fixed == null) {
			this._remaining -= dtMs;
			if (this._remaining <= 0) {
				const next = pickWeather(this._month, this._rng);
				this._remaining = between(this._rng, MIN_MS, MAX_MS);
				if (next !== this._kind) this._changeTo(next);
			}
		}
		this._updateWind(dtMs);
	}

	_changeTo(kind) {
		if (kind === this._kind) {
			this._next = null;
			if (this._p < 1) this._phase = 'in';
			return;
		}
		this._next = kind;
		if (this._kind === 'clear' || this._p === 0) this._swap();
		else this._phase = 'out';
	}

	_swap() {
		this._kind = this._next ?? this._kind;
		this._next = null;
		this._p = 0;
		this._phase = 'in';
		this._setWindTarget(WIND[this._kind]);
	}

	_setWindTarget(target) {
		if (target === this._wind.to) return;
		this._wind = { from: this._wind.strength, to: target, elapsed: 0, strength: this._wind.strength };
	}

	_updateWind(dtMs) {
		const w = this._wind;
		if (w.elapsed >= WIND_MS) { w.strength = w.to; return; }
		w.elapsed = Math.min(WIND_MS, w.elapsed + dtMs);
		w.strength = w.from + (w.to - w.from) * smooth(w.elapsed / WIND_MS);
	}
}
