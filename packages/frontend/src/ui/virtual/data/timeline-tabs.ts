/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// タイムラインのページのタブと選ぶ一覧（設計 6.5.3）。並び・名前・絵は本物の pages/timeline.vue の headerTabs と同じにする：
// ピン留めしたリスト（星）→ このサーバーで使える基本のタイムライン → リスト・アンテナ・チャンネル（押すと選ぶ一覧）→ トレンド。
// ログインしていなければ、使える基本のタイムラインとトレンドだけ（headerTabsWhenNotLogin）。
// 選ぶ一覧の中身は本物の users/lists/list・antennas/list・channels/my-favorites（本物と同じ cache.ts の入れ物から）。
// 輪の項目の tl に書けるのは基本の 6 つとトレンドだけ（page-ring.js の normalizeRing はほかを 'local' に戻す）なので、
// 選んだリスト・アンテナ・チャンネルはこの端末（vStorage）に、階とページの uid ごとに覚える（同じ uid のページが 1F と 2F の輪にありうる）。

import { BASIC_TIMELINES } from '../logic/timeline-kinds.js';
import type { BasicTimelineType } from '@/timelines.js';
import type { VFloor, VRingEntry, VStorage } from '../world-types.js';
import { antennasCache, favoritedChannelsCache, userListsCache } from '@/cache.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { availableBasicTimelines, basicTimelineIconClass, isAvailableTrendingTimeline, trendingTimelineIconClass } from '@/timelines.js';

/** 選ぶ一覧のタブ（本物は押すと一覧が開くだけで、自分の key を持たない） */
export type TimelineChooser = 'lists' | 'antennas' | 'channel';
/** 帯のタブ：key を持つタブ（基本・ピン留めしたリスト・トレンド）か、選ぶ一覧のタブ */
export type TimelineTab =
	| { key: string; chooser?: undefined; label: string; icon: string }
	| { key?: undefined; chooser: TimelineChooser; label: string; icon: string };
/** 選ぶ一覧の 1 行（key は list:id・antenna:id・channel:id） */
export type TimelineChoice = { key: string; label: string };
/** 本物のタイムラインに渡すもの */
export type TimelineSource =
	| { kind: 'notes'; src: BasicTimelineType | 'list' | 'antenna' | 'channel'; list?: string; antenna?: string; channel?: string }
	| { kind: 'trending' };
/** 表示の絞り込み（本物の MkStreamingNotesTimeline の値） */
export type TimelineFilter = { withRenotes: boolean; withReplies: boolean; withSensitive: boolean; onlyFiles: boolean; onlyCats: boolean };

/** 選ぶ一覧の「新しく作る」の行き先（本物の chooseList・chooseAntenna・chooseChannel の createNew と同じ） */
export const CHOOSER_CREATE_PATHS: Readonly<Record<TimelineChooser, string>> = Object.freeze({ lists: '/my/lists', antennas: '/my/antennas', channel: '/channels' });

/** key の頭 → 選ぶ一覧 */
const PREFIX_CHOOSER: Readonly<Record<string, TimelineChooser>> = Object.freeze({ list: 'lists', antenna: 'antennas', channel: 'channel' });

/** 輪の tl に書けるタブか（基本の 6 つとトレンド） */
export function isRingTimeline(key: string | null | undefined): key is string {
	return typeof key === 'string' && ((BASIC_TIMELINES as readonly string[]).includes(key) || key === 'trending');
}

/** 帯のタブの並び（本物の pages/timeline.vue の headerTabs・headerTabsWhenNotLogin と同じ） */
export function timelineTabs(): TimelineTab[] {
	const basics: TimelineTab[] = availableBasicTimelines().map(tl => ({ key: tl, label: i18n.ts._timelines[tl], icon: basicTimelineIconClass(tl) }));
	const trending: TimelineTab[] = isAvailableTrendingTimeline() ? [{ key: 'trending', label: i18n.ts._timelines.trending, icon: trendingTimelineIconClass() }] : [];
	if ($i == null) return [...basics, ...trending];
	const pinned: TimelineTab[] = prefer.r.pinnedUserLists.value.map(l => ({ key: `list:${l.id}`, label: l.name, icon: 'ti ti-star' }));
	const choosers: TimelineTab[] = [
		...(prefer.s.enableListTimeline ? [{ chooser: 'lists' as const, label: i18n.ts.lists, icon: 'ti ti-list' }] : []),
		...(prefer.s.enableAntennaTimeline ? [{ chooser: 'antennas' as const, label: i18n.ts.antennas, icon: 'ti ti-antenna' }] : []),
		...(prefer.s.enableChannelTimeline ? [{ chooser: 'channel' as const, label: i18n.ts.channel, icon: 'ti ti-device-tv' }] : []),
	];
	return [...pinned, ...basics, ...choosers, ...trending];
}

/** 選ぶ一覧の中身（本物の一覧。名前だけ） */
export async function fetchChooserItems(chooser: TimelineChooser): Promise<TimelineChoice[]> {
	switch (chooser) {
		case 'lists': return (await userListsCache.fetch()).map(l => ({ key: `list:${l.id}`, label: l.name }));
		case 'antennas': return (await antennasCache.fetch()).map(a => ({ key: `antenna:${a.id}`, label: a.name }));
		case 'channel': return (await favoritedChannelsCache.fetch()).map(c => ({ key: `channel:${c.id}`, label: c.name }));
	}
}

/** key のタブを灯す選ぶ一覧（帯に自分のタブがあれば null。ピン留めしたリスト・基本・トレンド） */
export function chooserOf(key: string, tabs: readonly TimelineTab[]): TimelineChooser | null {
	if (tabs.some(t => t.key === key)) return null;
	const head = key.split(':')[0];
	return Object.hasOwn(PREFIX_CHOOSER, head) ? PREFIX_CHOOSER[head] : null;
}

/** タブ → 本物のタイムラインに渡す値（本物の src.split(':') と同じ分け方） */
export function timelineSource(key: string): TimelineSource {
	if (key === 'trending') return { kind: 'trending' };
	const [head, id] = key.split(':');
	if (head === 'list') return { kind: 'notes', src: 'list', list: id };
	if (head === 'antenna') return { kind: 'notes', src: 'antenna', antenna: id };
	if (head === 'channel') return { kind: 'notes', src: 'channel', channel: id };
	return { kind: 'notes', src: head as BasicTimelineType };
}

/**
 * 表示の絞り込み：本物の端末の設定（store の tl.filter）から、pages/timeline.vue の withReplies・onlyFiles と同じ決め方で。
 * store.s は reactive でない（Pizzax の s はただの object）ので、追えるのは store.r.tl だけ。ここで r を読むので、computed が絞り込みの変化で計算し直される
 */
export function timelineFilter(key: string): TimelineFilter {
	const f = store.r.tl.value.filter;
	// ローカル・ソーシャルでは、返信を出すときファイル付きだけを止める（本物の localSocialTLFilterSwitchStore の初めの値と同じ）
	const localSocial = key === 'local' || key === 'social';
	return {
		withRenotes: f.withRenotes,
		withReplies: $i != null && f.withReplies,
		withSensitive: f.withSensitive,
		onlyFiles: localSocial && f.withReplies ? false : f.onlyFiles,
		onlyCats: f.onlyCats,
	};
}

/**
 * 開くときのタブ：覚えたリストなど → 輪の tl。輪の tl がこのサーバーで使えなければ、使える基本のタイムラインの最初
 * （本物の switchTlIfNeeded と同じ）。基本のタイムラインが 1 つもなければトレンド
 */
export function openingTab(choice: TimelineChoice | null, ringTl: string | undefined, tabs: readonly TimelineTab[]): string {
	if (choice) return choice.key;
	if (ringTl && tabs.some(t => t.key === ringTl)) return ringTl;
	return tabs.find(t => t.key && (BASIC_TIMELINES as readonly string[]).includes(t.key))?.key ?? 'trending';
}

// ── 選んだリスト・アンテナ・チャンネルの覚え（vStorage の 1 つの鍵に、'階:uid' → { key, label }） ──
const CHOICES_KEY = 'timeline-choices';

/** 覚えられるのはリスト・アンテナ・チャンネルだけ（基本の 6 つとトレンドは輪の tl） */
const CHOICE_KEY = /^(list|antenna|channel):.+$/;
const isChoice = (v: unknown): v is TimelineChoice => {
	if (!v || typeof v !== 'object') return false;
	const { key, label } = v as Record<string, unknown>;
	return typeof key === 'string' && CHOICE_KEY.test(key) && typeof label === 'string';
};

function readChoices(storage: VStorage): Record<string, TimelineChoice> {
	let raw: unknown;
	try {
		raw = JSON.parse(storage.getItem(CHOICES_KEY) ?? 'null');
	} catch {
		return {};
	}
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	return Object.fromEntries(Object.entries(raw).filter((pair): pair is [string, TimelineChoice] => isChoice(pair[1])).map(([k, v]) => [k, { key: v.key, label: v.label }]));
}

function writeChoices(storage: VStorage, choices: Record<string, TimelineChoice>) {
	if (Object.keys(choices).length === 0) storage.removeItem(CHOICES_KEY);
	else storage.setItem(CHOICES_KEY, JSON.stringify(choices));
}

const slot = (floor: VFloor, uid: string) => `${floor}:${uid}`;

/** その階のそのページで選んだリストなど（なければ null） */
export function loadTimelineChoice(storage: VStorage, floor: VFloor, uid: string): TimelineChoice | null {
	return readChoices(storage)[slot(floor, uid)] ?? null;
}

/** 覚える（null で忘れる） */
export function saveTimelineChoice(storage: VStorage, floor: VFloor, uid: string, choice: TimelineChoice | null) {
	const choices = readChoices(storage);
	if (choice) choices[slot(floor, uid)] = { key: choice.key, label: choice.label };
	else delete choices[slot(floor, uid)];
	writeChoices(storage, choices);
}

/** 輪から外れたタイムラインのページの覚えを捨てる（その階の輪だけを見る） */
export function pruneTimelineChoices(storage: VStorage, floor: VFloor, ring: readonly VRingEntry[]) {
	const choices = readChoices(storage);
	const keep = new Set(ring.filter(entry => entry.kind === 'timeline').map(entry => slot(floor, entry.uid)));
	const head = `${floor}:`;
	const next = Object.fromEntries(Object.entries(choices).filter(([k]) => !k.startsWith(head) || keep.has(k)));
	if (Object.keys(next).length !== Object.keys(choices).length) writeChoices(storage, next);
}
