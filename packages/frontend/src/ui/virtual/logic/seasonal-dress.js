/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// オリーブの木の季節の装い（仕様 7.17）。端末の日付（その土地の 0 時で切り替わる）から行事を決める。

export const DRESSES = {
	newYear: { label: 'お正月', from: [1, 1], to: [1, 7] },
	valentine: { label: 'バレンタイン', from: [2, 7], to: [2, 14] },
	tanabata: { label: '七夕', from: [7, 1], to: [7, 7] },
	halloween: { label: 'ハロウィン', from: [10, 18], to: [10, 31] },
	christmas: { label: 'クリスマス', from: [12, 1], to: [12, 25] },
};

const key = (m, d) => m * 100 + d;

/** その日の行事の id。行事のない日は null */
export function dressFor(date) {
	const k = key(date.getMonth() + 1, date.getDate());
	for (const [id, ev] of Object.entries(DRESSES)) {
		if (k >= key(...ev.from) && k <= key(...ev.to)) return id;
	}
	return null;
}
