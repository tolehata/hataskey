/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 描いている間ずっとコマの時間を見張り、苦しいときは描き方を軽くする（three も DOM も使わない）。
// 要素や効果は切らない。下げる順は 3D の解像度 → 後処理の細かさ → 揺れる葉のための火の影の描き直しの回数。
// 余裕が戻れば逆の順に1段ずつ戻す。
//
// 戻す判断について: 60Hz の画面では、余裕があってもコマの間隔は 16.7ms より短くならない。
// 「目標より速い」は測れないので、「目標どおりのコマが続いた」ら1段だけ試しに上げる。
// 上げてすぐ苦しくなったら（試しが外れたら）戻し、次に試すまでの待ちを倍にする。上げ下げを繰り返して、ちらつかせないため。
//
// 下げても速くならないとき: ブラウザが fps を抑えている（省エネ設定など）・3D 以外が重いなど、こちらでは軽くできない遅さもある。
// 一番下まで下げても、下げ始めたときより 1 割も速くならなければ、下げても無駄だったとみなして全部戻す。
// そのときの遅さを「床」として覚え、それより 1 割以上遅くならない限り下げ直さない（同じ上限で上げ下げを繰り返さない）。
// 目標どおりのコマが来たら、上限が外れたとみなして床を忘れる。
//
// コマの間隔は 6 コマずつならしてから見る: 60Hz の倍数でない画面（75・90・144Hz など）では、FramePacer が上限どおりに
// 描くために間隔を交互に変える（90Hz で 11.1ms と 22.2ms など）。6 コマならすと、60〜240Hz のどの画面でも
// 目標の 1.07 倍以内に収まり（下げる境目は 1.2 倍、戻す境目は 1.1 倍）、続けて遅いときはそのまま見える。

const WINDOW = 45;
const MIN_FRAMES = 30;
const SMOOTH = 6;
const SKIP_OVER_MS = 250;
// 上げて、この時間のうちに下げることになったら「試しが外れた」とみなす
const PROBE_MS = 5000;
const MAX_BACKOFF = 6;

export class QualityGovernor {
	/** @param {{ targetMs: number, minRes?: number, step?: number, intervalMs?: number, upAfterMs?: number, holdMs?: number }} opts */
	constructor({ targetMs, minRes = 0.6, step = 0.1, intervalMs = 1500, upAfterMs = 3000, holdMs = 1500 }) {
		this._target = targetMs;
		this._minRes = minRes;
		this._step = step;
		this._interval = intervalMs;
		this._upAfter = upAfterMs;
		this._holdDefault = holdMs;
		this._state = { res: 1, post: 0, fireHz: 6 };
		this._pinRes = false;
		this._fails = 0;
		this._now = 0;
		this._changedAt = -Infinity;
		this._upAt = -Infinity;
		this._holdLeft = 0;
		// 下げ始めたときの 90% 点・下げても無駄だったときの遅さ（床）
		this._descentFrom = null;
		this._floor = null;
		this._reset();
	}

	get state() { return { ...this._state }; }

	/**
	 * 目標の 1 コマの時間（画質の fps の上限から）。画質が変わったとみなし、一番上の段からやり直す
	 * （前の画質で下げた段・試しの外れ・床は、新しい画質には当てはまらない）
	 */
	setTarget(ms) {
		this._target = ms;
		this._state = { res: 1, post: 0, fireHz: 6 };
		this._fails = 0;
		this._upAt = -Infinity;
		this._floor = null;
		this._descentFrom = null;
		this._reset();
	}

	/** 利用者が解像度を決めたとき（カスタム）は、解像度を動かさない */
	pinRes(on) {
		this._pinRes = !!on;
		if (on) this._state.res = 1;
	}

	/**
	 * 一番下の段へすぐ下げる（低スペックの判定が「いちばん軽い設定」を試すとき）。解像度を利用者が決めていれば解像度はそのまま。
	 * 250ms より長いコマは数えないので、4 fps より遅い端末では、待っていても自分では下がらないため
	 */
	toFloor() {
		this._state = { res: this._pinRes ? 1 : this._minRes, post: 1, fireHz: 3 };
		this._descentFrom = null;
		this._changed();
	}

	/** しばらく数えない（画質を変えた直後・タブが表に戻ったとき） */
	hold(ms = this._holdDefault) {
		this._holdLeft = Math.max(this._holdLeft, ms);
		this._reset();
	}

	/**
	 * 描いたコマごとに、前のコマからの間隔を渡す。段が変わったら true。
	 * @param {number} dtMs
	 */
	frame(dtMs) {
		// 裏から戻った・固まったなどの長いコマは、時計も進めない（hold を使い切らないように）
		if (!(dtMs > 0) || dtMs > SKIP_OVER_MS) return false;
		this._now += dtMs;
		if (this._holdLeft > 0) {
			this._holdLeft -= dtMs;
			return false;
		}
		this._win.push(dtMs);
		if (this._win.length > WINDOW) this._win.shift();
		if (this._win.length < MIN_FRAMES) return false;

		// 6 コマずつならした間隔の 90% 点
		const smooth = [];
		for (let i = SMOOTH - 1; i < this._win.length; i++) {
			let sum = 0;
			for (let k = 0; k < SMOOTH; k++) sum += this._win[i - k];
			smooth.push(sum / SMOOTH);
		}
		smooth.sort((a, b) => a - b);
		const p90 = smooth[Math.min(smooth.length - 1, Math.floor(smooth.length * 0.9))];
		const canChange = this._now - this._changedAt >= this._interval;
		// 床があるときは、床より 1 割以上遅いときだけ「苦しい」とみなす
		const slowAt = Math.max(this._target * 1.2, this._floor == null ? 0 : this._floor * 1.1);

		if (p90 > slowAt) {
			this._goodSince = null;
			if (!canChange) return false;
			if (this._atTop()) this._descentFrom = p90;
			if (this._down()) {
				if (this._now - this._upAt < PROBE_MS) this._fails = Math.min(MAX_BACKOFF, this._fails + 1);
				this._changed();
				return true;
			}
			// 一番下でも苦しい。下げ始めたときより 1 割も速くなっていなければ、全部戻して、今の遅さを床にする
			if (this._descentFrom == null || p90 < this._descentFrom * 0.9) return false;
			this._state = { res: 1, post: 0, fireHz: 6 };
			this._floor = Math.max(this._floor ?? 0, this._descentFrom, p90);
			this._descentFrom = null;
			this._changed();
			return true;
		}
		// 目標どおり（画面の間隔に揃っている）か、それより速い。上限が外れたので床は忘れる
		if (p90 <= this._target * 1.1) {
			this._floor = null;
			this._goodSince ??= this._now;
			const wait = this._upAfter * 2 ** this._fails;
			if (!canChange || this._now - this._goodSince < wait || !this._up()) return false;
			this._upAt = this._now;
			if (this._atTop()) this._descentFrom = null;
			this._changed();
			return true;
		}
		this._goodSince = null;
		return false;
	}

	_atTop() {
		const s = this._state;
		return (this._pinRes || s.res >= 1 - 1e-6) && s.post === 0 && s.fireHz === 6;
	}

	_down() {
		const s = this._state;
		if (!this._pinRes && s.res > this._minRes + 1e-6) {
			s.res = Math.max(this._minRes, round2(s.res - this._step));
			return true;
		}
		if (s.post === 0) { s.post = 1; return true; }
		if (s.fireHz === 6) { s.fireHz = 3; return true; }
		return false;
	}

	_up() {
		const s = this._state;
		if (s.fireHz === 3) { s.fireHz = 6; return true; }
		if (s.post === 1) { s.post = 0; return true; }
		if (!this._pinRes && s.res < 1 - 1e-6) {
			s.res = Math.min(1, round2(s.res + this._step));
			return true;
		}
		return false;
	}

	_changed() {
		this._changedAt = this._now;
		this._reset();
	}

	_reset() {
		this._win = [];
		this._goodSince = null;
	}
}

const round2 = v => Math.round(v * 100) / 100;
