/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お気に入りのページに積むカード（小さなUI 仕様 5.9）。名前は本物のホームのカードの名前（data-home-slot の値）で、4 枚まで。
// どの関数も、渡した配列を変えずに新しい配列を返す（選ぶ画面で × を押したら、覚えている配列のまま捨てられるように）。
// three も DOM も使わない。

export const FAVORITE_DEFAULT = Object.freeze(['calendar', 'todo', 'feeling', 'flowers']);
export const FAVORITE_MAX = 4;

/**
 * 保存されていた並びを、いま選べるカードだけの、重ならない 4 枚までにする。何も残らなければ既定（のうち選べるもの）
 * @param {unknown} ids
 * @param {string[]} available
 * @returns {string[]}
 */
export function normalizeFavorites(ids, available) {
	const fallback = () => FAVORITE_DEFAULT.filter(id => available.includes(id));
	if (!Array.isArray(ids)) return fallback();
	const out = [];
	for (const id of ids) {
		if (typeof id !== 'string' || !available.includes(id) || out.includes(id)) continue;
		out.push(id);
		if (out.length === FAVORITE_MAX) break;
	}
	return out.length ? out : fallback();
}

/** あれば外す。なければ後ろに足す（4 枚あるときは変えない） */
export function toggleFavorite(list, id) {
	if (list.includes(id)) return list.filter(x => x !== id);
	return list.length >= FAVORITE_MAX ? [...list] : [...list, id];
}

/** from 番目を to 番目へ（範囲の外なら変えない） */
export function moveFavorite(list, from, to) {
	const out = [...list];
	if (![from, to].every(i => Number.isInteger(i) && i >= 0 && i < list.length)) return out;
	const [x] = out.splice(from, 1);
	out.splice(to, 0, x);
	return out;
}

/** id を 1 つ上（-1）か下（1）へ（端なら変えない） */
export function nudgeFavorite(list, id, dir) {
	const i = list.indexOf(id);
	return i < 0 ? [...list] : moveFavorite(list, i, i + dir);
}
