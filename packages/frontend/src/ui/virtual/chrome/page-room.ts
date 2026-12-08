/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ガラスの板を置いてよい上と下の端（画面の px）を測る（モック src/main.js の measurePageRoom の写し。値と式はモックのまま）。
// 景色（world.setPageRoom → scene/glass-pages.js の clear）は、板がこの間からはみ出すなら下げ、背が高すぎれば縮める（logic/page-top.js）。

/** 上のナビ（左上のカプセル）の、詰めないときの高さ */
const NAV_HEIGHT = 52;
/** 上のナビの下のあき */
const TOP_GAP = 12;
/** 下のページの点の上のあき */
const BOTTOM_GAP = 8;

/** world.setPageRoom に渡す、板を置いてよい上と下の端 */
export type VPageRoom = { top: number; bottom: number };

/** まわりの層（#v-chrome）の直下の、その class の要素（板の中などにある同じ名前の要素は見ない） */
function childOf(root: HTMLElement | null, cls: string): HTMLElement | null {
	if (!root) return null;
	for (const el of root.children) if (el.classList.contains(cls)) return el as HTMLElement;
	return null;
}

/**
 * 上は、上のナビ（左上のカプセル .lc-cap の上の縁＋詰めないときの高さ 52px）の下から 12px。カプセルがなければ 0。
 * 下は、下のページの点（.page-dots）の上から 8px。点は隠すときに動かすので、動かす前の位置（offsetTop）で測る。
 * 点が出ていなければ（点が 1 つ以下で hidden・まだない）窓の下の端。
 * @param chrome まわりの層（#v-chrome。VChrome の根）
 */
export function measurePageRoom(chrome: HTMLElement | null, win: Pick<Window, 'getComputedStyle' | 'innerHeight'> = window): VPageRoom {
	const navCap = childOf(chrome, 'lc-cap');
	const navDots = childOf(chrome, 'page-dots');
	const top = navCap ? (parseFloat(win.getComputedStyle(navCap).top) || 0) + NAV_HEIGHT + TOP_GAP : 0;
	const bottom = navDots && navDots.offsetHeight > 0 ? navDots.offsetTop - BOTTOM_GAP : win.innerHeight;
	return { top, bottom };
}
