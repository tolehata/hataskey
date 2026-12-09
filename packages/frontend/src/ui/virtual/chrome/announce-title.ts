/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせの題の行（帯の .la-titlerow・一覧の .as-titlerow）が 1 行に入りきらないかを測る（モック ui/announcements.js の markOverflow）。
// 入りきらない行に over を付けると、題の端が薄まり、› が出る（CSS は帯 VAnnouncementBanner.vue・一覧 VAnnouncementSheet.vue）。

/**
 * 題の行の最初の子（題）の幅を測って、入りきらないときだけ over の class を付ける（1px は見逃す）。
 * overClasses は付ける class（CSS モジュールの名前とモックの素の名前の両方。c('over')）。測り直すたびに一度外してから付け直す。
 */
export function markOverflow(row: Element | null | undefined, overClasses: readonly string[]): void {
	const t = row?.firstElementChild;
	if (!row || !t) return;
	row.classList.remove(...overClasses);
	const over = t.scrollWidth > t.clientWidth + 1;
	for (const name of overClasses) row.classList.toggle(name, over);
}
