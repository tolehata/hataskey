/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 噴き出す投稿の選別・待ちの列・挨拶の判定。three も DOM も使わない。

/** 焚き火から出してよい投稿か。リノートだけの投稿・返信・ミュートの言葉を含む投稿・ミュートしている人の投稿は出さない。 */
export function isEligible(note, mutedWords, mutedUserIds = []) {
	if (note.renoteId != null && !note.text) return false;
	if (note.replyId != null) return false;
	if (mutedUserIds.includes(note.user?.id ?? note.user?.username)) return false;
	const text = `${note.text ?? ''} ${note.cw ?? ''}`;
	return !mutedWords.some(w => w && text.includes(w));
}

// 本体の weather-effect-detector.ts の挨拶の判定と同じ言葉。
const MORNING = /おはよう|お早う|good morning|ohayou/gi;
const NIGHT = /いい夜|良い夜|おやすみ|お休み|安らかな夜|oyasumi|good night|goodnight/gi;

function lastIndex(text, regex) {
	let last = -1;
	for (const m of text.matchAll(regex)) last = m.index;
	return last;
}

/** 朝・夜の挨拶を含むか。両方あるときは、あとに出てきたほう。 */
export function detectGreeting(text) {
	if (!text) return null;
	const m = lastIndex(text, MORNING);
	const n = lastIndex(text, NIGHT);
	if (m < 0 && n < 0) return null;
	return n > m ? 'night' : 'morning';
}

/** 待ちの列。あふれたら古いものから捨て、3秒に1つ・同時に6つまで出す。
 * 自分の投稿（pushOwn）は列の先頭に入り、間隔も数の上限も待たずにすぐ上がる。ほかの投稿にあふれて捨てられることもない。 */
export class CapsuleQueue {
	constructor({ minIntervalMs = 3000, maxQueue = 20, maxVisible = 6 } = {}) {
		this._min = minIntervalMs;
		this._maxQueue = maxQueue;
		this._maxVisible = maxVisible;
		this._items = [];
		this._own = [];
		this._last = -Infinity;
	}

	get size() { return this._items.length + this._own.length; }

	/** カプセルが立ちのぼる間合い（タイムラインのにぎやかさで変える） */
	get minIntervalMs() { return this._min; }
	set minIntervalMs(v) { this._min = v; }

	/** タイムラインを切り替えたとき：待っている投稿を捨てる（自分の投稿は残す） */
	clear() {
		this._items = [];
	}

	/** 次の 1 件は、間合いを待たずに立ちのぼってよい（切り替えた手応えをすぐ見せる） */
	allowNow() {
		this._last = -Infinity;
	}

	pushOwn(note) {
		this._own.push(note);
	}

	push(note) {
		this._items.push(note);
		while (this._items.length > this._maxQueue) this._items.shift();
	}

	next(nowMs, visibleCount) {
		if (this._own.length) {
			this._last = nowMs;
			return this._own.shift();
		}
		if (this._items.length === 0) return null;
		if (visibleCount >= this._maxVisible) return null;
		if (nowMs - this._last < this._min) return null;
		this._last = nowMs;
		return this._items.shift();
	}
}
