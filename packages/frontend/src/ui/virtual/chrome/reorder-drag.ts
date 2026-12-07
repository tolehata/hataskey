/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 並べ替えのドラッグ（モック ui/reorder-kit.js の startDrag の写し。値・決め方はモックのまま）。
// お気に入りの「表示を選ぶ」（VFavoritesPage）と、ページを並べる画面（Task 29）が使う。
// 帯と点線の枠の見た目は _v-reorder.scss。

export type StartDragOptions = {
	/** 端に寄せたときに送る入れ物 */
	scroller: HTMLElement;
	/** 枠の並び（子が枠） */
	rows: HTMLElement;
	/** つかんだ枠 */
	slot: HTMLElement;
	/** つかんだ枠の番号 */
	from: number;
	/** 帯で受けた pointerdown（currentTarget が帯） */
	event: PointerEvent;
	onDrop(from: number, to: number): void;
	/** これより前（動かせない先頭の枠など）へは入らない */
	min?: number;
};

/**
 * ドラッグ：帯をつかむと枠ごと指に付いて動き、指がほかの枠の真ん中を越えたら、そこへ入る。離したら onDrop(from, to)。
 * （枠はカードの高さで背が高いので、枠の真ん中ではなく指の位置で決める。帯を 1 枚目の上まで運べば 1 枚目になる）
 * 枠の高さは枠ごとに違うので、ほかの枠はつかんだ枠の高さ分だけ譲る。端に寄せると、scroller が送られる。
 * 板は 3D の中で縮んで見えることがあるので、画面の上の動きを枠の中の長さに直す割合を、つかんだときに測る。
 * min より前（動かせない先頭の枠など）へは入らない。
 */
export function startDrag({ scroller, rows: rowsEl, slot: root, from, event: down, onDrop, min = 0 }: StartDragOptions): void {
	if (down.button !== 0 || (down.target as Element | null)?.closest('button')) return;
	const rows = [...rowsEl.children] as HTMLElement[];
	if (from < 0 || rows[from] !== root) return;
	down.preventDefault();
	down.stopPropagation();
	const handle = down.currentTarget as HTMLElement;
	try {
		handle.setPointerCapture(down.pointerId);
	} catch { /* 指の番号が取れない環境では、捕まえずに動かす */ }
	const rects = rows.map(r => r.getBoundingClientRect());
	const centers = rects.map(b => b.top + b.height / 2);
	const t0 = rects[from].top;
	root.style.transform = 'translateY(100px)';
	const ratio = (root.getBoundingClientRect().top - t0) / 100 || 1;
	root.style.transform = '';
	const gap = rows.length > 1 ? (from + 1 < rows.length ? rects[from + 1].top - rects[from].bottom : rects[from].top - rects[from - 1].bottom) : 0;
	const span = (rects[from].height + gap) / ratio; // ほかの枠が譲る長さ（枠の中の長さ）
	const scroll0 = scroller.scrollTop;
	const host = scroller.getBoundingClientRect();
	// 送る入れ物の中の 1px が画面の上で何 px か（送りの量を画面の上の長さに直す）
	const hostRatio = scroller.offsetHeight ? host.height / scroller.offsetHeight : 1;
	let lastY = down.clientY;
	const startY = down.clientY;
	let to = from;
	let raf = 0;
	root.dataset.dragging = '';
	const layoutAt = () => {
		const scrolled = (scroller.scrollTop - scroll0) * hostRatio; // 送った分（画面の上の長さ）
		const dyScreen = lastY - startY + scrolled;
		root.style.transform = `translateY(${dyScreen / ratio}px)`;
		const mid = startY + dyScreen; // 指の位置（つかんだときの並びの上で）
		to = from;
		for (let i = from + 1; i < rows.length; i++) if (mid > centers[i]) to = i;
		for (let i = from - 1; i >= min; i--) if (mid < centers[i]) to = i;
		rows.forEach((r, i) => {
			if (r === root) return;
			const shift = from < to && i > from && i <= to ? -span : from > to && i >= to && i < from ? span : 0;
			r.style.transform = shift ? `translateY(${shift}px)` : '';
		});
	};
	const autoScroll = () => {
		raf = 0;
		const edge = 36 * hostRatio;
		const v = lastY < host.top + edge ? -1 : lastY > host.bottom - edge ? 1 : 0;
		if (!v) return;
		const before = scroller.scrollTop;
		scroller.scrollTop += v * 9;
		if (scroller.scrollTop !== before) layoutAt();
		raf = requestAnimationFrame(autoScroll);
	};
	const move = (ev: PointerEvent) => {
		lastY = ev.clientY;
		layoutAt();
		if (!raf) raf = requestAnimationFrame(autoScroll);
	};
	const end = () => {
		handle.removeEventListener('pointermove', move);
		handle.removeEventListener('pointerup', end);
		handle.removeEventListener('pointercancel', end);
		cancelAnimationFrame(raf);
		for (const r of rows) r.style.transform = '';
		delete root.dataset.dragging;
		if (to !== from) onDrop(from, to);
	};
	handle.addEventListener('pointermove', move);
	handle.addEventListener('pointerup', end);
	handle.addEventListener('pointercancel', end);
}
