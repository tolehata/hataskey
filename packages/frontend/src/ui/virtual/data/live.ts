/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 開いている UI V と、設定の画面（settings/v-store.ts）をつなぐ口。virtual.vue が自分を置き、外れるときに null に戻す。
// 設定の画面は UI V を使っていない人も開くので、ここから three と景色（world.js）を読み込まない（world-types.ts は型だけ）。
import { shallowRef } from 'vue';
import { loadPrefs, savePrefs } from '../logic/prefs.js';
import { vStorage } from './prefs.js';
import type { Ref, ShallowRef } from 'vue';
import type { VPrefs, VQualityState, VSavedQuality } from '../world-types.js';

export type LiveV = {
	prefs: Readonly<VPrefs>;
	/** 今の画面を変えて保存する。メニューで変えたときと同じ処理 */
	apply(patch: Partial<VPrefs>): void;
	/** 今の画質。景色が始まるまでは null */
	quality: Readonly<Ref<VQualityState | null>>;
	/** null は推奨 */
	setQuality(value: VSavedQuality | null): void;
	/** 姿を表示しない */
	hidden: Ref<boolean>;
};

/** 開いている UI V。無ければ null */
export const liveV: ShallowRef<LiveV | null> = shallowRef(null);

/**
 * 保存されている値を読み直して、変えた分だけを重ねて書く。画面が持っている値をそのまま書くと、ほかのタブで変えた値を古い値で消してしまう。
 * 返した関数の before は、変える前の画面の値。保存できなかった分は、次に書くときにもう一度重ねる
 */
export function createPrefsWriter(): (before: Readonly<VPrefs>, patch: Partial<VPrefs>) => void {
	let unsaved: Partial<VPrefs> = {};
	return (before, patch) => {
		const saved = loadPrefs(vStorage) as VPrefs;
		const changed = { ...patch };
		// 時間は 2 つの値の組。止めていない間の時刻は、画面の古い値かもしれないので、変えていなければ保存されている物を残す
		if (patch.time != null && patch.time.mode !== 'fixed' && patch.time.hour === before.time.hour) {
			changed.time = { mode: patch.time.mode, hour: (unsaved.time ?? saved.time).hour };
		}
		unsaved = { ...unsaved, ...changed };
		const next = { ...saved, ...unsaved };
		savePrefs(vStorage, next);
		if (isSaved(next)) unsaved = {};
	};
}

/** savePrefs は失敗を知らせないので、読み直して比べる */
function isSaved(prefs: VPrefs): boolean {
	const saved = loadPrefs(vStorage) as VPrefs;
	return (Object.keys(saved) as (keyof VPrefs)[]).every(key => JSON.stringify(saved[key]) === JSON.stringify(prefs[key]));
}
