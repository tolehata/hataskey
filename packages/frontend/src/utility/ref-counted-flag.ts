/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 取っている間だけ立つ「札」の参照カウント。取得した解除関数を呼ぶと必ず元へ戻る（二重解除しても安全）。

import { shallowRef } from 'vue';
import type { ShallowRef } from 'vue';

export function createRefCountedFlag(name: string): {
	active: ShallowRef<boolean>;
	acquire(): () => void;
	isActive(): boolean;
	reset(): void;
} {
	const tokens = new Set<symbol>();
	const active = shallowRef(false);

	function sync(): void {
		active.value = tokens.size > 0;
	}

	return {
		active,
		acquire() {
			const token = Symbol(name);
			tokens.add(token);
			sync();
			let released = false;
			return () => {
				if (released) return;
				released = true;
				tokens.delete(token);
				sync();
			};
		},
		isActive: () => tokens.size > 0,
		reset() {
			tokens.clear();
			sync();
		},
	};
}
