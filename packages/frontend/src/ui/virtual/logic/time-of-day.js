/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 時間帯の色と光。節目ごとの値を決め、その間は途切れなく補う。three も DOM も使わない。
// 色は sRGB の 0〜1。three の側で色空間を合わせて使う。

/** 東京のおおよその日の出・日の入り（時:分）。1月から12月。 */
const SUN_TABLE = [
	['6:50', '16:45'], ['6:30', '17:15'], ['5:50', '17:45'], ['5:10', '18:10'], ['4:35', '18:35'], ['4:25', '19:00'],
	['4:40', '18:55'], ['5:05', '18:25'], ['5:30', '17:45'], ['5:55', '17:05'], ['6:20', '16:35'], ['6:45', '16:30'],
];

const toHours = hm => { const [h, m] = hm.split(':').map(Number); return h + m / 60; };

export function sunTimes(month) {
	const [rise, set] = SUN_TABLE[(month - 1 + 12) % 12];
	return { rise: toHours(rise), set: toHours(set) };
}

/**
 * 南中の日の高さ（度）。東京（北緯 35.7°）の季節の高さで、冬ほど低く、ひさしの奥まで日が差す。
 * 夏は 48° で止める（実際より低いが、どの季節も昼は床に日が差すように）
 */
export function noonSunDeg(month) {
	const decl = 23.44 * Math.sin((2 * Math.PI * (month - 3.7)) / 12);
	return Math.min(48, 90 - 35.7 + decl);
}

/**
 * 日の光（影を落とす平行光）の強さ。elevation は sampleSky の sunElevation（−1〜1）、vis は日の見え方（地平線と雲で 0〜1）、
 * clear は日が対岸の稜線の上に出ている割合（0〜1）。日なたと日陰の差がはっきり出るよう、晴れた昼は強めに
 */
export function sunLightIntensity(elevation, vis, clear = 1) {
	return (0.4 + 2.6 * Math.max(0, elevation) ** 0.7) * vis * clear;
}

/** 月の光（夜の平行光）の強さ。vis は月の見え方（地平線・昼の明るさ・雲で 0〜1）、clear は月が対岸の稜線の上に出ている割合 */
export function moonLightIntensity(vis, clear = 1) {
	return 0.25 * vis * clear;
}

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

// 色: skyTop / skyHorizon / sea / ambient、数値: ambientIntensity・starAlpha・cityLights・fireGlow・capsuleDay
function key(top, horizon, sea, ambient, ambientIntensity, starAlpha, cityLights, fireGlow, capsuleDay) {
	return { skyTop: hex(top), skyHorizon: hex(horizon), sea: hex(sea), ambient: hex(ambient), ambientIntensity, starAlpha, cityLights, fireGlow, capsuleDay };
}

const LOOK = {
	deep: key('#03060f', '#0c1630', '#040a17', '#1a2440', 0.25, 1, 0.7, 1, 0),
	predawn: key('#0a1430', '#2a3560', '#0a1530', '#2a3358', 0.3, 0.7, 0.8, 1, 0),
	dawn: key('#3a4f86', '#f2a07a', '#2a3a66', '#c98f7a', 0.55, 0.15, 0.4, 0.8, 0.5),
	morning: key('#5f8fd0', '#cfe0f2', '#2f5f96', '#d8e4f2', 0.9, 0, 0, 0.4, 1),
	noon: key('#4a86d6', '#bcd8f4', '#2a5f9e', '#ffffff', 1, 0, 0, 0.35, 1),
	afternoon: key('#5288d0', '#cfe0ef', '#2d5d94', '#f4ecdc', 0.95, 0, 0, 0.4, 1),
	sunset: key('#3b4c8a', '#ff9a5c', '#3a3f6a', '#e8a070', 0.6, 0.1, 0.6, 0.8, 0.5),
	dusk: key('#141f4a', '#6a4f7a', '#101a3a', '#4a4470', 0.35, 0.6, 0.9, 1, 0),
	night: key('#050a1a', '#16294f', '#06101f', '#1f2a48', 0.28, 1, 1, 1, 0),
};

function keyframes(month) {
	const { rise: R, set: S } = sunTimes(month);
	return [
		[0, LOOK.deep], [R - 1, LOOK.predawn], [R, LOOK.dawn], [R + 1.5, LOOK.morning], [12, LOOK.noon],
		[S - 2, LOOK.afternoon], [S, LOOK.sunset], [S + 0.75, LOOK.dusk], [S + 2, LOOK.night], [24, LOOK.deep],
	];
}

const smooth = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

function lerpLook(a, b, t) {
	const out = {};
	for (const k of Object.keys(a)) {
		out[k] = Array.isArray(a[k]) ? a[k].map((v, i) => lerp(v, b[k][i], t)) : lerp(a[k], b[k], t);
	}
	return out;
}

const wrap24 = h => ((h % 24) + 24) % 24;

function celestial(hour, month) {
	const { rise: R, set: S } = sunTimes(month);
	const dayLen = S - R;
	const nightLen = 24 - dayLen;
	let sunElevation;
	if (hour >= R && hour <= S) sunElevation = Math.sin(Math.PI * (hour - R) / dayLen);
	else sunElevation = -Math.sin(Math.PI * wrap24(hour - S) / nightLen);
	// 月は日の入りの1時間前から日の出の1時間後まで空にいて、夜の真ん中で高さ 0.6。
	// 空にいない間も、地平線の下をなめらかに回る（出る・沈むところで高さが飛ばない）
	const q = wrap24(hour - (S - 1)) / (nightLen + 2);
	const qEnd = 24 / (nightLen + 2);
	const moonElevation = q <= 1 ? 0.6 * Math.sin(Math.PI * q) : -0.3 * Math.sin((Math.PI * (q - 1)) / (qEnd - 1));
	return { sunElevation, moonElevation };
}

/** その時刻の空。hour は 0〜24 の小数。 */
export function sampleSky(hour, month) {
	const h = wrap24(hour);
	const keys = keyframes(month);
	let i = 0;
	while (i < keys.length - 2 && h >= keys[i + 1][0]) i++;
	const [h0, a] = keys[i];
	const [h1, b] = keys[i + 1];
	const t = h1 > h0 ? smooth(Math.min(1, Math.max(0, (h - h0) / (h1 - h0)))) : 0;
	return { ...lerpLook(a, b, t), ...celestial(h, month) };
}

function lerpState(a, b, t) {
	return lerpLook(a, b, t);
}

const hourOf = d => d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
const monthOf = d => d.getMonth() + 1;
const circularDistance = (a, b) => { const d = Math.abs(wrap24(a) - wrap24(b)); return Math.min(d, 24 - d); };

const TRANSITION_MS = 30000;
const JUMP_HOURS = 5 / 60;
const CYCLE_MS_PER_HOUR = 3600000 / 24;

/**
 * 時間のモード。clock=端末の時計、cycle=1日を60分で巡る、fixed=止める。
 * モードを変えたとき・時計が大きく飛んだときは、30秒かけて今の空から新しい空へ移す。
 */
export class TimeController {
	constructor({ now }) {
		this._now = now;
		this.mode = 'clock';
		this._fixedHour = 12;
		const d = now();
		this._hour = hourOf(d);
		this._cycleHour = this._hour;
		this._shown = this._hour;
		this._state = sampleSky(this._hour, monthOf(d));
		this._transition = null;
	}

	get hour() { return this._hour; }
	/** 景色に描く時刻（太陽・月の向き）。移り変わりの間は、色と一緒に近い回り方で 30 秒かけて進む */
	get shownHour() { return this._shown; }
	get state() { return this._state; }
	get fixedHour() { return this._fixedHour; }
	/** 空が 30 秒かけて移っている最中か。その間、行き先の時刻は hour（音は途中の時間帯を通らずに行き先へ移る） */
	get transitioning() { return this._transition != null; }

	/** opts.instant は確認用（デバッグのつまみ）。30秒かけずにすぐ合わせる。 */
	setMode(mode, fixedHour, opts = {}) {
		this.mode = mode;
		if (typeof fixedHour === 'number') this._fixedHour = wrap24(fixedHour);
		if (mode === 'cycle') this._cycleHour = this._hour;
		if (opts.instant) this._transition = null;
		else this._startTransition();
	}

	update(dtMs) {
		const d = this._now();
		let target;
		if (this.mode === 'cycle') {
			this._cycleHour = wrap24(this._cycleHour + dtMs / CYCLE_MS_PER_HOUR);
			target = this._cycleHour;
		} else if (this.mode === 'fixed') {
			target = this._fixedHour;
		} else {
			target = hourOf(d);
			if (!this._transition && circularDistance(target, this._hour) >= JUMP_HOURS) this._startTransition();
		}
		this._hour = target;
		const goal = sampleSky(target, monthOf(d));
		if (this._transition) {
			this._transition.elapsed += dtMs;
			const t = Math.min(1, this._transition.elapsed / TRANSITION_MS);
			this._state = lerpState(this._transition.from, goal, smooth(t));
			const from = this._transition.fromHour;
			let delta = wrap24(target - from);
			if (delta > 12) delta -= 24;
			this._shown = wrap24(from + delta * smooth(t));
			if (t >= 1) this._transition = null;
		} else {
			this._state = goal;
			this._shown = target;
		}
	}

	_startTransition() {
		this._transition = { from: this._state, fromHour: this._shown, elapsed: 0 };
	}
}
