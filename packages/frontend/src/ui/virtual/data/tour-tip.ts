/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref } from 'vue';
import type { VStorage } from '../world-types.js';

const KEY = 'campfire-mock:tour-tip';
const DELAY_MS = 2200;
const SHOW_MS = 8500;

function seen(storage: VStorage) {
	try {
		return storage.getItem(KEY) === 'seen';
	} catch {
		return false;
	}
}

// 描画中の時間だけを数え、案内が出る前に自分で双眼鏡を使った人には出さない。
export function useTourTip(storage: VStorage) {
	const pending = ref(!seen(storage));
	const open = ref(false);
	let elapsed = 0;

	function remember() {
		try {
			storage.setItem(KEY, 'seen');
		} catch {
			// この画面では繰り返さない。
		}
	}

	function finish() {
		if (!pending.value) return;
		if (!open.value) remember();
		open.value = false;
		pending.value = false;
	}

	function update(dt: number, ready: boolean) {
		if (!pending.value) return;
		if (!ready) {
			elapsed = 0;
			if (open.value) finish();
			return;
		}
		elapsed += dt;
		if (open.value) {
			if (elapsed >= SHOW_MS) finish();
		} else if (elapsed >= DELAY_MS) {
			// 待っている間に別のタブで表示済みになった場合も、二重に出さない。
			if (seen(storage)) {
				pending.value = false;
				return;
			}
			elapsed = 0;
			open.value = true;
			remember();
		}
	}

	return { pending, open, update, finish };
}
