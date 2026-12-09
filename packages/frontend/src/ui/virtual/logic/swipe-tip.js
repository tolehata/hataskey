/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 焚き火のページの「左右にスワイプして行き来できます」の案内を、いつ出すか。
// 焚き火のページに止まり、ほかの案内（お知らせのダイアログなど）がない状態が少し続いたら、一度だけ出す。
// 出す前に自分でページを動かした人は、もう知っているので出さない。閉じたら、この端末ではもう出さない。

export const SWIPE_TIP_DELAY_MS = 2500;
const KEY = 'campfire-mock:swipe-tip';

/**
 * @param {{ seen?: boolean, delayMs?: number }} [opts]
 */
export function createSwipeTipGate({ seen = false, delayMs = SWIPE_TIP_DELAY_MS } = {}) {
	/** @type {'waiting' | 'showing' | 'done'} */
	let state = seen ? 'done' : 'waiting';
	let waited = 0;
	return {
		get state() {
			return state;
		},
		/**
		 * 1 コマごとに呼ぶ。onFire は焚き火のページにいる度合い（1 で正面に止まっている）、blocked はほかの案内が出ているか。
		 * @returns {boolean} 今、案内を出すとき true（一度だけ）
		 */
		update(dtMs, { onFire, blocked }) {
			if (state !== 'waiting') return false;
			if (onFire < 0.98 || blocked) {
				waited = 0;
				return false;
			}
			waited += dtMs;
			if (waited < delayMs) return false;
			state = 'showing';
			return true;
		},
		/**
		 * ページを動かした・閉じたとき。もう出さない。
		 * @returns {'waiting' | 'showing' | 'done'} それまでの状態
		 */
		done() {
			const was = state;
			state = 'done';
			return was;
		},
	};
}

/** この端末で、もう案内を見たか */
export function loadSwipeTipSeen(storage) {
	try {
		return storage.getItem(KEY) === 'seen';
	} catch {
		return false;
	}
}

/** 案内を見たことを、この端末に残す */
export function saveSwipeTipSeen(storage) {
	try {
		storage.setItem(KEY, 'seen');
	} catch {
		// 残せない環境では、この画面の中だけで覚える
	}
}
