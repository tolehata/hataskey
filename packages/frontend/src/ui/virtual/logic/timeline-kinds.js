/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// タイムラインのページのタブで選べる種類（第 2 弾 A）。並び・名前・絵は本物の pages/timeline.vue の headerTabs、
// utility/timeline-icons.ts、ja-JP の _timelines・lists・antennas・channel から。
// ピン留めしたリスト → 基本の 6 つ → リスト・アンテナ・チャンネル（押すと選ぶ一覧）→ トレンド。
// リスト・アンテナ・チャンネルの中身は、モックの作り物。three も DOM も使わない。

import { CAPSULE_PACE } from './capsule-timeline.js';

export const BASIC_TIMELINES = Object.freeze(['home', 'local', 'social', 'global', 'media', 'bubble']);

const BASIC_LABELS = Object.freeze({ home: 'ホーム', local: 'ローカル', social: 'ソーシャル', global: 'グローバル', media: 'メディア', bubble: 'バブル', trending: 'トレンド' });
const BASIC_ICONS = Object.freeze({ home: 'home', local: 'planet', social: 'universe', global: 'whirl', media: 'photo', bubble: 'droplet', trending: 'flame' });

/** モックのリスト。pinned はタブの帯に自分のタブ（星）を持つ。members は流れる人（fake-notes の名前） */
export const MOCK_LISTS = Object.freeze([
	Object.freeze({ id: 'camp', name: '焚き火仲間', pinned: true, members: Object.freeze(['hata', 'koharu', 'minato', 'shizuku', 'akari']) }),
	Object.freeze({ id: 'sea', name: '海と船', members: Object.freeze(['mikan', 'rin']) }),
]);
/** モックのアンテナ。keyword を含む投稿だけが流れる */
export const MOCK_ANTENNAS = Object.freeze([
	Object.freeze({ id: 'fire', name: '焚き火', keyword: '焚き火' }),
	Object.freeze({ id: 'night', name: '夜ふかし', keyword: '夜' }),
]);
export const MOCK_CHANNELS = Object.freeze([
	Object.freeze({ id: 'bonfire', name: '夜の焚き火部' }),
]);
/** バブルのタイムラインに流れる、近しいサーバー（ホスト名は例のための名前） */
export const BUBBLE_HOSTS = Object.freeze(['mi.example', 'misskey.example.jp']);

// 選ぶ一覧のタブ（本物は押すと一覧が開くだけで、自分の key を持たない）
const CHOOSERS = Object.freeze({
	lists: { label: 'リスト', icon: 'list', prefix: 'list', items: MOCK_LISTS },
	antennas: { label: 'アンテナ', icon: 'antenna', prefix: 'antenna', items: MOCK_ANTENNAS },
	channel: { label: 'チャンネル', icon: 'device-tv', prefix: 'channel', items: MOCK_CHANNELS },
});
const PREFIX_TO_CHOOSER = Object.freeze({ list: 'lists', antenna: 'antennas', channel: 'channel' });

// 種類ごとの流れの間合い。基本の 4 つは焚き火のカプセルと同じ
const PACE = Object.freeze({
	media: Object.freeze({ minMs: 3000, maxMs: 8000 }),
	bubble: Object.freeze({ minMs: 1500, maxMs: 4500 }),
	trending: Object.freeze({ minMs: 5000, maxMs: 12000 }),
	list: Object.freeze({ minMs: 3000, maxMs: 9000 }),
	antenna: Object.freeze({ minMs: 6000, maxMs: 15000 }),
	channel: Object.freeze({ minMs: 4000, maxMs: 10000 }),
});

/** 'list:camp' → { prefix: 'list', item }。形が違う・見つからないときは null */
function parse(key) {
	if (typeof key !== 'string') return null;
	const m = /^(list|antenna|channel):([a-z0-9]+)$/.exec(key);
	if (!m) return null;
	const item = CHOOSERS[PREFIX_TO_CHOOSER[m[1]]].items.find(i => i.id === m[2]);
	return item ? { prefix: m[1], item } : null;
}

/** タブの帯の並び。key は選ぶとそのタイムラインになるタブ、chooser は押すと一覧が開くタブ */
export function timelineTabs() {
	return [
		...MOCK_LISTS.filter(l => l.pinned).map(l => ({ key: `list:${l.id}`, chooser: null, label: l.name, icon: 'star' })),
		...BASIC_TIMELINES.map(k => ({ key: k, chooser: null, label: BASIC_LABELS[k], icon: BASIC_ICONS[k] })),
		...Object.entries(CHOOSERS).map(([id, c]) => ({ key: null, chooser: id, label: c.label, icon: c.icon })),
		{ key: 'trending', chooser: null, label: BASIC_LABELS.trending, icon: BASIC_ICONS.trending },
	];
}

export function isTimelineKey(v) {
	if (typeof v !== 'string') return false;
	return BASIC_TIMELINES.includes(v) || v === 'trending' || parse(v) !== null;
}

export function timelineLabel(key) {
	if (BASIC_LABELS[key]) return BASIC_LABELS[key];
	return parse(key)?.item.name ?? '';
}

export function timelineIcon(key) {
	if (BASIC_ICONS[key]) return BASIC_ICONS[key];
	const p = parse(key);
	if (!p) return 'home';
	if (p.prefix === 'list' && p.item.pinned) return 'star';
	return CHOOSERS[PREFIX_TO_CHOOSER[p.prefix]].icon;
}

/** その key のときに灯る、選ぶ一覧のタブ。ピン留めしたリストは自分のタブが灯るので null */
export function chooserOf(key) {
	const p = parse(key);
	if (!p || (p.prefix === 'list' && p.item.pinned)) return null;
	return PREFIX_TO_CHOOSER[p.prefix];
}

export function chooserItems(chooser) {
	const c = CHOOSERS[chooser];
	return c ? c.items.map(i => ({ key: `${c.prefix}:${i.id}`, label: i.name })) : [];
}

export function paceOf(key) {
	if (CAPSULE_PACE[key]) return { minMs: CAPSULE_PACE[key].minMs, maxMs: CAPSULE_PACE[key].maxMs };
	const p = parse(key);
	const pace = PACE[p ? p.prefix : key] ?? CAPSULE_PACE.home;
	return { minMs: pace.minMs, maxMs: pace.maxMs };
}

/** 新しいタイムラインのページの種類：ほかのページが出していない基本の種類の最初。全部出ていればホーム */
export function nextFreeTimeline(used) {
	return BASIC_TIMELINES.find(k => !used.includes(k)) ?? 'home';
}
