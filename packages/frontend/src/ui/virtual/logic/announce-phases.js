/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせのダイアログの時間の流れ（小さなUI 仕様 5.6。three も DOM も使わない）。
// 開く：題だけの帯が降りる → 少し止まる → 下へ伸びて本文が見える → 開いた。
// 消える：チェックが満ちる → 本文が題にしまわれる → 少し置く → ばらばらになって散る → 終わり。
// 動きを減らす設定では、本文は最初から出ていて、チェックのあとは薄れて消えるだけ。

// 'shatter' は散る段の名前（2026-12-05 から、割れるのではなく粒になって霧散する。段の名前と長さはそのまま）
export const ANNOUNCE_MS = Object.freeze({ descend: 1400, pause: 300, expand: 700, fill: 250, collapse: 500, rest: 200, shatter: 2000, fade: 300 });

// 1 回に進める時間の上限。重い 1 コマや、裏に回っていた間の時間で、散る途中を飛ばさない
const MAX_STEP_MS = 100;

/**
 * CSS の cubic-bezier(x1, y1, x2, y2) と同じ形の、0〜1 を 0〜1 に写す関数。
 * @returns {(t: number) => number}
 */
export function cubicBezier(x1, y1, x2, y2) {
	const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
	const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
	const sx = u => ((ax * u + bx) * u + cx) * u;
	const sy = u => ((ay * u + by) * u + cy) * u;
	const dsx = u => (3 * ax * u + 2 * bx) * u + cx;
	return x => {
		if (!(x > 0)) return 0;
		if (x >= 1) return 1;
		// 横の値が x になる媒介変数 u を、ニュートン法で探す。うまくいかなければ二分法で
		let u = x;
		for (let i = 0; i < 8; i++) {
			const e = sx(u) - x;
			if (Math.abs(e) < 1e-7) return sy(u);
			const d = dsx(u);
			if (Math.abs(d) < 1e-6) break;
			u -= e / d;
			if (u < 0 || u > 1) break;
		}
		let lo = 0, hi = 1;
		u = x;
		while (hi - lo > 1e-7) {
			if (sx(u) < x) lo = u;
			else hi = u;
			u = (lo + hi) / 2;
		}
		return sy(u);
	};
}

// 本文が伸びる・しまうときの曲線（仕様 5.6 の cubic-bezier(.22,1,.36,1)）
export const OPEN_EASE = cubicBezier(0.22, 1, 0.36, 1);

/**
 * お知らせ 1 件ぶんの時間の流れ。
 * phase：'descend'|'pause'|'expand'|'open'|'fill'|'collapse'|'rest'|'shatter'|'fade'|'done'
 * descend・fill・shatter・fade は、それぞれの段の進み（0〜1）。openness は本文の開き具合（0〜1、時間に比例）。
 * body は本文の見えている割合（0〜1）。伸びるときは OPEN_EASE(openness)。しまうときは、押した時点の見えている高さから、
 * 同じ曲線で題へ向かう（すぐに動き出して、題にそっと収まる。逆再生にすると、押してから半分の間ほとんど動かない）。
 * @param {{ reduceMotion?: boolean }} [opts]
 */
export function createAnnounceTimeline({ reduceMotion = false } = {}) {
	const M = ANNOUNCE_MS;
	let phase = 'descend';
	let t = 0; // 今の段に入ってからの時間
	let descendMs = 0; // 降りる動きは、途中でチェックされても最後まで続ける
	let openMs = reduceMotion ? M.expand : 0; // 伸びた時間（0〜expand）
	let foldMs = 0; // しまい終わるまでの残り（collapse の間）
	let openness = reduceMotion ? 1 : 0;
	let fill = 0, shatter = 0, fade = 0;
	let foldFrom = null; // しまい始めの openness（チェックした時点の値）

	const go = p => { phase = p; t = 0; };
	const none = () => {};
	/** 決まった長さの段で dt を使う。終わったら next へ進み、余った時間を返す */
	function timed(dt, total, next, set = none) {
		if (t + dt < total) {
			t += dt;
			set(t / total);
			return 0;
		}
		const left = t + dt - total;
		set(1);
		go(next);
		return left;
	}
	/** 今の段で dt を使う。段が終わって余った時間を返す（次の段へ持ち越す） */
	function step(dt) {
		switch (phase) {
			case 'descend': return timed(dt, M.descend, reduceMotion ? 'open' : 'pause');
			case 'pause': return timed(dt, M.pause, 'expand');
			case 'expand': {
				const need = M.expand - openMs;
				if (dt < need) {
					openMs += dt;
					openness = openMs / M.expand;
					return 0;
				}
				openMs = M.expand;
				openness = 1;
				go('open');
				return dt - need;
			}
			case 'fill': {
				const left = timed(dt, M.fill, 'collapse', v => { fill = v; });
				if (phase === 'collapse') foldMs = openness * M.collapse;
				return left;
			}
			case 'collapse': {
				if (dt < foldMs) {
					foldMs -= dt;
					openness = foldMs / M.collapse;
					return 0;
				}
				const left = dt - foldMs;
				foldMs = 0;
				openness = 0;
				go('rest');
				return left;
			}
			case 'rest': return timed(dt, M.rest, 'shatter');
			case 'shatter': return timed(dt, M.shatter, 'done', v => { shatter = v; });
			case 'fade': return timed(dt, M.fade, 'done', v => { fade = v; });
			default: return 0; // open・done は、時間では進まない
		}
	}

	return {
		update(dtMs) {
			let dt = Math.min(MAX_STEP_MS, Math.max(0, dtMs || 0));
			descendMs = Math.min(M.descend, descendMs + dt);
			// 段の切れ目をまたぐときは、余った時間を次の段に持ち越す
			for (let i = 0; i < 10 && dt > 0; i++) dt = step(dt);
		},
		/** チェックを押した。受け付けたら true */
		check() {
			if (!['descend', 'pause', 'expand', 'open'].includes(phase)) return false;
			if (reduceMotion) {
				fill = 1;
				go('fade');
			} else {
				foldFrom = openness;
				go('fill');
			}
			return true;
		},
		get phase() { return phase; },
		get descend() { return descendMs / M.descend; },
		get openness() { return openness; },
		get body() {
			if (foldFrom == null) return OPEN_EASE(openness);
			if (!(foldFrom > 0)) return 0;
			return OPEN_EASE(foldFrom) * (1 - OPEN_EASE(1 - openness / foldFrom));
		},
		get fill() { return fill; },
		get shatter() { return shatter; },
		get fade() { return fade; },
	};
}
