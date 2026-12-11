/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告の決め方（設計 4.8。three も DOM も使わない）。
// 読み込みのあと 15 秒は数えない（猶予。景色の素材の準備やシェーダーを組む間は重いので、すぐに「非推奨」と出して使う人を減らさない）。
// そのあと、いちばん軽い設定（画質が低で、解像度が設定の倍率 × 自動の倍率で 50% 以下）で、8 秒間の平均が 5 fps 以下なら 'warn'。
// 画質が自動（推奨）でまだいちばん軽くないなら、先に 'probe'（いちばん軽い設定を試す合図）を 1 回だけ返し、数え直す。
// 画質が低でも解像度がまだ 50% より上なら、先に 'floor'（自動の解像度を下限へ下げる合図）を 1 回だけ返す
// （自動調整は 250ms より長いコマを数えないので、4 fps より遅い端末では自分では下がらないため。最後の読み手の C1）。
// 利用者が選んだ画質でいちばん軽くないときは、何も出さない（軽くする余地を利用者が持っている）。
// 裏から戻った直後・画質を変えた直後（hold）の 3 秒も数えない（自動調整と同じ。猶予の残りより短くはしない）。1 コマは 500ms までしか数えないので、
// シェーダーを組む長いコマ 2 つで猶予を使い切らない。2 秒より長いコマは固まった（スリープ・デバッガ・隠れた枠）とみなし、捨てて 3 秒数えない（I1）。
// 一度 'warn' を出したら（または dismiss したら）、その回は二度と出さない。
// 前に警告を出して覚えた端末（recheck）も、起動の前には窓を出さず、同じ猶予のあと 10 秒の平均で見直す。10 fps 以上なら 'forget'（覚えを消す合図）を
// 1 回返し、まだいちばん軽い設定でも 5 fps 以下なら、ふつうと同じく 'warn'（軽くする余地があれば先に 'probe'・'floor'）。

const KEY = 'hatabonfire-low-spec'; // 保存の鍵は Hatabonfire のまま（設計の注記）
const LOWEST_RES = 0.5; // メニューの解像度のつまみの下限
const STALL_MS = 2000; // これより長いコマは固まったとみなす（本当に遅い端末でも 1 コマは 1 秒ほど）
const SKIP_FRAME_MAX = 500; // 数えない間に、1 コマで使う時間の上限

/** いちばん軽い設定か（画質が低で、解像度が設定の倍率 × 自動の倍率で 50% 以下） */
export function isLowest({ tier, pixelRatio, dynScale }) {
	return tier === 'low' && pixelRatio * dynScale <= LOWEST_RES + 1e-9;
}

/**
 * @param {{ windowMs?: number, graceMs?: number, skipMs?: number, fpsMax?: number, recheck?: boolean, recheckWindowMs?: number, fpsGood?: number }} [opts]
 */
export function createLowSpecWatch({ windowMs = 8000, graceMs = 15000, skipMs = 3000, fpsMax = 5, recheck = false, recheckWindowMs = 10000, fpsGood = 10 } = {}) {
	let skip = graceMs; // 読み込みのあとの猶予
	let t = 0;
	let n = 0;
	let done = false;
	let probed = false;
	let floored = false;
	const reset = () => { t = 0; n = 0; };
	// 数えない間を延ばす（残りより短くはしない：猶予の間に裏から戻っても、猶予を縮めない）
	const hold = (ms = skipMs) => { skip = Math.max(skip, ms); reset(); };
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
			// 軽くする余地を利用者が持っている（選んだ画質がいちばん軽くない）なら、警告は数えない（覚えた端末の見直しは数える）
			const watching = lowest || auto || low;
			if (!recheck && !watching) {
				reset();
				return null;
			}
			t += dtMs;
			n++;
			if (t < (recheck ? recheckWindowMs : windowMs)) return null;
			const fps = (n * 1000) / t;
			reset();
			if (recheck && fps >= fpsGood) {
				done = true;
				return 'forget';
			}
			if (!watching || fps > fpsMax) return null;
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
		/** 次の skipMs（省くと 3 秒）は数えない（裏から戻ったとき・画質を変えたとき）。猶予の残りのほうが長ければ、猶予のまま */
		hold,
		/** その回は二度と出さない（「このまま使う」を選んだとき・その回で警告を出したとき） */
		dismiss() { done = true; },
	};
}

/** この端末で前に警告を出したか（出したら覚えておき、次からは猶予のあとで見直す） */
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
