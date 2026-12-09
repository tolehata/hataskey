/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ＋の追加メニューの項目（設計 4.6）。本物の Hatask のスマホの追加メニュー（HataskAkatsukiLayout.vue の recordActions）の 6 つと
// 同じ名前・説明・絵に、「ノートを書く」を足す。今いるページの項目を先頭にし、残りは本物の順のまま（ノートは最後）。
// kind は押したときに回る先のページの種類。three も DOM も使わない。

const ITEMS = Object.freeze([
	Object.freeze({ id: 'event', label: '予定を追加', desc: 'カレンダーに 1 件', icon: 'calendar-plus', kind: 'cal' }),
	Object.freeze({ id: 'todo', label: 'ToDo を書く', desc: '今日のタスク', icon: 'checkbox', kind: 'todo' }),
	Object.freeze({ id: 'mood', label: 'きもちを記録', desc: 'いまの気分', icon: 'mood-smile', kind: 'mood' }),
	Object.freeze({ id: 'meal', label: 'ごはんを記録', desc: '朝・昼・夜', icon: 'soup', kind: 'meal' }),
	Object.freeze({ id: 'cooking', label: '料理を記録', desc: '作ったレシピから', icon: 'tools-kitchen-2', kind: 'meal' }),
	Object.freeze({ id: 'flower', label: 'おはなの様子を見る', desc: '育成の記録', icon: 'flower', kind: 'flowers' }),
	Object.freeze({ id: 'note', label: 'ノートを書く', desc: 'タイムラインに投稿', icon: 'pencil', kind: 'timeline' }),
]);

/**
 * そのページで出す追加メニューの項目（今いるページの項目が先頭）。
 * @param {string} kind 今いるページの種類（page-ring.js の PAGE_KINDS）
 * @returns {{ id: string, label: string, desc: string, icon: string, kind: string }[]}
 */
export function addItemsFor(kind) {
	const own = ITEMS.filter(i => i.kind === kind);
	return [...own, ...ITEMS.filter(i => i.kind !== kind)];
}
