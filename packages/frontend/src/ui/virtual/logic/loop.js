/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// フレームの間引きと、1フレームの経過時間の切り詰め。three も DOM も使わない。

/**
 * このフレームを描くか。fpsCap が 0 なら毎フレーム描く。
 * 画面の更新の揺れで取りこぼさないよう、1ms の余裕をみる。
 */
export function shouldRender(nowMs, lastMs, fpsCap) {
	if (!fpsCap) return true;
	return nowMs - lastMs >= 1000 / fpsCap - 1;
}

/** 1フレームの経過時間を 0〜100ms に収める（タブを裏に回したあとなどで一度に飛ばないように）。 */
export function clampDelta(dtMs) {
	if (!(dtMs > 0)) return 0;
	return Math.min(dtMs, 100);
}

// 手前の板で読む間だけ背景の 3D に上限を置く。スクロールはブラウザ側で動き続ける。
// 0 は指定なし、低い上限を明示したときは超えない。
export function backdropCap(fpsCap) {
	return fpsCap > 0 && fpsCap <= 30 ? Math.min(fpsCap, 20) : 30;
}

/** 最後に触ってから、この時間は上限どおりのなめらかさを保つ */
const REST_AFTER_MS = 2500;
const REST_FPS = 30;

/**
 * 触らずに眺めている間だけ、3D を描く回数を 30 に抑える。触れば次のコマから上限に戻す。
 * 風・水面・投稿の動きはゆっくりなので見え方は変わらず、発熱で全体が遅くなるのを防ぐ。
 * 自動調整には、30fps さえ保てないときだけ遅さを伝える（休んでいる間隔を「苦しい」と数えない）。
 */
export class RestPacer {
	constructor() {
		this._touchedAt = -Infinity;
		this._slow = 1000 / REST_FPS;
		this.resting = false;
	}

	touch(nowMs) { this._touchedAt = nowMs; }

	/** @returns {number} このコマの fps の上限 */
	cap(nowMs, fpsCap, still) {
		this.resting = still && (!fpsCap || fpsCap > REST_FPS) && nowMs - this._touchedAt > REST_AFTER_MS;
		if (!this.resting) this._slow = 1000 / REST_FPS;
		return this.resting ? REST_FPS : fpsCap;
	}

	/** @returns {number | null} 自動調整に渡すコマの間隔。数えないときは null */
	measured(dtMs, fpsCap) {
		if (!this.resting) return dtMs;
		if (!(dtMs > 0) || dtMs > 250) return null;
		this._slow += (dtMs - this._slow) * 0.1;
		return this._slow > 1000 / REST_FPS * 1.2 ? dtMs * REST_FPS / (fpsCap || 60) : null;
	}
}

/**
 * fps の上限に合わせて、どのコマを描くかを決める（画面の更新が 90・120・144Hz でも上限どおりに描く）。
 * 前のコマからの時間をためていき、上限の間隔ぶんたまったら描く。60Hz の倍数でない画面で
 * 「1コマおき」になって 45fps に落ちないように、余りを次へ持ち越す。長く止まったあとは一度にまとめて描かない。
 */
export class FramePacer {
	constructor() {
		this._last = null;
		this._acc = 0;
	}

	shouldRender(nowMs, fpsCap) {
		if (this._last == null || this._cap !== fpsCap) {
			this._cap = fpsCap;
			this._acc = 0;
			this._last = nowMs;
			return true;
		}
		const dt = nowMs - this._last;
		this._last = nowMs;
		if (!fpsCap) {
			this._acc = 0;
			return true;
		}
		const interval = 1000 / fpsCap;
		this._acc = dt > interval * 2 ? interval : Math.min(this._acc + dt, interval * 1.5);
		if (this._acc < interval - 1) return false;
		this._acc = Math.max(0, this._acc - interval);
		return true;
	}
}
