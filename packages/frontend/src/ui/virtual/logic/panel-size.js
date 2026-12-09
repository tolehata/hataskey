/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの板の大きさと、どちらの写しをどれだけ大きくして出すか（モックの snap-layout.js の返す値と同じ）。
// 板は横長 1000×820・縦長 760×1380。縦長は上のナビの下から始まり、下のページの点にかからない高さにする。
// お気に入りだけは、横長でも縦に細い板（440×900）に 1.1 倍で出す。
// タイムラインは投稿を多く見せるため、同じ板に 0.8 倍（横長）・1.6 倍（縦長）で描く。

/**
 * @param {{ page: string, portrait: boolean }} opts
 * @returns {{ variant: 'pc' | 'sp', box: [number, number], scale: number }}
 */
export function panelSize({ page, portrait }) {
	if (page === 'timeline') return portrait ? { variant: 'sp', box: [760, 1380], scale: 1.6 } : { variant: 'pc', box: [1000, 820], scale: 0.8 };
	if (portrait) return { variant: 'sp', box: [760, 1380], scale: 2 };
	if (page === 'favorites') return { variant: 'sp', box: [440, 900], scale: 1.1 };
	return { variant: 'pc', box: [1000, 820], scale: 1 };
}
