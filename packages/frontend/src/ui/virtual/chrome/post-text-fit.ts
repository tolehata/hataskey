/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿欄（下の入力バー VInputBar と、ほかのページで浮かぶ VPostForm）の本文の欄を、書いた字の高さに合わせて伸び縮みさせる。
// 本物の投稿欄（MkPostForm）の本文の欄は高さが決まっていて（min-height の 140px・細い幅では 120px）、行が増えても伸びない。
// UI V では min-height を 1 行分にして（それぞれの部品の CSS）、2 行目から 1 行ごとに伸ばす。
// 上限は「投稿欄の全体が画面に収まる高さ」。それより長い字は本文の欄の中で送るので、頭の段（送る）と下の段（道具）はいつも見える。

/** 画面のキーボードが出ている間に、見えている高さから空けておく余白 */
export const VIEW_MARGIN = 24;
/** 画面に収めるために縮めるときも、これより低くはしない（4 行分） */
export const MIN_ROOM = 96;

/** いま見えている高さ（画面のキーボードの分を除く。指で広げて見ているときの倍率は戻す） */
export function visibleHeight(): number {
	const v = window.visualViewport;
	return v ? v.height * v.scale : window.innerHeight;
}

/**
 * text を中身の高さに合わせる。scroller は投稿欄の全体を包む、高さの上限（max-height）を持つ箱。
 * 箱に収まらない分・見えている高さを超える分は本文の欄を縮める（字がそれより短くない限り、MIN_ROOM より低くはしない）
 */
export function fitPostText(text: HTMLTextAreaElement, scroller: HTMLElement, viewHeight = visibleHeight()): void {
	// 測る間に高さを戻すと送りの位置が動くので、控えて戻す
	const textTop = text.scrollTop, boxTop = scroller.scrollTop;
	// 行が減ったときに縮められるよう、前の高さを外してから測る（auto は欄の既定の 2 行分より低くならない）
	text.style.height = '0px';
	const full = text.scrollHeight + text.offsetHeight - text.clientHeight;
	text.style.height = `${full}px`;
	const over = Math.max(scroller.scrollHeight - scroller.clientHeight, scroller.scrollHeight - (viewHeight - VIEW_MARGIN));
	if (over > 0) text.style.height = `${Math.max(Math.min(full, MIN_ROOM), full - over)}px`;
	text.scrollTop = textTop;
	scroller.scrollTop = boxTop;
}
