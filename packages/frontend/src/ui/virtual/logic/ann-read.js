/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 読んだお知らせを端末に覚える（第 2 弾 A）。本物でも、読んだお知らせはバナーやダイアログに出直さない。
// 保存は JSON の文字列の配列。壊れていたり、保存が使えなかったりしたら、何も読んでいないことにする。

const KEY = 'campfire-mock:ann-read';

/**
 * 読んだお知らせの id。今あるお知らせ（knownIds）のものだけ返す
 * @param {{ getItem(k: string): string | null }} storage
 * @param {string[]} knownIds
 * @returns {Set<string>}
 */
export function loadReadAnnouncements(storage, knownIds) {
	let list;
	try {
		list = JSON.parse(storage.getItem(KEY) ?? '[]');
	} catch {
		return new Set();
	}
	if (!Array.isArray(list) || !list.every(v => typeof v === 'string')) return new Set();
	const known = new Set(knownIds);
	return new Set(list.filter(id => known.has(id)));
}

/**
 * @param {{ setItem(k: string, v: string): void }} storage
 * @param {Iterable<string>} ids
 */
export function saveReadAnnouncements(storage, ids) {
	try {
		storage.setItem(KEY, JSON.stringify([...ids]));
	} catch {
		// 保存できない端末では、開き直すとまた未読に戻るだけ
	}
}
