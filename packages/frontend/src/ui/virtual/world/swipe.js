/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページ送りの入力。画面のどこでも、横向きの動き（|dx| > 8 かつ |dx| > |dy| × 1.4）だけをページ送りにする。
// 入力欄・カード・パネルの上（data-swipe-ignore）では受けない。キーボードの ← →、下のページの点でも移る。
// blocked() が true の間（階を移る間。起動の扉も）は、なぞりを受けない。なぞっている途中で true になったら、そこで終える
// （起動の画面には移動のときの幕がないので、ここで止める。扉の奥でページが回らないように）。

import { pointerDownAction } from '../logic/gesture.js';
import { pagingStep } from '../logic/keys.js';

const IGNORE = 'input, textarea, select, [data-swipe-ignore], .note-card, .person-card, .nc-picker, .ann-dialog, .cap.open, .lc-cap.open, .add-scrim, .sm-scrim';
// ← → を受けない場所：打っている欄と、ダイアログ・メニュー・パネルの中（そこでの矢印は、その中の操作に使う）
const KEY_IGNORE = 'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], .note-card, .person-card, .cap.open, .lc-cap.open, .add-sheet';

/** 画面に出ているモーダル（ページを並べる・お知らせのダイアログ）があるか。開いている間は、後ろの輪を回さない */
function modalOpen() {
	for (const d of document.querySelectorAll('[aria-modal="true"]')) if (d.getClientRects().length) return true;
	return false;
}

/**
 * @param {{ pager: any, onPage?: (page: number) => void, blocked?: () => boolean }} opts
 */
export function attachSwipe({ pager, onPage, blocked = () => false }) {
	let start = null;
	let horizontal = false;
	let samples = [];

	addEventListener('pointerdown', e => {
		if (blocked()) return;
		if (e.button !== 0 || (e.composedPath?.()[0] ?? e.target).closest?.(IGNORE)) return;
		// なぞっている途中に別の指が触れても、最初の指のなぞりを続ける
		const act = pointerDownAction(start, e.pointerId);
		if (act === 'ignore') return;
		if (act === 'restart' && horizontal) { pager.dragEnd(0); onPage?.(pager.targetPage); }
		start = { x: e.clientX, y: e.clientY, id: e.pointerId };
		horizontal = false;
		samples = [{ x: e.clientX, t: e.timeStamp }];
	});
	addEventListener('pointermove', e => {
		if (!start || e.pointerId !== start.id) return;
		// なぞっている途中で移動が始まった：勢いを付けずに終え（いちばん近いページに落ち着く）、あとは動かさない
		if (blocked()) {
			if (horizontal) {
				pager.dragEnd(0);
				onPage?.(pager.targetPage);
			}
			start = null;
			horizontal = false;
			return;
		}
		const dx = e.clientX - start.x;
		const dy = e.clientY - start.y;
		if (!horizontal) {
			if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.4) {
				horizontal = true;
				pager.dragStart(start.x);
			} else if (Math.abs(dy) > 12) {
				start = null;
				return;
			} else return;
		}
		pager.dragMove(e.clientX);
		samples.push({ x: e.clientX, t: e.timeStamp });
		if (samples.length > 6) samples.shift();
	});
	const end = e => {
		if (!start || e.pointerId !== start.id) return;
		if (horizontal) {
			const a = samples[0];
			const b = samples[samples.length - 1];
			const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
			pager.dragEnd(v);
			onPage?.(pager.targetPage);
		}
		start = null;
		horizontal = false;
	};
	addEventListener('pointerup', end);
	addEventListener('pointercancel', end);
	addEventListener('keydown', e => {
		// 写しのページ（Shadow DOM）の中の欄で打っているときも、← → でページを送らない（composedPath で中の要素を見る）
		const at = e.composedPath?.()[0] ?? e.target;
		const step = pagingStep(e, { blocked: !!at.closest?.(KEY_IGNORE) || modalOpen() });
		if (!step) return;
		// 続けて押すと、同じ向きに進み続ける（一周の並びでは、つなぎ目もそのまま越える）
		pager.step(step);
		onPage?.(pager.targetPage);
	});
	return {
		/** なぞっている途中か（押した場所の判定に使う） */
		get swiping() { return horizontal; },
	};
}

/**
 * 下のページの点。icons に点の番号と Tabler のアイコンの名前を渡すと、その点は丸ではなくアイコンになる（焚き火のページなど）。
 * ページの輪を組み直したら setPages で点を作り直す。点が 1 つ以下なら隠す。
 * @param {HTMLElement} layer
 * @param {string[]} names
 * @param {(index: number) => void} onPick
 * @param {{ icons?: Record<number, string>, onLongPress?: () => void }} [opts]
 * onLongPress：点を 500ms 押し続けて 8px 以上動かなければ呼ぶ（ページを並べる画面を開く）。そのあとの click は捨てる
 */
export function createPageDots(layer, names, onPick, { icons = {}, onLongPress } = {}) {
	const nav = document.createElement('nav');
	nav.className = 'page-dots';
	nav.setAttribute('aria-label', 'ページ');
	let dots = [];
	let current = -1;
	// 長押し：押した場所から 8px 動くか、離すか、500ms たつまで見る。たったら、続く click を 1 回だけ捨てる
	let hold = null;
	let swallow = false;
	if (onLongPress) {
		const stop = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
		nav.addEventListener('pointerdown', e => {
			if (e.button !== 0 || !e.target.closest('.page-dot')) return;
			stop();
			swallow = false;
			hold = { x: e.clientX, y: e.clientY, id: e.pointerId, timer: setTimeout(() => { hold = null; swallow = true; onLongPress(); }, 500) };
		});
		nav.addEventListener('pointermove', e => { if (hold && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) >= 8) stop(); });
		for (const t of ['pointerup', 'pointercancel', 'pointerleave']) nav.addEventListener(t, stop);
		// 長押しのあとの click（離したときに来る）を捨てる。タッチの長押しで出る右クリックのメニューも出さない
		nav.addEventListener('click', e => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
		nav.addEventListener('contextmenu', e => { if (e.target.closest('.page-dot')) e.preventDefault(); });
	}
	function build(list, iconMap) {
		dots = list.map((name, i) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = iconMap[i] ? 'page-dot icon' : 'page-dot';
			b.setAttribute('aria-label', name);
			if (iconMap[i]) {
				const ic = document.createElement('i');
				ic.className = `ti ti-${iconMap[i]}`;
				ic.setAttribute('aria-hidden', 'true');
				b.appendChild(ic);
			}
			b.title = name;
			b.addEventListener('click', () => onPick(i));
			return b;
		});
		nav.replaceChildren(...dots);
		nav.hidden = list.length < 2;
	}
	build(names, icons);
	layer.appendChild(nav);
	const api = {
		el: nav,
		set(index) {
			current = index;
			dots.forEach((d, i) => {
				d.classList.toggle('on', i === index);
				d.setAttribute('aria-current', i === index ? 'page' : 'false');
			});
		},
		/** 点を作り直す（名前だけ変わるときも。フォーカスのあった点は、同じ番号の点へ移す） */
		setPages(list, iconMap = {}) {
			const focused = dots.indexOf(document.activeElement);
			build(list, iconMap);
			if (focused >= 0) dots[Math.min(focused, dots.length - 1)]?.focus();
			api.set(current);
		},
	};
	return api;
}
