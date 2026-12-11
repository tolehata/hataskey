/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告のつなぎ（設計 4.8。モック main.js 128〜136 行の lowSpecAtBoot、1702〜1718 行・1940〜1965 行の showLowSpec と
// 調べる板のボタン）。virtual.vue で 1 つだけ作る。窓（chrome/VLowSpecDialog.vue）は形と消える動きだけを持ち、
// いつ出すか・選んだあとどうするかはここが持つ。窓は Esc の積み重ねに入れない（モックでも Esc で閉じない。選ぶまで残る）。
// - 起動の前（recheckAtBoot）：窓は出さない（起動するたびに「非推奨」を出すと、使う人を減らしてしまうので）。前に警告を出した端末
//   （logic/low-spec.js の loadLowSpec）なら true を返し、景色は読み込んで猶予をおいてから見直す（world.start の lowSpecRecheck）。
//   まだ遅ければ、使っている間と同じく景色の lowSpec で窓を出す。
// - 使っている間（景色の lowSpec）：モックの showLowSpec({ remember: true }) のとおり。景色と音は、lowSpec を出す前に景色が止めている
//   （world.js の showLowSpec）。ここは窓を出し、端末に覚え（saveLowSpec）、選んだら resumeAfterLowSpec で動かし直す。
//   「ほかの UI に切り替える」は、動かし直してから UI の選択画面を開く。その回で 1 度だけ出す。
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
	/** 起動の前：前に警告を出した端末なら true（窓は出さず、景色が猶予のあとで見直す）。そうでなければ false */
	recheckAtBoot(): boolean;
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
	/** その回で警告を出したか（調べる板のものは数えない） */
	let warned = false;
	/** 調べる板から景色の showLowSpec を呼んでいる間（その間に届いた lowSpec は覚えない） */
	let fromDebug = false;
	/** 出している窓で選んだときの続き（選んだら外す） */
	let onChoose: ((c: VLowSpecChoice) => void) | null = null;

	function show(next: (c: VLowSpecChoice) => void) {
		onChoose = next;
		dialog.value = { serial: ++serial };
	}

	function recheckAtBoot(): boolean {
		return loadLowSpec(o.storage);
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
		onChoose = null;
		off();
	}

	return { dialog, recheckAtBoot, choose, done, debugShow, dispose };
}
