/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページ送りの動き。指に吸いつき、離すとバネでふわっと止まる。three も DOM も使わない。
// position はページの位置（0=タイムライン、1=焚き火、2=Today…）の小数。指を左へなぞると増える。開いたときは initialPage。
// instant（動きを減らす設定）: 景色を回さない。指には追従せず、離したとき・選んだときにその場でページを切り替える。
// wrap（一周の並び）: ページが輪になっていて端がない。position は輪の上で続けて増減する小数（pageCount を超えても、0 を下回ってもよい）。
// 向きは position * yawStep で、つなぎ目でも跳ばない。中身のページは position の余り。
// 臨時のページ（設計 4.9）：輪の間隔を時間で動かす。insertPage で足すページの幅（重み）は 0 から 1 へ広がり、removePage で消すページの幅は
// 0 まで縮んでから抜ける。幅 0 のページを足す・抜く瞬間は向きが変わらないので、景色も板も跳ばない。幅が動いている間の向きは、
// 前のページまでの幅の和 × (一周 ÷ 幅の総和)。どのページも幅 1 で止まっているときは、今までどおり position * yawStep。

const PAGE_DRAG_RATIO = 0.6;
const EDGE_RESIST = 0.3;
const FLING = 0.5;
const OMEGA = 12;
const INSTANT_SWITCH = 0.25; // instant で、ページを切り替えるなぞりの長さ（ページ幅に対して）
const smooth = v => v * v * (3 - 2 * v);

/** 輪の上の距離（0〜n/2）。a・b は小数でもよい */
export function ringDistance(a, b, n) {
	const d = (((a - b) % n) + n) % n;
	return Math.min(d, n - d);
}

const mod = (v, n) => ((v % n) + n) % n;

export class Pager {
	constructor({ pageCount, pageYaw, initialPage = 0, instant = false, wrap = false, yawStep = 0 }) {
		this._n = pageCount;
		this._instant = instant;
		this._yaw = pageYaw;
		this._wrap = wrap;
		this._yawStep = yawStep;
		this._turn = yawStep * pageCount; // 一周の向き（輪のとき）
		this._slots = null; // ページごとの幅（間隔を動かしている間だけ。{ w, from, to, t, dur, onDone }）
		this._width = 1000;
		this._pos = wrap ? initialPage : Math.min(pageCount - 1, Math.max(0, initialPage));
		this._vel = 0;
		this._target = this._pos;
		this._dragging = false;
		this._startX = 0;
		this._startRaw = 0;
		this._lastX = 0;
	}

	setInstant(instant) {
		this._instant = instant;
		if (instant && !this._dragging) this._jump(this._target);
	}

	get position() { return this._pos; }
	get pageCount() { return this._n; }
	get dragging() { return this._dragging; }
	/** 回っている間（なぞっている・行き先へ寄っていく・ページの出入りで間隔が動く）。止まり切ったら false */
	get moving() { return this._dragging || !!this._slots || this._pos !== this._target || this._vel !== 0; }
	get target() { return this._target; }
	get contentPage() {
		if (this._wrap) return mod(Math.round(this._pos), this._n);
		return Math.min(this._n - 1, Math.max(0, Math.round(this._pos)));
	}
	/** 向かっているページの番号（wrap のときは余り） */
	get targetPage() { return this._wrap ? mod(Math.round(this._target), this._n) : this._target; }

	get yaw() {
		const p = this._pos;
		if (this._wrap) {
			if (!this._slots) return p * this._yawStep;
			const turns = Math.floor(p / this._n);
			const r = p - turns * this._n;
			const i = Math.min(this._n - 1, Math.floor(r));
			const a = this._slotYaw(i);
			return turns * this._turn + a + (this._slotYaw(i + 1) - a) * (r - i);
		}
		const last = this._n - 1;
		if (p <= 0) return this._yaw[0] + (this._yaw[1] - this._yaw[0]) * p;
		if (p >= last) return this._yaw[last] + (this._yaw[last] - this._yaw[last - 1]) * (p - last);
		const i = Math.floor(p);
		return this._yaw[i] + (this._yaw[i + 1] - this._yaw[i]) * (p - i);
	}

	setViewportWidth(px) {
		if (this._dragging) {
			// なぞっている途中なら、今の位置を起点にして跳ねないようにする。
			this._startRaw = this._rawAt(this._lastX);
			this._startX = this._lastX;
		}
		this._width = Math.max(1, px);
	}

	dragStart(x) {
		this._dragging = true;
		this._startX = x;
		this._lastX = x;
		this._startRaw = this._unband(this._pos);
		this._vel = 0;
	}

	dragMove(x) {
		if (!this._dragging) return;
		this._lastX = x;
		if (this._instant) return;
		this._pos = this._band(this._rawAt(x));
	}

	dragEnd(velocityPxPerMs) {
		if (!this._dragging) return;
		this._dragging = false;
		let target;
		if (this._instant) {
			const moved = this._rawAt(this._lastX) - this._startRaw;
			const page = Math.round(this._pos);
			if (Math.abs(velocityPxPerMs) > FLING) target = velocityPxPerMs < 0 ? page + 1 : page - 1;
			else target = Math.abs(moved) > INSTANT_SWITCH ? page + Math.sign(moved) : page;
			this._jump(target);
			return;
		}
		if (Math.abs(velocityPxPerMs) > FLING) target = velocityPxPerMs < 0 ? Math.floor(this._pos) + 1 : Math.ceil(this._pos) - 1;
		else target = Math.round(this._pos);
		this._target = this._clamp(target);
	}

	goTo(page) {
		this._dragging = false;
		let to = Math.round(page);
		// 輪では、page と余りが同じ整数のうち、今の位置に一番近いものへ（近い向きに回る）
		if (this._wrap) to += this._n * Math.round((this._pos - to) / this._n);
		if (this._instant) return this._jump(to);
		this._target = this._clamp(to);
	}

	/** 今向かっているページから delta ページ先へ（キーボード）。続けて押すと、同じ向きに進み続ける。輪でないときは端で止める */
	step(delta) {
		this._dragging = false;
		const to = Math.round(this._target) + delta;
		if (this._instant) return this._jump(to);
		this._target = this._clamp(to);
	}

	/** 輪を組み直す（ページを並べる画面で変えたとき）。その場で page に置き、動かさない（動いている間隔もそこで止める） */
	setRing(pageCount, yawStep, page) {
		this._n = Math.max(1, pageCount);
		this._yawStep = yawStep;
		this._turn = yawStep * this._n;
		this._slots = null;
		this._dragging = false;
		this._pos = this._target = page;
		this._vel = 0;
	}

	_jump(page) {
		this._target = this._clamp(Math.round(page));
		this._pos = this._target;
		this._vel = 0;
	}

	/** 輪のページの向き（0〜一周。焚き火の 0 番はいつも 0）。間隔を動かしている間は、幅に合わせて動く */
	yawOf(i) {
		if (!this._wrap) return this._yaw[Math.min(this._n - 1, Math.max(0, i))];
		const j = mod(i, this._n);
		return this._slots ? this._slotYaw(j) : j * this._yawStep;
	}

	/**
	 * 輪の k 番にページを 1 枚足す（臨時のページ）。幅は 0 から animateMs かけて広がる（0 ならその場で）。
	 * 足した瞬間は幅 0 なので向きは変わらない。今の位置と向かう先が k 番以降なら 1 つ先へずらす（同じページを見続ける）
	 */
	insertPage(k, { animateMs = 0 } = {}) {
		if (!this._wrap) return;
		this._ensureSlots();
		const dur = Math.max(0, animateMs);
		this._slots.splice(k, 0, { w: dur ? 0 : 1, from: 0, to: 1, t: 0, dur, onDone: null });
		const n0 = this._n;
		this._n += 1;
		this._remap(n0, r => (r >= k ? r + 1 : r));
		this._tidy();
	}

	/** 輪の k 番のページを抜く。幅を animateMs かけて 0 まで縮め、0 になったら輪から抜いて onDone を呼ぶ（0 ならその場で） */
	removePage(k, { animateMs = 0, onDone = null } = {}) {
		if (!this._wrap) return;
		this._ensureSlots();
		const s = this._slots[k];
		if (!s) return;
		Object.assign(s, { from: s.w, to: 0, t: 0, dur: Math.max(0, animateMs), onDone });
		this._stepSlots(0);
	}

	_ensureSlots() {
		if (!this._slots) this._slots = Array.from({ length: this._n }, () => ({ w: 1, from: 1, to: 1, t: 0, dur: 0, onDone: null }));
	}

	/** 0〜i 番の手前までの幅の和を、一周の向きに直す */
	_slotYaw(i) {
		let c = 0, total = 0;
		for (let k = 0; k < this._slots.length; k++) {
			if (k < i) c += this._slots[k].w;
			total += this._slots[k].w;
		}
		return total > 0 ? (this._turn * c) / total : 0;
	}

	/** ページの数が n0 から変わったとき、位置と向かう先（となぞりの起点）を、輪の周回を保ったまま余りだけ fn で移す */
	_remap(n0, fn) {
		const move = v => {
			const turns = Math.floor(v / n0);
			return turns * this._n + fn(v - turns * n0);
		};
		const before = this._pos;
		this._pos = move(this._pos);
		this._target = move(this._target);
		if (this._dragging) this._startRaw += this._pos - before;
	}

	/** 幅を進め、縮みきったページを抜く（右から抜くので番号はずれない）。抜けたページの onDone は、輪を整えてから呼ぶ */
	_stepSlots(dtMs) {
		const slots = this._slots;
		for (const s of slots) {
			if (s.w === s.to) continue;
			s.t = Math.min(s.dur, s.t + dtMs);
			s.w = s.dur > 0 ? s.from + (s.to - s.from) * smooth(s.t / s.dur) : s.to;
			if (s.t >= s.dur) s.w = s.to;
		}
		const done = [];
		for (let k = slots.length - 1; k >= 0; k--) {
			const s = slots[k];
			if (s.to !== 0 || s.w !== 0) continue;
			slots.splice(k, 1);
			const n0 = this._n;
			this._n = Math.max(1, n0 - 1);
			// 幅 0 のページの中（k〜k+1）は同じ向きなので、k に寄せる
			this._remap(n0, r => (r >= k + 1 ? r - 1 : Math.min(r, k)));
			if (s.onDone) done.push(s.onDone);
		}
		this._tidy();
		for (const f of done) f();
	}

	/** どのページも幅 1 で止まったら、幅を持つのをやめる（今までどおりの position * yawStep に戻る） */
	_tidy() {
		if (this._slots && this._slots.every(s => s.w === 1 && s.to === 1)) this._slots = null;
		this._yawStep = this._turn / this._n;
	}

	update(dtMs) {
		// 間隔はなぞっている間も動かす
		if (this._slots) this._stepSlots(dtMs);
		if (this._dragging) return;
		// 臨界減衰のバネを、刻み幅によらない厳密な式で進める（30fps でも 60fps でも同じ動きにする）。
		const t = dtMs / 1000;
		const e0 = this._pos - this._target;
		const c = this._vel + OMEGA * e0;
		const decay = Math.exp(-OMEGA * t);
		this._pos = this._target + (e0 + c * t) * decay;
		this._vel = (this._vel - OMEGA * c * t) * decay;
		if (Math.abs(this._target - this._pos) < 1e-4 && Math.abs(this._vel) < 1e-3) {
			this._pos = this._target;
			this._vel = 0;
		}
	}

	_rawAt(x) {
		return this._startRaw + (this._startX - x) / (this._width * PAGE_DRAG_RATIO);
	}

	_band(raw) {
		if (this._wrap) return raw; // 輪には端がない
		const last = this._n - 1;
		if (raw < 0) return raw * EDGE_RESIST;
		if (raw > last) return last + (raw - last) * EDGE_RESIST;
		return raw;
	}

	_unband(pos) {
		if (this._wrap) return pos;
		const last = this._n - 1;
		if (pos < 0) return pos / EDGE_RESIST;
		if (pos > last) return last + (pos - last) / EDGE_RESIST;
		return pos;
	}

	_clamp(page) {
		if (this._wrap) return page;
		return Math.min(this._n - 1, Math.max(0, page));
	}
}
