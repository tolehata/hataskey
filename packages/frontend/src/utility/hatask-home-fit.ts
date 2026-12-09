/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 利用者の指摘): Hatask の統合ホーム（シェルの中の PC）の高さの手直し。
// ・3列表示（段組み）のとき、段ごとの下の端がガタガタになる → カード1枚ずつ段に流し（CSS）、残った差を短い段のいちばん下のカードで埋める
// ・画面に収める表示（5列）のとき、RSS の記事が多いと列がスクロールする → スクロールが要らない件数まで下から隠す
// どちらも CSS だけでは「段の最後のカード」「収まる件数」が決められないので、実際の高さを測って決める。
// 測るのは offsetLeft・offsetTop・offsetHeight（レイアウトの値）。UI V の板のように CSS3D で傾けた・縮尺の違う入れ物の中でも、
// getBoundingClientRect（画面の上の座標）と違って、足す高さがレイアウトの px のままになる。

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Ref } from 'vue';

export type HataskFlatColumnBox = { left: number; top: number; bottom: number };

/**
 * 箱の位置と下の端を、レイアウトの値（offsetLeft・offsetTop・offsetHeight）で、root からの相対で返す。
 * getBoundingClientRect は transform（UI V の板の CSS3D）で画面の上の座標になり、offsetHeight などレイアウトの px と混ざるので使わない。
 * offsetParent をたどって足し合わせるので、箱と root の offsetParent が違っても同じ基準で比べられる
 */
export function hataskLayoutBox(item: HTMLElement, root: HTMLElement): HataskFlatColumnBox {
	const origin = (el: HTMLElement) => {
		let left = 0;
		let top = 0;
		for (let cur: HTMLElement | null = el; cur;) {
			left += cur.offsetLeft;
			top += cur.offsetTop;
			const parent: Element | null = cur.offsetParent;
			if (parent instanceof HTMLElement) {
				left += parent.clientLeft;
				top += parent.clientTop;
				cur = parent;
			} else {
				cur = null;
			}
		}
		return { left, top };
	};
	const a = origin(item);
	const b = origin(root);
	const top = a.top - b.top;
	return { left: a.left - b.left, top, bottom: top + item.offsetHeight };
}

/** RSS は少なくともこの件数は残す（列がほかのカードで埋まっていても、空の RSS にはしない） */
export const HATASK_HOME_RSS_MIN_ITEMS = 3;

/**
 * 段組みの各段（left が同じ箱の集まり）の下の端を、いちばん低い段にそろえるために足す高さ。
 * 各段の最後の箱（下の端がいちばん下の箱）にだけ足す。段が1つなら何もしない。
 * 小数のずれで段からはみ出して並びが変わらないよう、切り捨てて 1px 控える。
 */
export function planHataskFlatColumns(boxes: readonly HataskFlatColumnBox[], tolerance = 2): number[] {
	const extra = boxes.map(() => 0);
	if (boxes.length < 2) return extra;
	const bottom = Math.max(...boxes.map(box => box.bottom));
	const lastOfColumn = new Map<number, number>();
	boxes.forEach((box, index) => {
		const key = Math.round(box.left);
		const current = lastOfColumn.get(key);
		if (current === undefined || boxes[current].bottom < box.bottom) lastOfColumn.set(key, index);
	});
	if (lastOfColumn.size < 2) return extra;
	for (const index of lastOfColumn.values()) {
		const gap = Math.floor(bottom - boxes[index].bottom) - 1;
		if (gap > tolerance) extra[index] = gap;
	}
	return extra;
}

/**
 * 列がスクロールしないための RSS の件数。はみ出し（scrollHeight - clientHeight）を記事の高さで割って、そのぶん下から減らす。
 * はみ出していなければ null（減らさない）。
 */
export function planHataskRssLimit(input: { overflow: number; itemHeight: number; total: number; min?: number }): number | null {
	const { overflow, itemHeight, total } = input;
	const min = input.min ?? HATASK_HOME_RSS_MIN_ITEMS;
	if (overflow <= 1 || itemHeight <= 0 || total <= 0) return null;
	const limit = total - Math.ceil(overflow / itemHeight);
	return Math.max(Math.min(min, total), limit);
}

const RSS_ITEMS = '[data-widget="rss"] [data-testid="mkw-rss"] a[href]';

/**
 * 統合ホームの `.main`（列の入れ物）を見張り、3列表示の下そろえと RSS の件数を決める。
 * RSS の件数は CSS（nth-of-type）で隠すので、記事が入れ替わっても（RSS の再読み込み）そのまま効く。
 */
export function useHataskHomeFit(main: Readonly<Ref<HTMLElement | null>>, options: { flat: Readonly<Ref<boolean>>; rss: Readonly<Ref<boolean>>; /** 測り直すたびに最初に呼ぶ（カードを隣の列へ送るかを決める） */ onLayout?: () => void }) {
	const rssLimit = ref<number | null>(null);
	const stretched = new Set<HTMLElement>();
	let frame = 0;
	let resize: ResizeObserver | null = null;
	let mutation: MutationObserver | null = null;

	function columns(el: HTMLElement): HTMLElement[] {
		return [...el.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child.tagName === 'SECTION');
	}

	function multiColumn(el: HTMLElement): boolean {
		const style = window.getComputedStyle(el);
		return style.display === 'block' && (style.columnCount !== 'auto' || style.columnWidth !== 'auto');
	}

	/**
	 * 中の箱（カード）。display: contents の入れ物（2026-11-29 からのカードの差し込み口など）は箱を作らないので、その中をたどる。
	 * all でなければ、高さのあるものだけ
	 */
	function cards(parent: Element, all = false): HTMLElement[] {
		return [...parent.children].flatMap(child => {
			if (!(child instanceof HTMLElement)) return [];
			if (window.getComputedStyle(child).display === 'contents') return cards(child, all);
			return all || child.offsetHeight > 0 ? [child] : [];
		});
	}

	/** 段に流れている箱。まとまり（section）が display: contents で崩れているときはカード1枚ずつ、そうでなければまとまりごと */
	function boxes(el: HTMLElement): HTMLElement[] {
		return columns(el).flatMap(section => window.getComputedStyle(section).display === 'contents' ? cards(section) : [section]);
	}

	function flatten(el: HTMLElement): void {
		for (const card of stretched) card.style.minHeight = '';
		stretched.clear();
		if (!options.flat.value || !multiColumn(el)) return;
		const items = boxes(el);
		const extra = planHataskFlatColumns(items.map(item => hataskLayoutBox(item, el)));
		items.forEach((item, index) => {
			// まとまりごとなら、その最後のカードを伸ばす
			const card = item.tagName === 'SECTION' ? item.lastElementChild : item;
			if (extra[index] <= 0 || !(card instanceof HTMLElement)) return;
			card.style.minHeight = `${card.offsetHeight + extra[index]}px`;
			stretched.add(card);
		});
	}

	function fitRss(el: HTMLElement): void {
		if (!options.rss.value) { rssLimit.value = null; return; }
		const items = [...el.querySelectorAll<HTMLElement>(RSS_ITEMS)];
		const column = items[0]?.closest('section');
		if (!column || !column.parentElement || column.parentElement !== el) { rssLimit.value = null; return; }
		// 隠す前の高さで測る（隠したまま測ると、はみ出しが 0 になって元に戻ってしまう）。目印を付けている間は隠す CSS が効かない
		el.setAttribute('data-rss-measure', '');
		const overflow = column.scrollHeight - column.clientHeight;
		const itemHeight = items[0].offsetHeight;
		el.removeAttribute('data-rss-measure');
		const next = planHataskRssLimit({ overflow, itemHeight, total: items.length });
		rssLimit.value = next;
	}

	function run(): void {
		frame = 0;
		const el = main.value;
		if (!el) return;
		options.onLayout?.();
		fitRss(el);
		flatten(el);
	}

	function schedule(): void {
		if (frame) return;
		frame = window.requestAnimationFrame(run);
	}

	function observe(el: HTMLElement | null): void {
		resize?.disconnect();
		mutation?.disconnect();
		if (!el) return;
		resize = new ResizeObserver(schedule);
		// まとまりが崩れている（display: contents）と section 自体は大きさを持たないので、カードも見張る
		const watchAll = () => {
			resize?.observe(el);
			for (const section of columns(el)) {
				resize?.observe(section);
				for (const card of cards(section, true)) resize?.observe(card);
			}
		};
		watchAll();
		// 列の入れ替え・カードの出し入れ・RSS の記事の入れ替えで測り直す
		mutation = new MutationObserver(() => {
			watchAll();
			schedule();
		});
		mutation.observe(el, { childList: true, subtree: true });
		schedule();
	}

	onMounted(() => {
		if (typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
		watch(main, el => observe(el), { immediate: true });
		watch([options.flat, options.rss], schedule);
	});

	onBeforeUnmount(() => {
		if (frame) window.cancelAnimationFrame(frame);
		resize?.disconnect();
		mutation?.disconnect();
		for (const card of stretched) card.style.minHeight = '';
		stretched.clear();
	});

	return { rssLimit };
}

/** RSS の件数を CSS にする（統合ホームの列の入れ物 [data-hatask-home-main] の中だけに効かせる。測っている間は効かせない） */
export function hataskRssLimitCss(limit: number | null): string {
	if (limit == null) return '';
	return `[data-hatask-home-main]:not([data-rss-measure]) ${RSS_ITEMS}:nth-of-type(n+${limit + 1}) { display: none !important; }`;
}
