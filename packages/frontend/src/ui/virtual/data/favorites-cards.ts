/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お気に入りの柱に積むカード（設計 6.5.2。モック ui/favorites-page.js の SP_CARDS の代わり）。
// モックはホームのスマホの写しのカードを、本物のホームのカードの名前（PC の data-home-slot）に結んでいた。
// 本物では、本物の Hatask のホームのスマホの 1 列（HataskNewHome.vue の HTN_COMPACT_MOBILE）のカードに結び、
// 選んだカードだけを選んだ順に並べたホームの並び（HataskHomeLayout の only）を HatagoesPane に渡して描く。
// 選んだカードの並びは輪の項目の cards に書く（VFavoritesPage → ringEntry）。ここは、中のホームの値（ウィジェットの設定など）を
// UI V の端末の保存（vStorage）にだけ置く。本物のホームの並び（サーバーの homeV4）は読まず、書かない。

import { normalizeFavorites } from '../logic/favorites.js';
import type { VStorage } from '../world-types.js';
import type { HataskCompactCard, HataskHomeLayout, HataskHomeSlotId } from '@/utility/hatask-home-layout.js';
import { HATASK_COMPACT_HEADINGS, HATASK_HOME_CARDS, HATASK_HOME_SLOTS, defaultHataskHomeLayout, normalizeHataskHomeLayout } from '@/utility/hatask-home-layout.js';

type FavoriteCard = {
	/** 本物のホームのカードの名前（HATASK_HOME_SLOTS の id。輪の項目の cards に書く値。モックと同じ） */
	id: HataskHomeSlotId;
	/** 本物のスマホの 1 列のカード */
	compact: HataskCompactCard;
	/** 選ぶ画面の見本の絵（Tabler） */
	icon: string;
};

/**
 * 選べるカード（モックの SP_CARDS と同じ 15 枚・同じ順）。スマホにないもの（招待・サーバー支援・地震・タイムライン）は選べない。
 * スマホのカレンダーの役は「Next Task」、ウィジェットは時計と付箋の段、よく使うアプリ（PC の Frequent）の役は「Hataskey App」。
 * おはなと Hatady は、スマホでは 2 枚並びの組（pair）。片方だけ選んだときは、もう片方を隠す。
 * 絵は、輪のページにも同じものがあるカード（カレンダー・ToDo・きもち・ごはん・おはな・Hatady・HataFeed・通知）はモックの輪の絵と同じにする。
 */
export const FAVORITE_CARDS: readonly FavoriteCard[] = [
	{ id: 'quick', compact: 'quick', icon: 'ti-apps' },
	{ id: 'login', compact: 'login', icon: 'ti-award' },
	{ id: 'feeling', compact: 'weekly', icon: 'ti-mood-smile' },
	{ id: 'meal', compact: 'meal', icon: 'ti-tools-kitchen-2' },
	{ id: 'calendar', compact: 'next', icon: 'ti-calendar' },
	{ id: 'stats', compact: 'stats', icon: 'ti-chart-bar' },
	{ id: 'plan', compact: 'plan', icon: 'ti-clock' },
	{ id: 'focus', compact: 'focus', icon: 'ti-hourglass' },
	{ id: 'widgets', compact: 'widgets', icon: 'ti-layout-dashboard' },
	{ id: 'todo', compact: 'todo', icon: 'ti-checkbox' },
	{ id: 'flowers', compact: 'pair', icon: 'ti-plant-2' },
	{ id: 'reading', compact: 'pair', icon: 'ti-book' },
	{ id: 'feed', compact: 'feed', icon: 'ti-message-circle' },
	{ id: 'notices', compact: 'notices', icon: 'ti-bell' },
	{ id: 'frequent', compact: 'tools', icon: 'ti-grid-dots' },
];

/** 選べるカードの名前（logic/favorites.js の available） */
export const FAVORITE_AVAILABLE: readonly string[] = FAVORITE_CARDS.map(card => card.id);

/** UI V だけのホームの値の鍵（vStorage） */
export const FAVORITES_HOME_KEY = 'favorites-home';

const cardOf = (id: string) => FAVORITE_CARDS.find(card => card.id === id);

/** 輪の項目の cards を、選べるカードだけの重ならない 4 枚までにする（null や空は既定の 4 枚） */
export function favoriteCards(saved: unknown): string[] {
	return normalizeFavorites(saved, [...FAVORITE_AVAILABLE]);
}

/**
 * カードの名前（選ぶ画面の帯・読み上げ）。お気に入りのページでそのカードが見出しに出す字（Next Task・Weekly Feeling など）と
 * 同じ出どころ（HATASK_COMPACT_HEADINGS。HataskNewHome・HataskHomeExtra の見出しもこれを使う）。
 * 見出しを出さないカード（quick・login・widgets）だけ、本物のホームの並べ替えの帯と同じ名前（HATASK_HOME_SLOTS の label）
 */
export function favoriteName(id: string): string {
	const heading = (HATASK_COMPACT_HEADINGS as Partial<Record<string, string>>)[id];
	return heading ?? HATASK_HOME_SLOTS.find(slot => slot.id === id)?.label ?? id;
}

/** 選んだカードの名前の並び（ページを並べる画面の、お気に入りの縮小の絵に添える。モックの cardNamesFor） */
export function favoriteCardNames(cards: readonly string[] | null): string[] {
	return favoriteCards(cards).map(favoriteName);
}

/** 選ぶ画面の見本の絵 */
export function favoriteIcon(id: string): string {
	return cardOf(id)?.icon ?? 'ti-square';
}

/**
 * 選んだカードだけを選んだ順に並べた、ホームのスマホの 1 列の並び（HatagoesPane の homeLayout）。
 * 土台（UI V だけのホームの値）のウィジェットの設定は残し、選んでいないホームのカードは隠す。
 * ウィジェットは選んだときだけ出す（土台にウィジェットがなければ、本物の既定の時計とメモ）
 */
export function favoritesHomeLayout(base: HataskHomeLayout, ids: readonly string[]): HataskHomeLayout {
	const chosen = new Set(ids);
	const only = [...new Set(ids.flatMap(id => cardOf(id)?.compact ?? []))];
	const widgets = chosen.has('widgets') ? (base.widgets.length > 0 ? base.widgets : defaultHataskHomeLayout().widgets) : [];
	return { ...base, hidden: HATASK_HOME_CARDS.map(card => card.id).filter(id => !chosen.has(id)), widgets, only };
}

/** UI V だけのホームの値を読む。保存がない・読めないときは本物のホームの既定 */
export function loadFavoritesHome(storage: VStorage): HataskHomeLayout {
	try {
		const raw = storage.getItem(FAVORITES_HOME_KEY);
		return raw == null ? defaultHataskHomeLayout() : normalizeHataskHomeLayout(JSON.parse(raw));
	} catch {
		return defaultHataskHomeLayout();
	}
}

/**
 * 中のホームが保存したい並び（HatagoesPane の saveHomeLayout）を、UI V だけのホームの値に書く。
 * 中から変わるのはウィジェットの設定（widgetData）だけなので、それだけを土台に重ねる（選んだカード・隠す・only は書かない）。
 * 書いたあとの土台を返す
 */
export function saveFavoritesHome(storage: VStorage, base: HataskHomeLayout, next: HataskHomeLayout): HataskHomeLayout {
	const saved = normalizeHataskHomeLayout({ ...base, widgetData: next.widgetData });
	storage.setItem(FAVORITES_HOME_KEY, JSON.stringify(saved));
	return saved;
}
