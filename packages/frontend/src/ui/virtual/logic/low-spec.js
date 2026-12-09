/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告の決め方（設計 4.8。three も DOM も使わない）。
// いちばん軽い設定（画質が低で、解像度が設定の倍率 × 自動の倍率で 50% 以下）で、5 秒間の平均が 5 fps 以下なら 'warn'。
// 画質が自動（推奨）でまだいちばん軽くないなら、先に 'probe'（いちばん軽い設定を試す合図）を 1 回だけ返し、数え直す。
// 画質が低でも解像度がまだ 50% より上なら、先に 'floor'（自動の解像度を下限へ下げる合図）を 1 回だけ返す
// （自動調整は 250ms より長いコマを数えないので、4 fps より遅い端末では自分では下がらないため。最後の読み手の C1）。
// 利用者が選んだ画質でいちばん軽くないときは、何も出さない（軽くする余地を利用者が持っている）。
// 読み込み直後と、裏から戻った直後（hold）の 3 秒は数えない（自動調整と同じ）。1 コマは 500ms までしか数えないので、
// シェーダーを組む長いコマ 2 つで使い切らない。2 秒より長いコマは固まった（スリープ・デバッガ・隠れた枠）とみなし、捨てて 3 秒数えない（I1）。
// 一度 'warn' を出したら（または dismiss したら）、その回は二度と出さない。
// 覚えた端末で「このまま使う」を選んだあとは recheck で見直し、10 秒の平均が 10 fps 以上なら 'forget'（覚えを消す合図）を 1 回返す（I1）。

const KEY = 'hatabonfire-low-spec'; // 保存の鍵は Hatabonfire のまま（設計の注記）
const LOWEST_RES = 0.5; // メニューの解像度のつまみの下限
const STALL_MS = 2000; // これより長いコマは固まったとみなす（本当に遅い端末でも 1 コマは 1 秒ほど）
const SKIP_FRAME_MAX = 500; // 数えない間に、1 コマで使う時間の上限

/** いちばん軽い設定か（画質が低で、解像度が設定の倍率 × 自動の倍率で 50% 以下） */
export function isLowest({ tier, pixelRatio, dynScale }) {
	return tier === 'low' && pixelRatio * dynScale <= LOWEST_RES + 1e-9;
}

/**
 * @param {{ windowMs?: number, skipMs?: number, fpsMax?: number, recheck?: boolean, recheckWindowMs?: number, fpsGood?: number }} [opts]
 */
export function createLowSpecWatch({ windowMs = 5000, skipMs = 3000, fpsMax = 5, recheck = false, recheckWindowMs = 10000, fpsGood = 10 } = {}) {
	let skip = skipMs; // 読み込み直後も数えない
	let t = 0;
	let n = 0;
	let done = false;
	let probed = false;
	let floored = false;
	const reset = () => { t = 0; n = 0; };
	const hold = (ms = skipMs) => { skip = ms; reset(); };
	return {
		/**
		 * 1 コマごとに呼ぶ。lowest はいちばん軽い設定か、auto は画質が自動（推奨）か、low は画質が低（解像度を利用者が決めていない）か
		 * @returns {'probe' | 'floor' | 'warn' | 'forget' | null}
		 */
		frame({ dtMs, lowest, auto, low = false }) {
			if (done || !(dtMs > 0)) return null;
			if (dtMs > STALL_MS) {
				hold();
				return null;
			}
			if (skip > 0) {
				skip -= Math.min(dtMs, SKIP_FRAME_MAX);
				return null;
			}
			if (recheck) {
				t += dtMs;
				n++;
				if (t < recheckWindowMs) return null;
				const fps = (n * 1000) / t;
				reset();
				if (fps < fpsGood) return null;
				done = true;
				return 'forget';
			}
			if (!lowest && !auto && !low) {
				reset();
				return null;
			}
			t += dtMs;
			n++;
			if (t < windowMs) return null;
			const fps = (n * 1000) / t;
			reset();
			if (fps > fpsMax) return null;
			if (lowest) {
				done = true;
				return 'warn';
			}
			if (low) {
				if (floored) return null;
				floored = true;
				hold();
				return 'floor';
			}
			if (probed) return null;
			probed = true;
			hold();
			return 'probe';
		},
		/** 次の skipMs（省くと 3 秒）は数えない（裏から戻ったとき・画質を変えたとき） */
		hold,
		/** その回は二度と出さない（「このまま使う」を選んだとき・覚えた端末で読み込みのときに出したとき） */
		dismiss() { done = true; },
	};
}

/** この端末で前に警告を出したか（出したら覚えておき、次からは読み込みの画面で、景色を動かす前に出す） */
export function loadLowSpec(storage) {
	try {
		return storage.getItem(KEY) === '1';
	} catch {
		return false;
	}
}

export function saveLowSpec(storage) {
	try {
		storage.setItem(KEY, '1');
	} catch {
		// 保存できなくても警告は出せる
	}
}

/** 覚えた端末を忘れる（確かめ用。調べる板の「低スペック：覚えを消す」） */
export function forgetLowSpec(storage) {
	try {
		storage.removeItem(KEY);
	} catch {
		// 消せなくても困らない
	}
}
