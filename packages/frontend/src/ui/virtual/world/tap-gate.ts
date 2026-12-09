/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 景色の物（焚き火・人・カモメ・マスコット・ハタキュ）の押しを止めるかの窓口。
 * 投稿欄や入力欄、カードや板を閉じるための押しは、その下の物を動かさない。
 * 決めるのは押した瞬間（chrome-hide の pressCloses）で、world の pointerup は、ここで読むだけ。
 */
export type TapGate = {
	/** 止めるか（押した瞬間に決まった値を返す関数。null で外す） */
	set(fn: (() => boolean) | null): void;
	/** この押しで物を動かさないか。関数が投げたら止めない */
	closes(): boolean;
};

export function createTapGate(): TapGate {
	let fn: (() => boolean) | null = null;
	return {
		set(next) {
			fn = next;
		},
		closes() {
			if (!fn) return false;
			try {
				return fn() === true;
			} catch {
				return false;
			}
		},
	};
}
