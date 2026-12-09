/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 引っ張ってリロード。本物（packages/frontend/src/utility/navbar-pull-refresh.ts と、Hataskey UI のタイムライン
// Hk3Timeline.vue）と同じ決まり：一覧のいちばん上で下へ引くと、上のカプセルが縦に伸び、タブが薄れて少し上へ逃げ、
// 代わりに「引っ張ってリロード」と矢印が出る。120px 引くと「離してリロード」。離すとばねで戻り、リロードが届いたら終わる。
// 高さは画面の px（3D の板の中では、呼ぶ側が板の縮みで割る）。DOM は使わない。

export const PULL_READY = 120;
const PULL_MAX = 600;
// 引きはじめの遊び（押しただけ・指の揺れは引きにしない）
const SLOP = 7;
const REDUCED_MS = 140;
const SETTLE_MAX_MS = 1100;

const clamp01 = v => Math.max(0, Math.min(1, v));
const smooth = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };

/** 引いた長さから、カプセルが伸びる高さ（はじめは素直に伸び、110px の手前で止まる） */
export const pullHeight = distance => 110 * (1 - Math.exp(-Math.max(0, distance) / 155));

/** 伸びた高さから：タブの濃さと上への逃げ（px）、案内の濃さ、矢印の回り（度。離せばリロードの所で半回転） */
export function pullVisual(height) {
	const fade = smooth((height - 3) / 54);
	return {
		navOpacity: 1 - fade,
		promptOpacity: smooth((height - 15) / 40),
		shift: 0 - 4 * fade,
		turn: clamp01(height / pullHeight(PULL_READY)) * 180,
	};
}

/** 案内の字と絵（Tabler） */
export function pullPrompt(phase) {
	if (phase === 'refreshing') return { text: 'リロード中', icon: 'refresh' };
	if (phase === 'ready') return { text: '離してリロード', icon: 'arrow-down' };
	return { text: '引っ張ってリロード', icon: 'arrow-down' };
}

/**
 * 1 回の引き。呼ぶ側は押した所・動いた所・離したことを渡し、毎コマ tick を呼ぶ。
 * phase: idle（何もしていない）・pulling・ready（離せばリロード）・returning（リロードせずに戻る）・refreshing（リロード中）
 */
export class PullGesture {
	/** @param {{ motion?: boolean }} [opts] motion が false（動きを減らす設定）なら、ばねでなく 140ms でまっすぐ戻る */
	constructor({ motion = true } = {}) {
		this.motion = motion;
		this.reset();
	}

	get state() { return { phase: this._phase, height: this._height, distance: this._distance }; }
	get active() { return this._phase !== 'idle'; }
	/** 押してから、離すか引きをやめるまで（呼ぶ側は、この間だけ動きを聞く） */
	get holding() { return this._start != null; }

	/** すぐにやめる（Esc・画面の大きさが変わった・ページを移った） */
	reset() {
		this._start = null;
		this._owned = false;
		this._phase = 'idle';
		this._height = 0;
		this._distance = 0;
		this._settle = null;
		this._fetched = true;
	}

	/** 押した。一覧がいちばん上でないとき・前の引きが終わっていないときは始めない */
	begin({ x, y, scrollTop }) {
		if (this._phase !== 'idle' || this._start || scrollTop > 1) return false;
		this._start = { x, y };
		this._height = this._distance = 0;
		return true;
	}

	/** 動いた。この引きを取っている間は true（呼ぶ側はスクロールを止める） */
	move({ x, y, scrollTop }) {
		if (!this._start) return false;
		const dy = y - this._start.y;
		const dx = Math.abs(x - this._start.x);
		// 一覧が動いた・横に払った（ページ送りに任せる）
		if (scrollTop > 1 || (dx > SLOP && dx > Math.abs(dy))) {
			this.release({ cancelled: true });
			return false;
		}
		if (!this._owned) {
			if (Math.abs(dy) < SLOP && dx < SLOP) return false;
			if (dy <= 0) { this.reset(); return false; }
			this._owned = true;
		}
		this._distance = Math.min(PULL_MAX, Math.max(0, dy));
		this._height = pullHeight(this._distance);
		this._phase = this._distance >= PULL_READY ? 'ready' : 'pulling';
		return true;
	}

	/** 離した。リロードするなら true（呼ぶ側はリロードを始め、届いたら fetched を呼ぶ） */
	release({ cancelled = false } = {}) {
		if (!this._start) return false;
		this._start = null;
		if (!this._owned) { this.reset(); return false; }
		const refresh = !cancelled && this._distance >= PULL_READY;
		this._phase = refresh ? 'refreshing' : 'returning';
		this._fetched = !refresh;
		this._settle = { v: 0, elapsed: 0, initial: this._height, done: false };
		return refresh;
	}

	/** リロードが届いた */
	fetched() {
		this._fetched = true;
		this._end();
	}

	/** 離したあとの戻り（本物と同じばね：引き戻す強さ 205・止める強さ 26。1 コマは 25ms まで） */
	tick(dtMs) {
		const s = this._settle;
		if (!s || s.done) return;
		s.elapsed += dtMs;
		if (!this.motion) this._height = s.initial * (1 - clamp01(s.elapsed / REDUCED_MS));
		else {
			const dt = Math.min(Math.max(dtMs / 1000, 0.001), 0.025);
			s.v += (205 * (0 - this._height) - 26 * s.v) * dt;
			this._height = Math.max(0, this._height + s.v * dt);
		}
		if ((Math.abs(this._height) < 0.12 && Math.abs(s.v) < 2) || s.elapsed > SETTLE_MAX_MS) {
			this._height = 0;
			s.done = true;
			this._end();
		}
	}

	_end() {
		if (this._settle?.done && this._fetched) this.reset();
	}
}
