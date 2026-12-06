/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Esc で閉じる順（最後の読み手の I4）。three も DOM も使わない。
// 板（通知・メニュー）・人の一覧・＋の選び板は、それぞれ中にフォーカスがあれば自分で Esc を受ける。
// フォーカスが外（本文・開いたボタン）にあるときは、窓の Esc がここへ来て、いちばん新しく開いたものを閉じる。
// 外の入力欄で打った Esc は、その欄のもの（ここでは閉じない）。

export function createEscStack() {
	const items = []; // 開いた順。{ id, close }
	const remove = id => {
		const i = items.findIndex(x => x.id === id);
		if (i >= 0) items.splice(i, 1);
	};
	return {
		/** 開いた（同じ id がすでにあれば、いちばん上へ移す）。close は Esc で呼ぶ（閉じたら close(id) を呼んでもらう） */
		open(id, close) {
			remove(id);
			items.push({ id, close });
		},
		/** 閉じた（Esc 以外で閉じたときも） */
		close(id) {
			remove(id);
		},
		/** 窓の Esc。閉じるものがあって呼んだら true */
		handle({ editable = false } = {}) {
			if (editable || items.length === 0) return false;
			items[items.length - 1].close();
			return true;
		},
		get size() { return items.length; },
	};
}
