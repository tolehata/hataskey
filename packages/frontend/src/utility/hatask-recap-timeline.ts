/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask Recap の場面の時計とリールの状態。
// 動きは止めた Web Animations として作り、場面の時計の時刻を currentTime に入れて進める。
// こうすると「長押しで止める」「動きを減らす（最後の形に飛ばす）」「前に戻る」が同じ仕組みで扱える。
// リールの状態（createHataskRecapReelState）は DOM を持たない。

import { HATASK_RECAP_SCENE_DURATIONS } from '@/utility/hatask-recap.js';
import type { HataskRecapSceneId } from '@/utility/hatask-recap.js';
import number from '@/filters/number.js';

export const HATASK_RECAP_EASE = 'cubic-bezier(.2,.75,.2,1)';
export const HATASK_RECAP_OUT_BACK = 'cubic-bezier(.34,1.56,.64,1)';

// 長押しと見なす長さ・下へ払って閉じる距離・案内の間に表紙が進む長さと、案内の 1 手の長さ
export const HATASK_RECAP_HOLD_MS = 240;
export const HATASK_RECAP_SWIPE_CLOSE_PX = 90;
export const HATASK_RECAP_GUIDE_COVER_MS = 2600;
export const HATASK_RECAP_GUIDE_STEP_MS = 3600;
// tick が 1 回に進める時間の上限
const HATASK_RECAP_MAX_TICK_MS = 64;

export type HataskRecapAnimOptions = { dur?: number; delay?: number; easing?: string; iterations?: number };

export type HataskRecapTimeline = {
	anim(el: Element | null | undefined, keyframes: Keyframe[], o?: HataskRecapAnimOptions): void;
	count(el: HTMLElement | null | undefined, to: number, o?: { dur?: number; delay?: number; format?: (n: number) => string }): void;
	tick(fn: (t: number) => void, until?: number): void;
	seek(t: number): void;
	readonly settle: number;
	cancel(): void;
};

/** 場面ごとの動きの帳面。anim は止めて作り、seek(t) で時計に合わせる。 */
export function createHataskRecapTimeline(): HataskRecapTimeline {
	const anims: Animation[] = [];
	const tickers: ((t: number) => void)[] = [];
	let settle = 0;
	return {
		anim(el, keyframes, { dur = 600, delay = 0, easing = HATASK_RECAP_EASE, iterations = 1 } = {}) {
			if (!el) return;
			const a = el.animate(keyframes, { duration: dur, delay, easing, fill: 'both', iterations });
			a.pause();
			a.currentTime = 0;
			anims.push(a);
			if (iterations === 1) settle = Math.max(settle, delay + dur);
		},
		count(el, to, { delay = 0, dur = 1500, format = n => number(Math.round(n)) } = {}) {
			if (!el) return;
			tickers.push((t) => {
				const p = Math.min(1, Math.max(0, (t - delay) / dur));
				el.textContent = format(to * (1 - Math.pow(1 - p, 4)));
			});
			settle = Math.max(settle, delay + dur);
		},
		tick(fn, until = 0) {
			tickers.push(fn);
			settle = Math.max(settle, until);
		},
		seek(t) {
			for (const a of anims) a.currentTime = t;
			for (const f of tickers) f(t);
		},
		get settle() {
			return settle;
		},
		cancel() {
			for (const a of anims) a.cancel();
		},
	};
}

// ---- 動きの小道具（値はモックの rise・pop・sway・drawPath のまま） ----

export function hataskRecapRise(tl: HataskRecapTimeline, el: Element | null | undefined, delay = 0, dist = '4cqh'): void {
	tl.anim(el, [{ opacity: 0, transform: `translateY(${dist})` }, { opacity: 1, transform: 'none' }], { dur: 620, delay });
}

export function hataskRecapPop(tl: HataskRecapTimeline, el: Element | null | undefined, delay = 0): void {
	tl.anim(el, [{ opacity: 0, transform: 'translateY(30%) scale(.86)' }, { opacity: 1, transform: 'none' }], { dur: 680, delay, easing: HATASK_RECAP_OUT_BACK });
}

export function hataskRecapSway(tl: HataskRecapTimeline, el: Element | null | undefined, delay = 0): void {
	tl.anim(el, [{ transform: 'rotate(-2.5deg)' }, { transform: 'rotate(2.5deg)' }, { transform: 'rotate(-2.5deg)' }], { dur: 3200, delay, easing: 'ease-in-out', iterations: Infinity });
}

/** 線を引く動き。戻り値は線の長さ。伸び縮みする SVG で太さを保つ線は、画面上の長さが変わるので factor で余裕を持たせる。 */
export function hataskRecapDrawPath(tl: HataskRecapTimeline, path: SVGGeometryElement, delay: number, dur: number, factor = 1): number {
	const len = path.getTotalLength() * factor;
	path.style.strokeDasharray = `${len}`;
	tl.anim(path, [{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { dur, delay, easing: 'cubic-bezier(.45,0,.2,1)' });
	return len;
}

// ---- リールの状態 ----

export type HataskRecapReelState = {
	readonly index: number;
	readonly elapsed: number;
	readonly paused: boolean;
	readonly guiding: boolean;
	tick(dt: number): 'none' | 'advance' | 'end';
	next(): boolean;
	prev(): boolean;
	goto(i: number): void;
	setPaused(p: boolean): void;
	setGuiding(g: boolean): void;
	progress(i: number): number;
};

export function createHataskRecapReelState(scenes: readonly HataskRecapSceneId[]): HataskRecapReelState {
	let index = 0;
	let elapsed = 0;
	let paused = false;
	let guiding = false;
	const dur = (i: number) => HATASK_RECAP_SCENE_DURATIONS[scenes[i]] ?? 0;

	const state: HataskRecapReelState = {
		get index() {
			return index;
		},
		get elapsed() {
			return elapsed;
		},
		get paused() {
			return paused;
		},
		get guiding() {
			return guiding;
		},
		tick(rawDt) {
			// 背景から戻ったときなどに場面を飛ばさないよう、1 回に進める時間は頭打ちにする
			const dt = Math.min(rawDt, HATASK_RECAP_MAX_TICK_MS);
			if (paused) return 'none';
			if (guiding) {
				// 案内の間は表紙の動きだけ進めて、次の場面へは進まない
				elapsed = Math.min(elapsed + dt, HATASK_RECAP_GUIDE_COVER_MS);
				return 'none';
			}
			elapsed += dt;
			const d = dur(index);
			if (d === 0 || elapsed < d) return 'none';
			if (index < scenes.length - 1) {
				index++;
				elapsed = 0;
				return 'advance';
			}
			elapsed = d;
			return 'end';
		},
		next() {
			if (index >= scenes.length - 1) return false;
			index++;
			elapsed = 0;
			return true;
		},
		prev() {
			if (index <= 0) return false;
			index--;
			elapsed = 0;
			return true;
		},
		goto(i) {
			if (i < 0 || i >= scenes.length) return;
			index = i;
			elapsed = 0;
		},
		setPaused(p) {
			paused = p;
		},
		setGuiding(g) {
			guiding = g;
		},
		progress(i) {
			if (guiding && i === index) return 0;
			if (i < index) return 1;
			if (i > index) return 0;
			const d = dur(i);
			return d === 0 ? 1 : Math.min(1, elapsed / d);
		},
	};
	return state;
}

/** 左の 3 割は前、ほかは次。 */
export function hataskRecapTapAction(x: number, width: number): 'prev' | 'next' {
	return x < width * 0.3 ? 'prev' : 'next';
}
