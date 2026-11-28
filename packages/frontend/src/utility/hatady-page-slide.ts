/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 利用者の指示): Hatady のタブ・範囲・種類を切り替えたときの動き。
// 本の見開き（紙をめくる。utility/hatady-motion.ts）をやめ、左右に少し滑りながらフェードで入れ替える。
// 切り替える前の中身を写しておき、新しい中身が出たら、写しは進む向きの逆へ滑りながら消え、新しい中身は反対側から滑りながら出てくる。
// 動きを減らす設定（OS と Hataskey の「動き」）では動かさない。写しは押せず、読み上げもしない。

import { prefer } from '@/preferences.js';

/** 滑る距離（px）と長さ（ms）。シェルの動きと同じイージング */
export const HATADY_PAGE_SLIDE = { distance: 28, outMs: 320, inMs: 420, easing: 'cubic-bezier(.2, .75, .2, 1)' } as const;

export type HatadyPageSlide = { play: (startTime?: CSSNumberish | null) => void; cancel: () => void };

export function captureHatadyPageSlide(container: HTMLElement | null, direction = 1): HatadyPageSlide {
	const idle: HatadyPageSlide = { play: () => {}, cancel: () => {} };
	if (
		!container
		|| window.document.hidden
		|| !prefer.r.animation.value
		|| matchMedia('(prefers-reduced-motion: reduce)').matches
		|| typeof container.animate !== 'function'
	) return idle;
	const width = container.clientWidth, height = container.clientHeight;
	if (width < 1 || height < 30 || !container.firstElementChild) return idle;

	// 切り替える前の中身の写し（入れ物の大きさ・余白のまま）。中のスクロールの位置も写す
	const copy = container.cloneNode(false) as HTMLElement;
	copy.removeAttribute('id');
	// 一覧の入れ物の目印と「待っている間は薄く」の印は写さない（写しは入れ物の中に重ねるので、二重に薄くなる）
	for (const attribute of ['data-hy-records-list', 'data-switching', 'aria-busy']) copy.removeAttribute(attribute);
	copy.classList.add('hy-page-slide');
	copy.dataset.hyPageLeaf = '';
	copy.setAttribute('aria-hidden', 'true');
	copy.inert = true;
	const style = getComputedStyle(container);
	Object.assign(copy.style, { position: 'absolute', left: '0', width: `${width}px`, height: `${height}px`, maxWidth: 'none', maxHeight: 'none', margin: '0', padding: style.padding, overflow: 'hidden', pointerEvents: 'none', zIndex: '2' });
	const children = [...container.children].filter(child => !child.hasAttribute('data-hy-page-leaf'));
	for (const child of children) copy.append(child.cloneNode(true));
	const sources = children.flatMap(child => [child, ...child.querySelectorAll('*')]);
	const scrolls = sources.map(node => [node.scrollTop, node.scrollLeft] as const);
	for (const node of copy.querySelectorAll<HTMLElement>('[id], [name], [autofocus], [for], [aria-labelledby], [aria-describedby]')) {
		for (const attribute of ['id', 'name', 'autofocus', 'for', 'aria-labelledby', 'aria-describedby']) node.removeAttribute(attribute);
	}

	let animations: Animation[] = [];
	let done = false;

	/** 写しを外す（入ってくる側の動きは最後まで続ける） */
	function removeCopy(): void {
		done = true;
		copy.remove();
	}

	/** すべて止めて写しを外す（途中で次の切り替えが来たとき・隠れて動きが進まないとき） */
	function finish(): void {
		for (const animation of animations) animation.cancel();
		animations = [];
		removeCopy();
	}

	return {
		play(startTime) {
			if (done || !container.isConnected) { finish(); return; }
			copy.style.top = `${container.scrollTop}px`;
			container.append(copy);
			const copied = [...copy.children].flatMap(child => [child, ...child.querySelectorAll('*')]);
			copied.forEach((node, index) => { const [top, left] = scrolls[index] ?? [0, 0]; if (top || left) { node.scrollTop = top; node.scrollLeft = left; } });
			const { distance, outMs, inMs, easing } = HATADY_PAGE_SLIDE;
			const shift = direction < 0 ? -distance : distance;
			const incoming = [...container.children].filter(child => child !== copy && !child.hasAttribute('data-hy-page-leaf')) as HTMLElement[];
			animations = [
				copy.animate([{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: `translateX(${-shift}px)` }], { duration: outMs, easing, fill: 'forwards' }),
				...incoming.map(node => node.animate([{ opacity: 0, transform: `translateX(${shift}px)` }, { opacity: 1, transform: 'translateX(0)' }], { duration: inMs, easing, fill: 'backwards' })),
			];
			if (startTime != null) for (const animation of animations) animation.startTime = startTime;
			void animations[0].finished.then(removeCopy, removeCopy);
			// 止まっても写しが残らないように（隠れた画面では動きが進まないことがある）
			window.setTimeout(finish, inMs + 400);
		},
		cancel: finish,
	};
}
