/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// メニューの選択（焚き火から湧く投稿のタイムラインも）を端末ごとに保存する（仕様 7.1。本物では Hataskey の端末ごとの設定の仕組みを使う）。three も DOM も使わない。
// お気に入りのカードの並び（favorites）は、文字列の配列のときだけ覚える（中身を選べるカードに絞るのは favorites.js）。
// 第 2 弾 A からは、ページの輪（pages）の各 Favorite がカードを持つ。favorites は前の版の保存を移すために読むだけ。
// 画質は quality.js が別に保存する。「姿を見せずに過ごす」は、その場かぎりの選択として保存しない。
// 最後にいた階（floor、1〜3）と 2F のページの輪（pagesUpper、形の確かめは pages と同じ）も覚える（フロアの設計 5.8）。
// ロールはここでは見ない（始める階は floors.js の startFloor が決める）。

const KEY = 'campfire-mock:prefs';
const TIME_MODES = ['clock', 'cycle', 'fixed'];
const WEATHERS = ['clear', 'rainLight', 'snow', 'sakura', 'leaves'];
const CAPSULE_TLS = ['home', 'local', 'social', 'global'];

export const DEFAULT_PREFS = Object.freeze({ time: Object.freeze({ mode: 'clock', hour: 21 }), weather: null, sound: true, volume: 0.7, floating: true, roofTour: 'auto', olive: 'auto', localOnlyInfoHidden: false, capsuleTimeline: 'local', favorites: null, pages: null, hatakyu: true, floor: 3, pagesUpper: null });

const num = (v, lo, hi, fallback) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
// 本物のホームのカードは 19 枚。名前は短い英字なので、32 文字を超えるものは壊れた値として扱う
const FAVORITES_MAX_LEN = 19;
const favorites = v => (Array.isArray(v) && v.length <= FAVORITES_MAX_LEN && v.every(id => typeof id === 'string' && id.length <= 32) ? [...v] : null);
// ページの輪（第 2 弾 A）。ここでは形だけを確かめる（どの種類が使えるか・焚き火の場所などは page-ring.js の normalizeRing が決める）
const str = (v, max) => typeof v === 'string' && v.length <= max;
const entryOk = e => !!e && typeof e === 'object' && !Array.isArray(e) && str(e.uid, 24) && str(e.kind, 24)
	&& (e.tl === undefined || str(e.tl, 40)) && (e.cards === undefined || e.cards === null || Array.isArray(e.cards));
const pages = v => (Array.isArray(v) && v.length <= 32 && v.every(entryOk)
	? v.map(e => ({ uid: e.uid, kind: e.kind, ...(e.tl !== undefined ? { tl: e.tl } : {}), ...(e.cards !== undefined ? { cards: e.cards && [...e.cards] } : {}) }))
	: null);

function normalize(v) {
	const d = DEFAULT_PREFS;
	const p = v && typeof v === 'object' ? v : {};
	const t = p.time && typeof p.time === 'object' ? p.time : {};
	return {
		time: { mode: TIME_MODES.includes(t.mode) ? t.mode : d.time.mode, hour: num(t.hour, 0, 24, d.time.hour) },
		weather: WEATHERS.includes(p.weather) ? p.weather : null,
		sound: bool(p.sound, d.sound),
		volume: num(p.volume, 0, 1, d.volume),
		floating: bool(p.floating, d.floating),
		roofTour: p.roofTour === 'manual' ? 'manual' : 'auto',
		olive: p.olive === 'off' ? 'off' : 'auto',
		localOnlyInfoHidden: bool(p.localOnlyInfoHidden, d.localOnlyInfoHidden),
		capsuleTimeline: CAPSULE_TLS.includes(p.capsuleTimeline) ? p.capsuleTimeline : d.capsuleTimeline,
		favorites: favorites(p.favorites),
		pages: pages(p.pages),
		// いつも火のそばにいるハタキュ（既定はいる。メニューで外せる）
		hatakyu: bool(p.hatakyu, d.hatakyu),
		// 1F と 3F はページを共有し、2F は別に保存する。
		// 旧版の1Fで空中庭園を選んでいた場合は、同じ景色の3Fから再開する。
		floor: p.floor === 2 ? 2 : p.floor === 3 || ((p.floor === 1 || p.floor == null) && p.loungeTheme === 'hataria') ? 3 : 1,
		pagesUpper: pages(p.pagesUpper),
	};
}

export function loadPrefs(storage) {
	try {
		// 初回だけ屋上から始める。階の保存がなかった旧版や壊れた値は従来通り 1F。
		const raw = storage.getItem(KEY);
		return normalize(raw == null ? DEFAULT_PREFS : JSON.parse(raw));
	} catch {
		return normalize(null);
	}
}

export function savePrefs(storage, prefs) {
	try {
		storage.setItem(KEY, JSON.stringify(normalize(prefs)));
	} catch {
		// 保存できない環境（プライベートウィンドウなど）では、この画面の中だけで覚えておく
	}
}
