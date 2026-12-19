/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// 旗鯖fork: Hatask 統合の段階⑥。統合ホーム（components/hatask/HataskNewHome.vue）の配置の設定。
// カードの表示・非表示、PC の5列の並び（列ごとに入れ替える）、ウィジェット2つ、Hatady・HataFeed のダーク連動。
// 保存先は HataGoes の registry（scope ['client', 'hatagoes'] の key 'homeV4'。utility/hatagoes-preferences.ts）。
// 見た目の正本はキャンバス MergedPC の「Home」の設定（表示するカラム・ウィジェット・ダーク連動・画面で並べ替える）。

import type { HataLookInput } from './hata-look.js';
import { isLightHataLook } from './hata-look.js';
import { i18n } from '@/i18n.js';
const layoutCopy = i18n.ts._hata._hatask._homeLayout;

/** 設定の「表示するカラム」に並べるカード。並びはキャンバスどおり */
export const HATASK_HOME_CARDS = [
	{ id: 'carousel', label: layoutCopy.carousel },
	{ id: 'quick', label: layoutCopy.quickApps },
	{ id: 'calendar', label: layoutCopy.calendar },
	{ id: 'plan', label: "Today's Plan" },
	{ id: 'focus', label: 'Focus' },
	{ id: 'todo', label: 'Hatask ToDo' },
	{ id: 'feed', label: 'HataFeed' },
	{ id: 'support', label: 'Server Support' },
	{ id: 'login', label: layoutCopy.loginDays },
	{ id: 'feeling', label: 'Now Feeling' },
	{ id: 'flowers', label: 'Flowers' },
	{ id: 'meal', label: 'Meal' },
	{ id: 'reading', label: 'Hatady' },
	{ id: 'notices', label: 'Notifications' },
	{ id: 'timeline', label: 'Timeline' },
] as const;
export type HataskHomeCardId = (typeof HATASK_HOME_CARDS)[number]['id'];

/**
 * PC の5列。はじめの並び（どの列にどのカードがあるか）の土台。
 * 2026-11-18 の裁定では列ごとに入れ替えていたが、2026-11-29 の利用者の指示で、カード1枚ずつを好きな列の好きな位置へ動かす形にした（下の placement）。
 * 列の順番（columns）は、前に保存した配置の読み替えと、スマホ・デッキの並び（今までどおり）にだけ使う。
 */
export const HATASK_HOME_COLUMNS = [
	{ id: 'today', label: 'Today' },
	{ id: 'plan', label: "Today's Plan" },
	{ id: 'todo', label: 'ToDo' },
	{ id: 'kiroku', label: layoutCopy.kiroku },
	{ id: 'social', label: layoutCopy.notificationsTimeline },
] as const;
export type HataskHomeColumnId = (typeof HATASK_HOME_COLUMNS)[number]['id'];
export const HATASK_HOME_DEFAULT_COLUMNS: readonly HataskHomeColumnId[] = HATASK_HOME_COLUMNS.map(column => column.id);

/**
 * 旗鯖fork(2026-11-29 利用者の指示): PC の統合ホームで、1枚ずつ動かせるカード。
 * カルーセル（日付のカード）は1列目のいちばん上に固定なので、ここには入れない。
 * 参加確認（rsvp）・地震（quake）のように、あるときだけ出るカードも置き場所は持つ。ウィジェットは2つで1枚。
 */
export const HATASK_HOME_SLOTS = [
	{ id: 'quick', label: layoutCopy.quickApps },
	{ id: 'calendar', label: layoutCopy.calendar },
	{ id: 'stats', label: 'This Week' },
	{ id: 'frequent', label: 'Frequent' },
	{ id: 'plan', label: "Today's Plan" },
	{ id: 'rsvp', label: 'Invitations' },
	{ id: 'focus', label: 'Focus' },
	{ id: 'widgets', label: layoutCopy.widgets },
	{ id: 'todo', label: 'Hatask ToDo' },
	{ id: 'feed', label: 'HataFeed' },
	{ id: 'support', label: 'Server Support' },
	{ id: 'login', label: layoutCopy.loginDays },
	{ id: 'feeling', label: 'Now Feeling' },
	{ id: 'flowers', label: 'Flowers' },
	{ id: 'quake', label: '地震・津波' },
	{ id: 'meal', label: 'Meal' },
	{ id: 'reading', label: 'Hatady' },
	{ id: 'notices', label: 'Notifications' },
	{ id: 'timeline', label: 'Timeline' },
] as const;
export type HataskHomeSlotId = (typeof HATASK_HOME_SLOTS)[number]['id'];

/**
 * スマホの 1 列（お気に入りのページ・シェルのスマホの Today）で、カードが見出しに出す字。HataskNewHome・HataskHomeExtra の見出しと、
 * UI V のお気に入りの札の名前（favoriteName）が、この 1 つの出どころを使う。見出しを出さないカード
 * （よく使うアプリの段 quick・ログイン日数 login・ウィジェット widgets）は入れない（札の名前は HATASK_HOME_SLOTS の label）。
 * PC の列の見出し（Now Feeling・Frequent）とは別
 */
export const HATASK_COMPACT_HEADINGS = {
	calendar: 'Next Task',
	stats: 'This Week',
	plan: "Today's Plan",
	focus: 'Focus',
	todo: 'Hatask ToDo',
	feed: 'HataFeed',
	feeling: 'Weekly Feeling',
	flowers: 'Flowers',
	meal: 'Meal',
	reading: 'Hatady',
	notices: 'Notifications',
	frequent: 'Hataskey App',
} as const satisfies Partial<Record<HataskHomeSlotId, string>>;
export type HataskHomePlacement = HataskHomeSlotId[][];

/** はじめの並び（今までの5列の中身と同じ） */
const DEFAULT_COLUMN_SLOTS: Record<HataskHomeColumnId, readonly HataskHomeSlotId[]> = {
	today: ['quick', 'calendar', 'stats', 'frequent'],
	plan: ['plan', 'rsvp', 'focus', 'widgets'],
	todo: ['todo', 'feed', 'support'],
	kiroku: ['login', 'feeling', 'flowers', 'quake', 'meal', 'reading'],
	social: ['notices', 'timeline'],
};
export const HATASK_HOME_COLUMN_COUNT = HATASK_HOME_COLUMNS.length;

/** 既存のウィジェット（src/widgets）から選べるもの。キャンバスの9つ。id は `widget-${id}` の部品名 */
export const HATASK_HOME_WIDGETS = [
	{ id: 'digitalClock', label: layoutCopy.clock },
	{ id: 'memo', label: layoutCopy.memo },
	{ id: 'calendar', label: layoutCopy.calendar },
	{ id: 'onlineUsers', label: layoutCopy.onlineUsers },
	{ id: 'rss', label: 'RSS' },
	{ id: 'trends', label: layoutCopy.trends },
	{ id: 'photos', label: layoutCopy.photoGallery },
	{ id: 'birthdayFollowings', label: layoutCopy.birthdays },
	{ id: 'instanceInfo', label: layoutCopy.serverInfo },
] as const;
export type HataskHomeWidgetId = (typeof HATASK_HOME_WIDGETS)[number]['id'];
export const HATASK_HOME_WIDGET_LIMIT = 2;

export type HataskHomeLayout = {
	hidden: HataskHomeCardId[];
	columns: HataskHomeColumnId[];
	/** PC のカード1枚ずつの置き場所（列ごとの、上からの並び）。null は、まだ動かしていない（列の順番から作る） */
	placement: HataskHomePlacement | null;
	widgets: HataskHomeWidgetId[];
	/** ウィジェットごとの設定（既存のウィジェットの updateProps の中身） */
	widgetData: Partial<Record<HataskHomeWidgetId, Record<string, unknown>>>;
	/** Hatask が暗いテーマのとき、Hatady・HataFeed も暗くする（キャンバスの既定はオン） */
	darkSync: boolean;
	/**
	 * 旗鯖fork(2026-12-08 Hataskey UI V のお気に入り): スマホ・デッキの並びに出すカードを、この並びのカードだけ・この順にする。
	 * UI V のお気に入りの柱（選んだカードだけの1列）が渡すだけで、保存しない（normalizeHataskHomeLayout は写さない）。ふだんのホームでは省く
	 */
	only?: readonly HataskCompactCard[] | null;
};

const object = (value: unknown): Record<string, unknown> => value != null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const isCard = (value: unknown): value is HataskHomeCardId => HATASK_HOME_CARDS.some(card => card.id === value);
const isColumn = (value: unknown): value is HataskHomeColumnId => HATASK_HOME_COLUMNS.some(column => column.id === value);
const isWidget = (value: unknown): value is HataskHomeWidgetId => HATASK_HOME_WIDGETS.some(widget => widget.id === value);

/** ウィジェットの設定の JSON が大きすぎるときは捨てる（registry の1キーを膨らませない） */
const WIDGET_DATA_MAX = 4000;

const isSlot = (value: unknown): value is HataskHomeSlotId => HATASK_HOME_SLOTS.some(slot => slot.id === value);

export function defaultHataskHomeLayout(): HataskHomeLayout {
	return { hidden: [], columns: [...HATASK_HOME_DEFAULT_COLUMNS], placement: null, widgets: ['digitalClock', 'memo'], widgetData: {}, darkSync: true };
}

/**
 * 保存した置き場所を整える。知らないカード・重なりは捨て、列は5本にそろえる（多い分は最後の列へ寄せる）。
 * 足りないカード（あとから増えたカードなど）は、はじめの並びで居た列の下へ足す。読めない値は null（まだ動かしていない）。
 */
function normalizePlacement(value: unknown): HataskHomePlacement | null {
	if (!Array.isArray(value)) return null;
	const seen = new Set<HataskHomeSlotId>();
	const placement: HataskHomePlacement = Array.from({ length: HATASK_HOME_COLUMN_COUNT }, () => []);
	value.forEach((column, index) => {
		for (const id of Array.isArray(column) ? column : []) {
			if (!isSlot(id) || seen.has(id)) continue;
			seen.add(id);
			placement[Math.min(index, HATASK_HOME_COLUMN_COUNT - 1)].push(id);
		}
	});
	HATASK_HOME_DEFAULT_COLUMNS.forEach((column, index) => {
		for (const id of DEFAULT_COLUMN_SLOTS[column]) if (!seen.has(id)) placement[index].push(id);
	});
	return placement;
}

/**
 * PC でいま使う置き場所。動かしていなければ、列の順番（前の「列ごとに入れ替える」で保存した値）から作る。
 * カルーセルはここに入らない（いつも1列目のいちばん上）。
 */
export function hataskHomePlacement(layout: HataskHomeLayout): HataskHomePlacement {
	return layout.placement ? layout.placement.map(column => [...column]) : layout.columns.map(column => [...DEFAULT_COLUMN_SLOTS[column]]);
}

export function isDefaultHataskHomePlacement(layout: HataskHomeLayout): boolean {
	return JSON.stringify(hataskHomePlacement(layout)) === JSON.stringify(HATASK_HOME_DEFAULT_COLUMNS.map(column => DEFAULT_COLUMN_SLOTS[column]));
}

/** カードを、列 column の上から index 番目へ動かす（index は、動かすカードを抜いたあとの並びでの位置。範囲の外は端に寄せる） */
export function moveHataskHomeCard(layout: HataskHomeLayout, id: HataskHomeSlotId, column: number, index: number): HataskHomeLayout {
	if (!Number.isInteger(column) || column < 0 || column >= HATASK_HOME_COLUMN_COUNT) return layout;
	const placement = hataskHomePlacement(layout);
	const from = placement.findIndex(items => items.includes(id));
	if (from < 0) return layout;
	const fromIndex = placement[from].indexOf(id);
	placement[from].splice(fromIndex, 1);
	const at = Math.max(0, Math.min(placement[column].length, Number.isFinite(index) ? Math.round(index) : placement[column].length));
	if (from === column && at === fromIndex) return layout;
	placement[column].splice(at, 0, id);
	return { ...layout, placement };
}

/** カードを、列 column の中で、ref のカードの上（after なら下）へ動かす。ref が無ければ列のいちばん下へ（ドラッグで落としたとき） */
export function placeHataskHomeCard(layout: HataskHomeLayout, id: HataskHomeSlotId, column: number, ref: { id: HataskHomeSlotId; after: boolean } | null): HataskHomeLayout {
	if (!Number.isInteger(column) || column < 0 || column >= HATASK_HOME_COLUMN_COUNT) return layout;
	const items = hataskHomePlacement(layout)[column].filter(item => item !== id);
	const at = ref ? items.indexOf(ref.id) : -1;
	return moveHataskHomeCard(layout, id, column, at < 0 ? items.length : at + (ref?.after ? 1 : 0));
}

/**
 * キーボード用：上下は列の中で1つ、左右は隣の列の同じ高さへ（隣の列が短ければいちばん下へ）。動かせない端ではそのまま。
 * visible は、いま画面に出ているカード（設定で隠したカードは、上下・高さを数えるときに飛ばす）。
 */
export function nudgeHataskHomeCard(layout: HataskHomeLayout, id: HataskHomeSlotId, direction: 'up' | 'down' | 'left' | 'right', visible: (id: HataskHomeSlotId) => boolean = () => true): HataskHomeLayout {
	const placement = hataskHomePlacement(layout);
	const column = placement.findIndex(items => items.includes(id));
	if (column < 0) return layout;
	const shown = placement.map(items => items.filter(item => item === id || visible(item)));
	const index = shown[column].indexOf(id);
	if (direction === 'up') return index === 0 ? layout : placeHataskHomeCard(layout, id, column, { id: shown[column][index - 1], after: false });
	if (direction === 'down') return index === shown[column].length - 1 ? layout : placeHataskHomeCard(layout, id, column, { id: shown[column][index + 1], after: true });
	const target = column + (direction === 'left' ? -1 : 1);
	if (target < 0 || target >= HATASK_HOME_COLUMN_COUNT) return layout;
	const neighbor = shown[target][index];
	return placeHataskHomeCard(layout, id, target, neighbor ? { id: neighbor, after: false } : null);
}

/** はじめの並びに戻す（列ごとに入れ替えていた前の設定も、はじめの順に戻す） */
export function resetHataskHomePlacement(layout: HataskHomeLayout): HataskHomeLayout {
	return { ...layout, placement: null, columns: [...HATASK_HOME_DEFAULT_COLUMNS] };
}

/**
 * 画面の高さに入りきらない列のカードを、隣の列へ送る（表示だけ。保存した置き場所は変えない）。
 * need はカードがどうしても要る高さ（伸び縮みするカードは一番小さいとき）、capacity は1列に入る高さ、fixed は列ごとにはじめから使っている高さ（1列目のカルーセル）。
 * 左の列から順に、入りきらない列のいちばん下のカードを右隣の列のいちばん下へ送る。右端の列が入りきらないときは、空きのある左隣へ戻す。
 * 列に1枚だけのカードは送らない（どこへ送っても入らないので、その列の中でスクロールする）。高さの分からないカードは 0 として扱う。
 */
export function planHataskHomeOverflow(placement: HataskHomePlacement, options: { need: (id: HataskHomeSlotId) => number; capacity: number; gap: number; fixed?: readonly number[] }): HataskHomePlacement {
	const columns = placement.map(column => [...column]);
	const { need, capacity, gap } = options;
	if (!(capacity > 0)) return columns;
	// 高さ 0 のカード（いまは出ていないカード）は、間隔も取らない
	const used = (index: number, items: readonly HataskHomeSlotId[] = columns[index]): number => {
		const heights = items.map(need).filter(height => height > 0);
		const fixed = options.fixed?.[index] ?? 0;
		const count = heights.length + (fixed > 0 ? 1 : 0);
		return fixed + heights.reduce((sum, height) => sum + height, 0) + Math.max(0, count - 1) * gap;
	};
	const visible = (index: number): number => columns[index].filter(id => need(id) > 0).length;
	const last = columns.length - 1;
	for (let index = 0; index < last; index++) {
		while (used(index) > capacity + 0.5 && visible(index) > 1) columns[index + 1].push(columns[index].pop()!);
	}
	for (let index = last; index > 0; index--) {
		while (used(index) > capacity + 0.5 && visible(index) > 1) {
			const moving = columns[index][columns[index].length - 1];
			if (used(index - 1, [...columns[index - 1], moving]) > capacity + 0.5) break;
			columns[index - 1].push(columns[index].pop()!);
		}
	}
	return columns;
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
	return { hidden, columns, placement: normalizePlacement(raw.placement), widgets, widgetData, darkSync: raw.darkSync !== false };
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

export function isDefaultHataskHomeColumns(layout: HataskHomeLayout): boolean {
	return layout.columns.every((id, index) => id === HATASK_HOME_DEFAULT_COLUMNS[index]);
}

/** Hatady・HataFeed を暗くするか。新しいテーマが暗い系で、ダーク連動がオンのとき */
export function hataskHomeDarkSync(layout: HataskHomeLayout, look: HataLookInput | null | undefined): boolean { // 旗鯖fork(2026-12-19): 当てているテーマの配色も受け取る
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
	// 旗鯖fork(2026-12-08 Hataskey UI V のお気に入り): only があれば、その並びのカードだけをその順に（隠したカードは上と同じく出さない）
	if (layout.only) return [...new Set(layout.only)].filter(card => shown.includes(card));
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
