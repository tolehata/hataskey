/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色の様子から、どの音をどの大きさで、どちらから鳴らすかを決める（設計書 6.2・6.3）。
// three も DOM も Web Audio も使わない。鳴らすのは src/audio/sound-engine.js。
import { sunTimes } from './time-of-day.js';
import { seasonOf } from './weather.js';
import { between } from './rng.js';
import { SOUNDS } from './sound-manifest.js';

/** 基本の大きさ（聴き比べのページの値）。モックで聴いて整える。 */
export const MIX = Object.freeze({
	fire: 0.8, pop: 0.55, wave: 0.5, rainLight: 0.5, rainHeavy: 0.45, wind: 0.35, gull: 0.4, horn: 0.4,
	morning: 0.35, day: 0.35, night: 0.35, midnight: 0.3,
});

/**
 * 2F の書斎（フロアの設計 8）。火はなく、外の音（波・風・時間帯・カモメ・汽笛・カエル・虫）は窓越しに小さく、
 * 低域通過フィルタでこもらせる。雨は窓を打つので、外の音ほどは小さくせず、こもりも浅くする（降りの強さで 900〜1800Hz の間）。
 */
export const UPPER = Object.freeze({ outdoor: 0.55, rain: 0.75, hz: 900, rainHz: 1800 });
/** 雨の強さでこもり具合を動かすときの刻み（Hz）。毎コマ少しずつ変わって、鳴らす側が寄せ直し続けないように */
const MUFFLE_STEP = 50;

/** 時間帯の重みが 1 秒に動ける量。大きく飛んでも 30 秒かけて移る。 */
const WEIGHT_PER_SEC = 1 / 30;
/** 時間帯の境目の前後で重ねる時間（時計の時刻で、時間）。 */
const EDGE_HOURS = 0.5;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const MIN = 60000;
/** 船が通る海までの奥行き（src/scene/ship.js の Z）。船の横の位置 x を、バルコニーから見た向きにして左右に振る。 */
const SHIP_DISTANCE = 1250;
const shipPan = x => clamp(Math.sin(Math.atan2(x, SHIP_DISTANCE)), -0.8, 0.8);

/** a − b を −12〜12 時間に収める。 */
function hourDelta(a, b) {
	let d = (a - b) % 24;
	if (d < -12) d += 24;
	if (d >= 12) d -= 24;
	return d;
}

/**
 * 時間帯ごとの重み（合計 1）。区切りは 真夜中 0〜R−1・夜明け R−1〜R+1.5・朝 R+1.5〜12・昼 12〜S・夜 S〜24（R・S は日の出・日の入り）。
 * 各区切りの前後 0.5 時間で、直線に入れ替える。
 * @returns {{ midnight: number, dawn: number, morning: number, day: number, night: number }}
 */
export function timeWeights(hour, month) {
	const { rise, set } = sunTimes(month);
	const edges = { midnight: [0, rise - 1], dawn: [rise - 1, rise + 1.5], morning: [rise + 1.5, 12], day: [12, set], night: [set, 0] };
	const out = {};
	for (const [slot, [from, to]] of Object.entries(edges)) {
		const up = clamp(hourDelta(hour, from) / (2 * EDGE_HOURS) + 0.5, 0, 1);
		const down = clamp(0.5 - hourDelta(hour, to) / (2 * EDGE_HOURS), 0, 1);
		out[slot] = up * down;
	}
	return out;
}

/** 2F のこもり具合：晴れなら 900Hz、雨なら降りの強さで 1800Hz まで浅くする（50Hz 刻み） */
function muffleHz(weather) {
	const rain = weather.kind === 'rainLight' || weather.kind === 'rainHeavy' ? clamp(weather.intensity, 0, 1) : 0;
	return Math.round((UPPER.hz + (UPPER.rainHz - UPPER.hz) * rain) / MUFFLE_STEP) * MUFFLE_STEP;
}

/** 汽笛を鳴らしてよい時刻か。朝と昼（日の出から日の入りまで）だけ鳴らし、夕方から夜明け前までは鳴らさない。 */
export function hornHours(hour, month) {
	const { rise, set } = sunTimes(month);
	const h = ((hour % 24) + 24) % 24;
	return h >= rise && h < set;
}

/**
 * 毎コマ景色の様子（SoundState）を受け取り、ループごとの目標の大きさと、今鳴らす短い音を返す。
 * 出来事（はぜた・カモメ・船）はメソッドで受け取る。遅れて鳴らすもの・ときどき鳴るものは update の時間で数える。
 */
export class SoundDirector {
	constructor({ rng, sounds = SOUNDS }) {
		this._rng = rng;
		this._pops = sounds.filter(s => s.group === 'pop').map(s => s.id);
		this._popSet = new Set(this._pops);
		this._gulls = sounds.filter(s => s.group === 'gull').map(s => s.id);
		this._now = 0;
		this._weights = null;
		this._queue = [];
		this._last = {};
		this._perch = null;
		this._hornAt = null;
		this._frogAt = null;
		this._insectAt = null;
	}

	/** 火の粉が弾けた（強さ 0〜1 ほど）。 */
	pop(strength) {
		this._push(this._pick('pop', this._pops), MIX.pop * clamp(0.4 + 0.6 * strength, 0.4, 1.2), between(this._rng, -0.15, 0.15));
	}

	/** カモメが来た・とまった・飛び立った。x は景色の横の位置。 */
	gull(event, x) {
		if (event === 'arrive') {
			const pan = clamp(x / 30, -0.8, 0.8);
			this._push(this._pick('gull', this._gulls), MIX.gull, pan);
			if (this._rng() < 0.5) this._push(this._pick('gull', this._gulls), MIX.gull, pan, between(this._rng, 600, 1500));
		} else if (event === 'perch') {
			this._perch = { pan: clamp(x / 4, -0.5, 0.5), at: this._now + between(this._rng, 8000, 20000) };
		} else if (event === 'leave') {
			this._perch = null;
			this._push(this._pick('gull', this._gulls), MIX.gull, clamp(x / 30, -0.8, 0.8));
		}
	}

	/** 船が出た。半分の確率で、横切る途中（進み 0.3〜0.7 のどこか）に汽笛を鳴らすと決める（鳴らすのは朝と昼だけ。hornHours）。 */
	shipStart() {
		this._hornAt = this._rng() < 0.5 ? between(this._rng, 0.3, 0.7) : null;
	}

	/** 確認用。次の update で汽笛を 1 回返す。 */
	horn(x) {
		this._push('horn', MIX.horn, shipPan(x));
	}

	/**
	 * @param {number} dtMs
	 * @param {{ hour: number, jumpTo: number|null, month: number, weather: { kind: string, intensity: number, wind: { strength: number } }, stoke: number, ship: { active: boolean, progress: number, x: number }, floor?: 1|2|3 }} s
	 * @returns {{ loops: Record<string, number>, shots: Array<{ id: string, gain: number, pan: number }>, muffle: null | { hz: number } }}
	 */
	update(dtMs, s) {
		this._now += dtMs;
		const w = this._stepWeights(dtMs, timeWeights(s.jumpTo ?? s.hour, s.month));
		this._ambient(w);
		if (this._perch && this._now >= this._perch.at) {
			this._push(this._pick('gull', this._gulls), MIX.gull, this._perch.pan);
			this._perch.at = this._now + between(this._rng, 8000, 20000);
		}
		if (this._hornAt != null && s.ship.active && s.ship.progress >= this._hornAt) {
			this._hornAt = null;
			// 夜は船が通っても汽笛を鳴らさない（時刻を飛ばしている間は、飛ばす先の時刻で決める）
			if (hornHours(s.jumpTo ?? s.hour, s.month)) this._push('horn', MIX.horn, shipPan(s.ship.x));
		}
		const upper = s.floor === 2;
		const shots = this._due();
		return {
			loops: this._loops(w, s, upper),
			// 書斎では火の粉がはぜない（1F で弾けて遅れて鳴るはずだった分も鳴らさない）。ほかの短い音は窓越し
			shots: upper ? shots.filter(q => !this._popSet.has(q.id)).map(q => ({ ...q, gain: q.gain * UPPER.outdoor })) : shots,
			muffle: upper ? { hz: muffleHz(s.weather) } : null,
		};
	}

	_loops(w, s, upper = false) {
		const loops = this._loops1F(w, s);
		if (!upper) return loops;
		for (const id of Object.keys(loops)) {
			if (id === 'fire-a' || id === 'fire-b') loops[id] = 0;
			else if (id === 'rain-light' || id === 'rain-heavy') loops[id] *= UPPER.rain;
			else loops[id] *= UPPER.outdoor;
		}
		return loops;
	}

	_loops1F(w, s) {
		const { kind, intensity } = s.weather;
		const fire = MIX.fire * (1 + 0.4 * s.stoke);
		const warm = ['spring', 'summer'].includes(seasonOf(s.month));
		const strength = s.weather.wind.strength;
		return {
			'fire-a': fire,
			'fire-b': fire,
			wave: MIX.wave,
			'rain-light': kind === 'rainLight' ? intensity * MIX.rainLight : kind === 'rainHeavy' ? 0.5 * intensity * MIX.rainLight : 0,
			'rain-heavy': kind === 'rainHeavy' ? intensity * MIX.rainHeavy : 0,
			wind: MIX.wind * clamp(0.2 + (strength - 0.15) / 0.55 * 0.8, 0.2, 1),
			dawn: w.dawn * MIX.morning,
			morning: w.morning * MIX.morning,
			'day-spring': warm ? w.day * MIX.day : 0,
			'day-autumn': warm ? 0 : w.day * MIX.day,
			night: w.night * MIX.night,
			'night-crickets': w.night * MIX.night * 0.5,
			midnight: w.midnight * MIX.midnight,
		};
	}

	/** 時間帯の重みを目標へ寄せる。最初だけは目標そのもの（開いた時に 30 秒かけて上がらないように）。 */
	_stepWeights(dtMs, target) {
		if (!this._weights) {
			this._weights = { ...target };
			return this._weights;
		}
		const step = (dtMs / 1000) * WEIGHT_PER_SEC;
		for (const k of Object.keys(target)) this._weights[k] += clamp(target[k] - this._weights[k], -step, step);
		return this._weights;
	}

	/** カエル（夜）・虫（真夜中）。重みが半分を超えている間だけ、ときどき 1 度鳴く。 */
	_ambient(w) {
		if (w.night > 0.5) {
			this._frogAt ??= this._now + between(this._rng, 2 * MIN, 5 * MIN);
			if (this._now >= this._frogAt) {
				this._push('frog', MIX.night, between(this._rng, -0.5, 0.5));
				this._frogAt = this._now + between(this._rng, 2 * MIN, 5 * MIN);
			}
		} else this._frogAt = null;
		if (w.midnight > 0.5) {
			this._insectAt ??= this._now + between(this._rng, 1 * MIN, 3 * MIN);
			if (this._now >= this._insectAt) {
				this._push(this._rng() < 0.5 ? 'insect-a' : 'insect-b', MIX.midnight, between(this._rng, -0.5, 0.5));
				this._insectAt = this._now + between(this._rng, 1 * MIN, 3 * MIN);
			}
		} else this._insectAt = null;
	}

	/** 同じまとまりの中から、直前と違うものを選ぶ。 */
	_pick(group, ids) {
		const choices = ids.length > 1 ? ids.filter(id => id !== this._last[group]) : ids;
		const id = choices[Math.floor(this._rng() * choices.length)];
		this._last[group] = id;
		return id;
	}

	_push(id, gain, pan, delayMs = 0) {
		if (id) this._queue.push({ id, gain, pan, at: this._now + delayMs });
	}

	_due() {
		const due = [];
		this._queue = this._queue.filter(q => {
			if (q.at > this._now) return true;
			due.push({ id: q.id, gain: q.gain, pan: q.pan });
			return false;
		});
		return due;
	}
}
