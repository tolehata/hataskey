/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告のつなぎ（設計 4.8。モック main.js 128〜136 行の lowSpecAtBoot、1702〜1718 行・1940〜1965 行の showLowSpec と
// 調べる板のボタン）。virtual.vue で 1 つだけ作る。窓（chrome/VLowSpecDialog.vue）は形と消える動きだけを持ち、
// いつ出すか・選んだあとどうするかはここが持つ。窓は Esc の積み重ねに入れない（モックでも Esc で閉じない。選ぶまで残る）。
// - 起動の前（askAtBoot）：前に警告を出した端末（logic/low-spec.js の loadLowSpec）なら、景色を組む前（world.start の前）に、
//   起動の画面のまま窓を出し、選ぶまで待つ。「このまま使う」で true（その回は見直しだけする。world.start の lowSpecRecheck）。
//   「ほかの UI に切り替える」は UI の選択画面を開き、進まない（切り替えたら読み込み直す）。切り替えずに選択画面を閉じたら、
//   もう一度窓を出す（起動の画面のまま、何もできなくならないように）。
// - 使っている間（景色の lowSpec）：モックの showLowSpec({ remember: true }) のとおり。景色と音は、lowSpec を出す前に景色が止めている
//   （world.js の showLowSpec）。ここは窓を出し、端末に覚え（saveLowSpec）、選んだら resumeAfterLowSpec で動かし直す。
//   「ほかの UI に切り替える」は、動かし直してから UI の選択画面を開く。その回で 1 度だけ出す（起動の前に出した回も出さない）。
//   出さないときも、景色は止まっているので、すぐ動かし直す。
// - 調べる板の「低スペックの警告」（debugShow）：景色の showLowSpec({ remember: false })。覚えず、何度でも出す。

import { shallowRef } from 'vue';
import { loadLowSpec, saveLowSpec } from '../logic/low-spec.js';
import type { ShallowRef } from 'vue';
import type { VStorage, VWorld } from '../world-types.js';

/** 窓で選んだもの。switch は「ほかの UI に切り替える」、stay は「このまま使う」 */
export type VLowSpecChoice = 'switch' | 'stay';

/** 出している窓。serial は出すたびに増える（部品の key に使う） */
export type VLowSpecEntry = { readonly serial: number };

export type VLowSpecFlow = {
	/** 出している窓（消える動きの間も残る。なければ null） */
	dialog: Readonly<ShallowRef<VLowSpecEntry | null>>;
	/** 起動の前：前に警告を出した端末なら窓を出し、「このまま使う」を選ぶまで待って true。出さなければ false */
	askAtBoot(): Promise<boolean>;
	/** 窓のボタンを押した（同じ窓で 2 度目は何もしない） */
	choose(c: VLowSpecChoice): void;
	/** その窓が消え終わった（あとから出した窓は外さない） */
	done(serial: number): void;
	/** 調べる板の「低スペックの警告」：覚えずに出す（景色を始める前は何もしない） */
	debugShow(): void;
	dispose(): void;
};

export function useLowSpecFlow(o: {
	world: Pick<VWorld, 'events' | 'internals' | 'resumeAfterLowSpec'>;
	/** 低スペックの覚えの置き場（vStorage） */
	storage: VStorage;
	/** UI の選択画面を開き、閉じたら解決する（open-ui-setup.ts） */
	openUiSetup(): Promise<void>;
}): VLowSpecFlow {
	const dialog = shallowRef<VLowSpecEntry | null>(null);
	let serial = 0;
	/** その回で警告を出したか（起動の前・使っている間。調べる板のものは数えない） */
	let warned = false;
	/** 調べる板から景色の showLowSpec を呼んでいる間（その間に届いた lowSpec は覚えない） */
	let fromDebug = false;
	/** 出している窓で選んだときの続き（選んだら外す） */
	let onChoose: ((c: VLowSpecChoice) => void) | null = null;
	let disposed = false;

	function show(next: (c: VLowSpecChoice) => void) {
		onChoose = next;
		dialog.value = { serial: ++serial };
	}

	function askAtBoot(): Promise<boolean> {
		if (!loadLowSpec(o.storage)) return Promise.resolve(false);
		warned = true;
		return new Promise(resolve => {
			const ask = () => show(c => {
				if (c === 'stay') {
					resolve(true);
					return;
				}
				// 切り替えたら読み込み直すので、閉じて戻ってくるのは切り替えなかったときだけ
				void o.openUiSetup().then(() => {
					if (!disposed) ask();
				});
			});
			ask();
		});
	}

	const off = o.world.events.on('lowSpec', () => {
		// 選んでもらうのを待っている窓があれば、そちらで動かし直す
		if (onChoose) return;
		const remember = !fromDebug;
		if (remember && warned) {
			o.world.resumeAfterLowSpec();
			return;
		}
		if (remember) {
			warned = true;
			saveLowSpec(o.storage);
		}
		show(c => {
			o.world.resumeAfterLowSpec();
			if (c === 'switch') void o.openUiSetup();
		});
	});

	function choose(c: VLowSpecChoice) {
		const next = onChoose;
		onChoose = null;
		next?.(c);
	}

	function done(n: number) {
		if (dialog.value?.serial === n) dialog.value = null;
	}

	function debugShow() {
		// 景色の中身（world.js の internals.showLowSpec）。景色が止まり、lowSpec をその場で出す
		const showLowSpec = o.world.internals?.showLowSpec;
		if (typeof showLowSpec !== 'function') return;
		fromDebug = true;
		try {
			(showLowSpec as (opts: { remember: boolean }) => void)({ remember: false });
		} finally {
			fromDebug = false;
		}
	}

	function dispose() {
		disposed = true;
		onChoose = null;
		off();
	}

	return { dialog, askAtBoot, choose, done, debugShow, dispose };
}
