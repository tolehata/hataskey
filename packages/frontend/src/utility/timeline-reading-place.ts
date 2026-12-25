/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// TL の裏に隠れている間、同じ入れ物をページが使うので、スクロールの位置は 0 に戻ってしまう。
// 離れるときの位置と、いちばん上に見えていたノートを控え、戻ったら同じ所から読めるようにする。

type ReadingPlace = {
	scrollTop: number;
	/** いちばん上に見えていたノートと、入れ物の上端からの距離 */
	anchor: { id: string; top: number } | null;
};

type Options = {
	/** TL をスクロールさせている入れ物 */
	container: () => HTMLElement | null;
	/** この部品がスクロールの位置を変えたとき */
	onScroll?: (scrollTop: number) => void;
	requestFrame?: (callback: FrameRequestCallback) => number;
	cancelFrame?: (handle: number) => void;
};

const ANCHOR = 'data-scroll-anchor';

export function createTimelineReadingPlace(options: Options) {
	const requestFrame = options.requestFrame ?? ((callback: FrameRequestCallback) => window.requestAnimationFrame(callback));
	const cancelFrame = options.cancelFrame ?? ((handle: number) => window.cancelAnimationFrame(handle));
	let place: ReadingPlace | null = null;
	let frame: number | null = null;

	function stopCorrection() {
		if (frame != null) cancelFrame(frame);
		frame = null;
	}

	/** 控えたノートが、控えたときの高さからどれだけずれているか */
	function drift(container: HTMLElement, anchor: { id: string; top: number }): number {
		const element = container.querySelector(`[${ANCHOR}="${CSS.escape(anchor.id)}"]`);
		if (!element) return 0;
		return element.getBoundingClientRect().top - container.getBoundingClientRect().top - anchor.top;
	}

	function scrollTo(container: HTMLElement, scrollTop: number) {
		container.scrollTop = scrollTop;
		options.onScroll?.(container.scrollTop);
	}

	/** TL を離れるときに、隠れる前に呼ぶ */
	function save() {
		stopCorrection();
		place = null;
		const container = options.container();
		if (!container) return;
		const scrollTop = container.scrollTop;
		const top = container.getBoundingClientRect().top;
		let anchor: ReadingPlace['anchor'] = null;
		if (scrollTop > 0) {
			const notes = container.querySelectorAll(`[${ANCHOR}]`);
			// 先頭のノートを読んでいるなら、上に増えるものは待ち行列で止まっているので、位置の数字だけで足りる
			for (const [index, note] of notes.entries()) {
				const rect = note.getBoundingClientRect();
				if (rect.bottom <= top) continue;
				if (index > 0) anchor = { id: note.getAttribute(ANCHOR) ?? '', top: rect.top - top };
				break;
			}
		}
		place = { scrollTop, anchor };
	}

	function discard() {
		stopCorrection();
		place = null;
	}

	/** TL がまた見えるようになったあとに呼ぶ。控えは 1 回で使い切る */
	function restore() {
		stopCorrection();
		const saved = place;
		place = null;
		const container = options.container();
		if (!saved || !container) return;
		scrollTo(container, saved.scrollTop);
		const anchor = saved.anchor;
		if (!anchor) return;
		const offset = drift(container, anchor);
		if (Math.abs(offset) >= 1) scrollTo(container, container.scrollTop + offset);

		// 画面の外のノートは、描かれるまで仮の高さで並んでいる（content-visibility）。描かれて高さが変わった分を、次の描画のあとに 1 回だけ直す。
		// その間に位置が変わっていたら、利用者かブラウザーが動かしたあとなので触らない
		const expected = container.scrollTop;
		frame = requestFrame(() => {
			frame = requestFrame(() => {
				frame = null;
				if (options.container() !== container || Math.abs(container.scrollTop - expected) >= 1) return;
				const rest = drift(container, anchor);
				if (Math.abs(rest) >= 1) scrollTo(container, container.scrollTop + rest);
			});
		});
	}

	return { save, restore, discard };
}
