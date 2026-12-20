/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 読み込みの進み（第 2 弾 A）。three も DOM も使わない。
// 段（コード・描き手・景色・字形・写し・最初のコマ）ごとの割合を受け取り、重みの和を「読めた量」にする。
// 見せる値は減らない。読めた量へ半減期 250ms で近づき、追いついている間も止まらずに、
// 読めた量＋0.12（0.97 まで）へ時定数 4 秒で忍び寄る（待たされている間も、字が少しずつ満ちていく）。
// finish() のあとは、残りを finishMs で満たす。

/** 段の重み（足すと 1） */
export const BOOT_STAGES = Object.freeze({ code: 0.05, renderer: 0.15, scene: 0.40, fonts: 0.10, snaps: 0.20, frame: 0.10 });

const HALF_LIFE_MS = 250;
const CREEP_TAU_MS = 4000;
const CREEP_AHEAD = 0.12;
const CREEP_CAP = 0.97;
const FINISH_MS = 600;

export function createBootProgress({ finishMs = FINISH_MS } = {}) {
	const done = Object.fromEntries(Object.keys(BOOT_STAGES).map(k => [k, 0]));
	let target = 0;
	let shown = 0;
	let finish = null; // { from, t }

	return {
		/** 段の割合（0〜1）。知らない段と数でないものは捨て、範囲の外は詰め、前より小さければそのまま */
		set(stage, fraction) {
			if (!(stage in BOOT_STAGES) || typeof fraction !== 'number' || Number.isNaN(fraction)) return;
			const f = Math.min(1, Math.max(0, fraction));
			if (f <= done[stage]) return;
			done[stage] = f;
			target = Object.entries(BOOT_STAGES).reduce((sum, [k, w]) => sum + w * done[k], 0);
		},
		/** 読み込みが済んだ。残りを指定時間で満たす */
		finish() {
			finish ??= { from: shown, t: 0 };
		},
		/** dtMs 進めて、見せる値を返す */
		step(dtMs) {
			const dt = Math.max(0, dtMs);
			let next = shown;
			if (finish) {
				finish.t += dt;
				const k = finishMs > 0 ? Math.min(1, finish.t / finishMs) : 1;
				next = k === 1 ? 1 : finish.from + (1 - finish.from) * (1 - (1 - k) ** 3);
			} else {
				if (next < target) next += (target - next) * (1 - 2 ** (-dt / HALF_LIFE_MS));
				const cap = target >= 1 ? 1 : Math.min(CREEP_CAP, target + CREEP_AHEAD);
				if (next < cap) next += (cap - next) * (1 - Math.exp(-dt / CREEP_TAU_MS));
			}
			shown = Math.max(shown, next);
			return shown;
		},
		get target() { return target; },
		get shown() { return shown; },
		get complete() { return !!finish && shown >= 1; },
	};
}
