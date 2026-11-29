/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey fork(2026-11-29 利用者の報告): iPhone でキーボードが出ている間、投稿フォームのダイアログの
// スクロールできない所（ボタンの帯・プレビュー欄・絵文字の候補の帯など）をなぞると、Safari が文書ごと
// キーボードの高さ分ずらし、フォームが上下に粗ぶる。
// 2026-11-29 利用者の指示で Android（Chrome）でも同じく止める（ソフトウェアキーボードを使う端末すべて）。
// ダイアログは画面いっぱいの position: fixed で中身が収まっているため、なぞりが文書へ抜ける。
// その抜けだけを止める：なぞった所から上へたどって、その向きにスクロールできる要素が1つも無いときに
// touchmove を preventDefault する。スクロールできる要素（候補の一覧・はみ出した入力欄など）はそのまま動く。
// 入力欄（textarea・input・contenteditable）の上では止めない（文字の選択・カーソル移動の指の動きを壊さない）。

import { usesSoftKeyboard } from './soft-keyboard-device.js';
import type { SoftKeyboardDevice } from './soft-keyboard-device.js';

const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
/** はみ出しの誤差（px） */
const SLACK = 1;

type Axis = 'x' | 'y';

function canScroll(el: Element, axis: Axis, delta: number): boolean {
	const style = window.getComputedStyle(el);
	const overflow = axis === 'y' ? style.overflowY : style.overflowX;
	if (overflow !== 'auto' && overflow !== 'scroll') return false;
	const size = axis === 'y' ? el.clientHeight : el.clientWidth;
	const full = axis === 'y' ? el.scrollHeight : el.scrollWidth;
	if (full - size <= SLACK) return false;
	const pos = axis === 'y' ? el.scrollTop : el.scrollLeft;
	// 指を下（右）へ動かす＝中身を上（左）へ戻す
	return delta > 0 ? pos > SLACK : pos + size < full - SLACK;
}

/** このなぞりを、どこかの要素がスクロールとして受け止められるか（受け止めないなら文書へ抜ける） */
export function gestureHasScroller(target: EventTarget | null, axis: Axis, delta: number): boolean {
	for (let el = target instanceof Element ? target : null; el != null; el = el.parentElement) {
		if (el.matches(EDITABLE)) return true;
		if (el === window.document.documentElement || el === window.document.body) return false;
		if (canScroll(el, axis, delta)) return true;
	}
	return false;
}

/** 付けている間だけ、iPhone・Android でなぞりが文書へ抜けるのを止める。外すための関数を返す */
export function attachKeyboardPanGuard(device: SoftKeyboardDevice = navigator): () => void {
	if (!usesSoftKeyboard(device)) return () => {};
	const doc = window.document;
	let last: { x: number; y: number } | null = null;

	function onTouchStart(ev: TouchEvent) {
		// 2本指（拡大）は触らない
		last = ev.touches.length === 1 ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null;
	}

	function onTouchMove(ev: TouchEvent) {
		if (last == null || ev.touches.length !== 1 || !ev.cancelable) return;
		const touch = ev.touches[0];
		const dx = touch.clientX - last.x;
		const dy = touch.clientY - last.y;
		last = { x: touch.clientX, y: touch.clientY };
		if (dx === 0 && dy === 0) return;
		const axis: Axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
		if (gestureHasScroller(ev.target, axis, axis === 'y' ? dy : dx)) return;
		ev.preventDefault();
	}

	function onTouchEnd(ev: TouchEvent) {
		if (ev.touches.length === 0) last = null;
	}

	doc.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
	doc.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
	doc.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
	doc.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });
	return () => {
		doc.removeEventListener('touchstart', onTouchStart, { capture: true });
		doc.removeEventListener('touchmove', onTouchMove, { capture: true });
		doc.removeEventListener('touchend', onTouchEnd, { capture: true });
		doc.removeEventListener('touchcancel', onTouchEnd, { capture: true });
	};
}
