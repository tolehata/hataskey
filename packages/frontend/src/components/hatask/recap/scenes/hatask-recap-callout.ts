/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 吹き出しを、指した棒の真上に置く道具（モックの offsetIn・placeCallout のまま）。
// 棒は伸びる途中で縮んでいる（scaleY）ので、変形に左右されない offset で測る。

export type HataskRecapOffset = { x: number; y: number; w: number; h: number };

/** 祖先までの offset を足して、変形（伸び縮み・拡大）に左右されない位置を出す。 */
export function hataskRecapOffsetIn(el: HTMLElement, ancestor: HTMLElement): HataskRecapOffset {
	let x = 0;
	let y = 0;
	let n: HTMLElement | null = el;
	while (n && n !== ancestor) {
		x += n.offsetLeft;
		y += n.offsetTop;
		n = n.offsetParent as HTMLElement | null;
	}
	return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/**
 * 吹き出しを、指した棒（target）の真上に置く。箱（box）の左右からははみ出さない。
 * 吹き出しの横幅にかかるほかの棒（bars）が高いときは、その棒より上に置く（先は指した棒のまま）。
 */
export function hataskRecapPlaceCallout(callout: HTMLElement, target: HTMLElement, box: HTMLElement, bars: readonly HTMLElement[] = [target]): void {
	const r = hataskRecapOffsetIn(target, box);
	const w = callout.offsetWidth;
	const center = r.x + r.w / 2;
	const left = Math.min(Math.max(0, center - w / 2), box.offsetWidth - w);
	let top = r.y;
	for (const b of bars) {
		const o = hataskRecapOffsetIn(b, box);
		if (o.x < left + w && o.x + o.w > left) top = Math.min(top, o.y);
	}
	callout.style.left = `${left}px`;
	callout.style.setProperty('--tip', `${center - left}px`);
	callout.style.top = `${top - callout.offsetHeight - 12}px`;
}

/**
 * 吹き出しを置き、箱か吹き出しの大きさが変わったら（字体が読み込まれた・画面を回した）置き直す。
 * 戻り値は、見張りをやめる関数（場面を外すときに呼ぶ）。
 */
export function hataskRecapKeepCallout(callout: HTMLElement, target: HTMLElement, box: HTMLElement, bars: readonly HTMLElement[] = [target]): () => void {
	const place = () => hataskRecapPlaceCallout(callout, target, box, bars);
	place();
	if (typeof ResizeObserver !== 'function') return () => {};
	const observer = new ResizeObserver(place);
	observer.observe(box);
	observer.observe(callout);
	return () => observer.disconnect();
}
