/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// 旗鯖fork: Hatask 統合の段階⑥。統合ホーム（components/hatask/HataskNewHome.vue）の配置の設定。
// カードの表示・非表示、PC の5列の並び（列ごとに入れ替える）、ウィジェット2つ、Hatady・HataFeed のダーク連動。
// 保存先は HataGoes の registry（scope ['client', 'hatagoes'] の key 'homeV4'。utility/hatagoes-preferences.ts）。
// 見た目の正本はキャンバス MergedPC の「Home」の設定（表示するカラム・ウィジェット・ダーク連動・画面で並べ替える）。

import type { HataLookTheme } from './hata-look.js';
import { isLightHataLook } from './hata-look.js';

/** 設定の「表示するカラム」に並べるカード。並びはキャンバスどおり */
export const HATASK_HOME_CARDS = [
	{ id: 'carousel', label: 'Today（カルーセル）' },
	{ id: 'quick', label: 'よく使うアプリ' },
	{ id: 'calendar', label: 'カレンダー' },
	{ id: 'plan', label: "Today's Plan" },
	{ id: 'focus', label: 'Focus' },
	{ id: 'todo', label: 'Hatask ToDo' },
	{ id: 'feed', label: 'HataFeed' },
	{ id: 'support', label: 'Server Support' },
	{ id: 'login', label: 'ログイン日数' },
	{ id: 'feeling', label: 'Now Feeling' },
	{ id: 'flowers', label: 'Flowers' },
	{ id: 'meal', label: 'Meal' },
	{ id: 'reading', label: 'Hatady' },
	{ id: 'notices', label: 'Notifications' },
	{ id: 'timeline', label: 'Timeline' },
] as const;
export type HataskHomeCardId = (typeof HATASK_HOME_CARDS)[number]['id'];

/** PC の5列。画面で並べ替えるときは、この列ごとに入れ替える（利用者の裁定 2026-11-18：カラム単位） */
export const HATASK_HOME_COLUMNS = [
	{ id: 'today', label: 'Today' },
	{ id: 'plan', label: "Today's Plan" },
	{ id: 'todo', label: 'ToDo' },
	{ id: 'kiroku', label: 'きろく' },
	{ id: 'social', label: '通知とタイムライン' },
] as const;
export type HataskHomeColumnId = (typeof HATASK_HOME_COLUMNS)[number]['id'];
export const HATASK_HOME_DEFAULT_COLUMNS: readonly HataskHomeColumnId[] = HATASK_HOME_COLUMNS.map(column => column.id);

/** 既存のウィジェット（src/widgets）から選べるもの。キャンバスの9つ。id は `widget-${id}` の部品名 */
export const HATASK_HOME_WIDGETS = [
	{ id: 'digitalClock', label: '時計' },
	{ id: 'memo', label: 'メモ' },
	{ id: 'calendar', label: 'カレンダー' },
	{ id: 'onlineUsers', label: 'オンラインユーザー' },
	{ id: 'rss', label: 'RSS' },
	{ id: 'trends', label: 'トレンド' },
	{ id: 'photos', label: 'フォトギャラリー' },
	{ id: 'birthdayFollowings', label: '誕生日' },
	{ id: 'instanceInfo', label: 'サーバー情報' },
] as const;
export type HataskHomeWidgetId = (typeof HATASK_HOME_WIDGETS)[number]['id'];
export const HATASK_HOME_WIDGET_LIMIT = 2;

export type HataskHomeLayout = {
	hidden: HataskHomeCardId[];
	columns: HataskHomeColumnId[];
	widgets: HataskHomeWidgetId[];
	/** ウィジェットごとの設定（既存のウィジェットの updateProps の中身） */
	widgetData: Partial<Record<HataskHomeWidgetId, Record<string, unknown>>>;
	/** Hatask が暗いテーマのとき、Hatady・HataFeed も暗くする（キャンバスの既定はオン） */
	darkSync: boolean;
};

const object = (value: unknown): Record<string, unknown> => value != null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const isCard = (value: unknown): value is HataskHomeCardId => HATASK_HOME_CARDS.some(card => card.id === value);
const isColumn = (value: unknown): value is HataskHomeColumnId => HATASK_HOME_COLUMNS.some(column => column.id === value);
const isWidget = (value: unknown): value is HataskHomeWidgetId => HATASK_HOME_WIDGETS.some(widget => widget.id === value);

/** ウィジェットの設定の JSON が大きすぎるときは捨てる（registry の1キーを膨らませない） */
const WIDGET_DATA_MAX = 4000;

export function defaultHataskHomeLayout(): HataskHomeLayout {
	return { hidden: [], columns: [...HATASK_HOME_DEFAULT_COLUMNS], widgets: ['digitalClock', 'memo'], widgetData: {}, darkSync: true };
}

/** 読めない値は既定に戻す。列は5つとも1回ずつ（足りない列は既定の順で後ろに足す）。ウィジェットは2つまで */
export function normalizeHataskHomeLayout(value: unknown): HataskHomeLayout {
	const raw = object(value);
	const fallback = defaultHataskHomeLayout();
	const hidden = [...new Set((Array.isArray(raw.hidden) ? raw.hidden : []).filter(isCard))];
	const columns = [...new Set((Array.isArray(raw.columns) ? raw.columns : []).filter(isColumn))];
	for (const id of HATASK_HOME_DEFAULT_COLUMNS) if (!columns.includes(id)) columns.push(id);
	const widgets = Array.isArray(raw.widgets) ? [...new Set(raw.widgets.filter(isWidget))].slice(0, HATASK_HOME_WIDGET_LIMIT) : fallback.widgets;
	const widgetData: HataskHomeLayout['widgetData'] = {};
	for (const [id, data] of Object.entries(object(raw.widgetData))) {
		if (!isWidget(id) || data == null || typeof data !== 'object' || Array.isArray(data)) continue;
		try {
			if (JSON.stringify(data).length <= WIDGET_DATA_MAX) widgetData[id] = data as Record<string, unknown>;
		} catch { /* 循環などで書き出せない値は捨てる */ }
	}
	return { hidden, columns, widgets, widgetData, darkSync: raw.darkSync !== false };
}

export function isHataskHomeCardShown(layout: HataskHomeLayout, id: HataskHomeCardId): boolean {
	return !layout.hidden.includes(id);
}

export function toggleHataskHomeCard(layout: HataskHomeLayout, id: HataskHomeCardId): HataskHomeLayout {
	const hidden = layout.hidden.includes(id) ? layout.hidden.filter(item => item !== id) : [...layout.hidden, id];
	return { ...layout, hidden };
}

/** 2つ選んでいるときは、選んでいないものを足せない（どれかを外してから選ぶ） */
export function toggleHataskHomeWidget(layout: HataskHomeLayout, id: HataskHomeWidgetId): HataskHomeLayout {
	if (layout.widgets.includes(id)) return { ...layout, widgets: layout.widgets.filter(item => item !== id) };
	if (layout.widgets.length >= HATASK_HOME_WIDGET_LIMIT) return layout;
	return { ...layout, widgets: [...layout.widgets, id] };
}

/** 列を入れ替える（キャンバスのドラッグと同じく、つかんだ列と落とした列の位置を交換する） */
export function swapHataskHomeColumns(layout: HataskHomeLayout, from: HataskHomeColumnId, to: HataskHomeColumnId): HataskHomeLayout {
	if (from === to) return layout;
	const columns = [...layout.columns];
	const a = columns.indexOf(from), b = columns.indexOf(to);
	if (a < 0 || b < 0) return layout;
	[columns[a], columns[b]] = [columns[b], columns[a]];
	return { ...layout, columns };
}

/** キーボード用：列を左右へ1つ動かす */
export function moveHataskHomeColumn(layout: HataskHomeLayout, id: HataskHomeColumnId, delta: -1 | 1): HataskHomeLayout {
	const index = layout.columns.indexOf(id);
	const target = layout.columns[index + delta];
	return index < 0 || !target ? layout : swapHataskHomeColumns(layout, id, target);
}

export function isDefaultHataskHomeColumns(layout: HataskHomeLayout): boolean {
	return layout.columns.every((id, index) => id === HATASK_HOME_DEFAULT_COLUMNS[index]);
}

/** Hatady・HataFeed を暗くするか。新しいテーマが暗い系で、ダーク連動がオンのとき */
export function hataskHomeDarkSync(layout: HataskHomeLayout, look: HataLookTheme | null | undefined): boolean {
	return layout.darkSync && look != null && !isLightHataLook(look);
}

/**
 * Hatady・HataFeed の表示に使うテーマ。保存したテーマは変えず、表示だけ差し替える。
 * 明るいテーマ（ライト・ペーパー）と本体の明暗に従うテーマ（hataskey）は暗くし、もともと暗いもの（ダーク・エスプレッソ）はそのまま。
 */
export function hataDarkSyncedTheme<T extends string>(theme: T, forceDark: boolean): T | 'dark' {
	if (!forceDark) return theme;
	return theme === 'dark' || theme === 'espresso' ? theme : 'dark';
}

/** スマホ・デッキの1列の並び（カード名）を、表示・非表示と列の並びに合わせる */
export type HataskCompactCard = 'carousel' | 'quick' | 'login' | 'quake' | 'weekly' | 'feeling' | 'meal' | 'rsvp' | 'next' | 'stats' | 'plan' | 'focus' | 'widgets' | 'todo' | 'pair' | 'support' | 'feed' | 'notices' | 'frequent' | 'tools';
const COMPACT_TO_SETTING: Partial<Record<HataskCompactCard, HataskHomeCardId[]>> = {
	carousel: ['carousel'], quick: ['quick'], plan: ['plan'], focus: ['focus'], todo: ['todo'], feed: ['feed'], support: ['support'],
	login: ['login'], feeling: ['feeling'], weekly: ['feeling'], meal: ['meal'], notices: ['notices'],
	// おはなと Hatady は1枚の組。両方とも隠したときだけ組ごと隠す（片方だけのときは組の中で隠す）
	pair: ['flowers', 'reading'],
};
const COMPACT_COLUMN: Record<HataskCompactCard, HataskHomeColumnId> = {
	carousel: 'today', quick: 'today', stats: 'today', frequent: 'today', tools: 'today',
	plan: 'plan', rsvp: 'plan', next: 'plan', focus: 'plan', widgets: 'plan',
	todo: 'todo', feed: 'todo', support: 'todo',
	login: 'kiroku', quake: 'kiroku', weekly: 'kiroku', feeling: 'kiroku', meal: 'kiroku', pair: 'kiroku',
	notices: 'social',
};

export function hataskCompactCards(base: readonly HataskCompactCard[], layout: HataskHomeLayout): HataskCompactCard[] {
	const shown = base.filter(card => {
		if (card === 'widgets') return layout.widgets.length > 0;
		const ids = COMPACT_TO_SETTING[card];
		return !ids || ids.some(id => isHataskHomeCardShown(layout, id));
	});
	// 列を並べ替えていないときは、今までのスマホ向けの並び（キャンバス MergedMobile）のまま
	if (isDefaultHataskHomeColumns(layout)) return shown;
	const rank = (card: HataskCompactCard) => layout.columns.indexOf(COMPACT_COLUMN[card]);
	return shown.map((card, index) => ({ card, index })).sort((a, b) => rank(a.card) - rank(b.card) || a.index - b.index).map(item => item.card);
}

/**
 * 統合ホームの Timeline のカラムの中で開くプロフィールの住所か。/@user・/@user@host（末尾の / と ?・# は許す）。
 * プロフィールの中のタブ（/@user/notes など）や、ほかの住所は null（今までどおりの画面へ）。
 */
export function hataProfileAcctFromPath(path: string): string | null {
	const match = /^\/@([^/?#@]+(?:@[^/?#@]+)?)\/?(?:[?#].*)?$/u.exec(path);
	if (!match) return null;
	try { return decodeURIComponent(match[1]); } catch { return null; }
}
