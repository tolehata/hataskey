/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色（world.js）から Vue へ出す知らせの入れ物。景色は Vue を呼ばず、ここに知らせを出すだけにする。
// 受け手の 1 つが投げても、ほかの受け手には届ける（景色の毎コマの描画を止めない）。

import type { VEmitter } from './world-types.js';

export function createEmitter<E>(): VEmitter<E> {
	const listeners = new Map<keyof E, Set<(p: never) => void>>();
	return {
		on(k, fn) {
			let set = listeners.get(k);
			if (!set) {
				set = new Set();
				listeners.set(k, set);
			}
			const f = fn as (p: never) => void;
			set.add(f);
			return () => {
				listeners.get(k)?.delete(f);
			};
		},
		emit(k, p) {
			const set = listeners.get(k);
			if (!set || set.size === 0) return;
			// 呼んでいる途中で外す・足す受け手があっても、今の顔ぶれに一度ずつ届ける
			for (const fn of [...set]) {
				if (!set.has(fn)) continue;
				try {
					(fn as (p: E[typeof k]) => void)(p);
				} catch (err) {
					console.error(err);
				}
			}
		},
		clear() {
			listeners.clear();
		},
	};
}
