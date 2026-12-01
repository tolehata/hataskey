/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI S: ポインタを乗せて左メニューが開いたとき、乗せていた項目を同じ高さに揃える。
// 開いた後は見出し・項目の高さ・列の数が違うので、全項目は揃えられない。ポインタの下の1つだけを揃える。

export type SideNavRailAnchor = {
	menuId: string;
	targetId: string;
	/** たたんだ時の項目の縦の中心（画面の座標） */
	center: number;
	/** たたんだ表示のスクロール位置。揃えるためにスクロールしたあと、閉じたときにここへ戻す。 */
	railScrollTop: number;
	at: number;
};

export type SideNavAlignment = {
	padTop: number;
	padBottom: number;
	scrollTop: number;
};

/** この時間より古い記録は使わない（ホバーで開かなかったときの記録を、後で手動で開いたときに使わない）。 */
export const SIDE_NAV_ANCHOR_TTL_MS = 500;

/**
 * 開いた後の項目を delta px だけ上へ動かすための、スクロール位置と一時的な上下の余白。
 * delta が正なら開いた後の項目が下にあるのでスクロールし、足りない分は下に余白を足してスクロールできるようにする。
 * スクロールを 0 より上へは戻せないので、上へ動かせない分は上に余白を足して下げる。
 */
export function computeSideNavAlignment(scrollTop: number, maxScrollTop: number, delta: number): SideNavAlignment {
	const target = Math.round(scrollTop + delta);
	if (target < 0) return { padTop: -target, padBottom: 0, scrollTop: 0 };
	const max = Math.max(0, maxScrollTop);
	return { padTop: 0, padBottom: Math.max(0, target - max), scrollTop: target };
}
