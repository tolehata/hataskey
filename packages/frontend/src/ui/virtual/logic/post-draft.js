/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿欄の書きかけ。ページを移って投稿欄が閉じても、書いた字は捨てずに、次に開いたときに戻す
// （本物の MkPostForm も書きかけを取っておく）。返信の書きかけは、同じノートへの返信を開いたときだけ戻す。

/** @typedef {{ text: string, cw: string | null, replyId: string | null }} Draft */

export function createDraftKeeper() {
	/** @type {Draft | null} */
	let kept = null;
	const blank = d => !d.text.trim() && !(d.cw ?? '').trim();
	return {
		/** 閉じるときに呼ぶ。空なら何もしない（ほかのノートへの返信の書きかけが待っていたら、そのまま残す） */
		keep(d) {
			if (d && !blank(d)) kept = d;
		},
		/**
		 * 開くときに呼ぶ。取っておいた書きかけが同じ宛先なら返して手放す。違う宛先なら返さず、そのまま取っておく。
		 * @param {string | null} replyId
		 * @returns {Draft | null}
		 */
		take(replyId) {
			if (!kept || kept.replyId !== replyId) return null;
			const d = kept;
			kept = null;
			return d;
		},
		/** 送ったとき */
		clear() {
			kept = null;
		},
	};
}
