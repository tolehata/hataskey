/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から湧く投稿のタイムライン（ホーム・ローカル・ソーシャル・グローバル）と、焚き火を押して切り替える小さな選び板の状態。
// 名前と絵は Hataskey と同じ（locales の _timelines、frontend の utility/timeline-icons.ts）。three も DOM も使わない。
// 焚き火を押すたびに次のタイムラインへ進み、選び板が出る。板の上の札を押せば、そのタイムラインへじかに移れる。
// 選び板は 4.5 秒触れずにいると閉じる（ポインタを乗せている間・キーボードで中を選んでいる間は閉じない）。

export const CAPSULE_TIMELINES = Object.freeze([
	Object.freeze({ id: 'home', label: 'ホーム', icon: 'home', note: 'フォローしている人' }),
	Object.freeze({ id: 'local', label: 'ローカル', icon: 'planet', note: 'このサーバーのみんな' }),
	Object.freeze({ id: 'social', label: 'ソーシャル', icon: 'universe', note: 'ローカルとフォロー中の人' }),
	Object.freeze({ id: 'global', label: 'グローバル', icon: 'whirl', note: 'つながるサーバーのみんな' }),
]);
export const DEFAULT_CAPSULE_TL = 'local';

/**
 * 流れる間合い。minMs〜maxMs ごとに 1 件届き、カプセルは riseMs に 1 つまで立ちのぼる。
 * 1 つは 14 秒見えるので、火の上にはおよそ ローカル 7・ホーム 3〜4 つ。ソーシャルとグローバルは同時に出せる数（9）まで埋まる。
 * ホームは人が少なくゆっくり、グローバルはにぎやか。立ちのぼる間合いは 1.4 秒より詰めない（続けて出たカプセルが画面の上で重なる）
 */
export const CAPSULE_PACE = Object.freeze({
	home: Object.freeze({ minMs: 2400, maxMs: 6000, riseMs: 2200 }),
	local: Object.freeze({ minMs: 900, maxMs: 3200, riseMs: 1500 }),
	social: Object.freeze({ minMs: 700, maxMs: 2600, riseMs: 1400 }),
	global: Object.freeze({ minMs: 450, maxMs: 1500, riseMs: 1400 }),
});
/** 火の上に同時に出すカプセルの数の上限（多すぎると重なって読めない） */
export const CAPSULE_MAX_VISIBLE = 9;

const indexOf = id => CAPSULE_TIMELINES.findIndex(t => t.id === id);
export const isCapsuleTimeline = id => indexOf(id) >= 0;

/** そのタイムライン。知らない名前ならローカル */
export function capsuleTimeline(id) {
	return CAPSULE_TIMELINES[indexOf(id)] ?? CAPSULE_TIMELINES[indexOf(DEFAULT_CAPSULE_TL)];
}

/** 焚き火を押したときの次のタイムライン（最後の次は最初へ）。知らない名前ならローカルから */
export function nextCapsuleTimeline(id) {
	const i = indexOf(id);
	if (i < 0) return DEFAULT_CAPSULE_TL;
	return CAPSULE_TIMELINES[(i + 1) % CAPSULE_TIMELINES.length].id;
}

const IDLE_MS = 4500;

/** 選び板の状態 */
export function createFirePicker({ current = DEFAULT_CAPSULE_TL, idleMs = IDLE_MS } = {}) {
	let cur = capsuleTimeline(current).id;
	let open = false;
	let idle = 0;
	return {
		get open() { return open; },
		get current() { return cur; },
		/** 焚き火を押した：次へ進めて、板を出す（押し直すたびに数え直す） */
		tapFire() {
			cur = nextCapsuleTimeline(cur);
			open = true;
			idle = 0;
			return { changed: true, current: cur };
		},
		/** 板の札を押した。同じものや知らないものなら変えない */
		choose(id) {
			idle = 0;
			if (!isCapsuleTimeline(id) || id === cur) return false;
			cur = id;
			return true;
		},
		close() { open = false; },
		/** @returns {boolean} このコマで閉じたら true */
		update(dtMs, { hover = false } = {}) {
			if (!open) return false;
			if (hover) { idle = 0; return false; }
			idle += dtMs;
			if (idle < idleMs) return false;
			open = false;
			return true;
		},
	};
}

const TIP_KEY = 'campfire-mock:fire-tip';

/** 「焚き火を押すと切り替えられます」の案内を、この端末でもう見たか */
export function loadFireTipSeen(storage) {
	try {
		return storage.getItem(TIP_KEY) === 'seen';
	} catch {
		return false;
	}
}

export function saveFireTipSeen(storage) {
	try {
		storage.setItem(TIP_KEY, 'seen');
	} catch {
		// 残せない環境では、この画面の中だけで覚える
	}
}

// 「焚き火を押すたびに、次のタイムラインへ」の小さな吹き出し。選び板に常に書いておかず、板が出たときにさりげなく出す。
// 板を出すたびに、はじめの 3 回まで。板が出ている間にもう一度焚き火を押したら（使い方がわかったので）、もう出さない
export const FIRE_HINT_MAX = 3;

/** @param {{ shown?: number, learned?: boolean }} [state] */
export function createFireHint({ shown = 0, learned = false } = {}) {
	return {
		/** 板を出したとき。吹き出しを出すなら true */
		onOpen() {
			if (learned || shown >= FIRE_HINT_MAX) return false;
			shown++;
			return true;
		},
		/** 板が出ている間に、もう一度焚き火を押したとき */
		onRetap() { learned = true; },
		get state() { return { shown, learned }; },
	};
}

const HINT_KEY = 'campfire-mock:fire-hint';

export function loadFireHint(storage) {
	try {
		const v = JSON.parse(storage.getItem(HINT_KEY) ?? 'null');
		if (v && Number.isInteger(v.shown) && v.shown >= 0 && typeof v.learned === 'boolean') return { shown: v.shown, learned: v.learned };
	} catch {
		// 読めないときは、はじめから
	}
	return { shown: 0, learned: false };
}

export function saveFireHint(storage, { shown, learned }) {
	try {
		storage.setItem(HINT_KEY, JSON.stringify({ shown, learned }));
	} catch {
		// 残せない環境では、この画面の中だけで覚える
	}
}
