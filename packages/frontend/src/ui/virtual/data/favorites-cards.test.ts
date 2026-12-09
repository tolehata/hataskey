/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お気に入りの柱に積むカード（設計 6.5.2。モック ui/favorites-page.js の SP_CARDS）。本物の Hatask のホームのスマホの 1 列のカードから選ぶ。
// 選んだカードだけの 1 列のホームの並び（homeLayout）と、UI V だけのホームの値（vStorage）を作る。
import { beforeEach, describe, expect, test } from 'vitest';
import {
	FAVORITE_AVAILABLE,
	FAVORITE_CARDS,
	FAVORITES_HOME_KEY,
	favoriteCardNames,
	favoriteCards,
	favoriteName,
	favoritesHomeLayout,
	loadFavoritesHome,
	saveFavoritesHome,
} from './favorites-cards.js';
import type { VStorage } from '../world-types.js';
import type { HataskCompactCard } from '@/utility/hatask-home-layout.js';
import { HATASK_COMPACT_HEADINGS, HATASK_HOME_CARDS, HATASK_HOME_SLOTS, defaultHataskHomeLayout, hataskCompactCards } from '@/utility/hatask-home-layout.js';

/** 本物のスマホの 1 列（HataskNewHome.vue の HTN_COMPACT_MOBILE） */
const MOBILE: HataskCompactCard[] = ['carousel', 'quick', 'login', 'quake', 'weekly', 'meal', 'rsvp', 'next', 'stats', 'plan', 'focus', 'widgets', 'todo', 'pair', 'support', 'feed', 'notices', 'tools'];

let store: Map<string, string>;
const storage: VStorage = {
	getItem: k => store.get(k) ?? null,
	setItem: (k, v) => { store.set(k, v); },
	removeItem: k => { store.delete(k); },
};

beforeEach(() => {
	store = new Map();
});

describe('選べるカード', () => {
	test('モックで選べた 15 枚（SP_CARDS の順）。名前は本物のホームのカードの名前（HATASK_HOME_SLOTS の id）', () => {
		expect(FAVORITE_AVAILABLE).toEqual(['quick', 'login', 'feeling', 'meal', 'calendar', 'stats', 'plan', 'focus', 'widgets', 'todo', 'flowers', 'reading', 'feed', 'notices', 'frequent']);
		const slots = HATASK_HOME_SLOTS.map(s => s.id as string);
		for (const id of FAVORITE_AVAILABLE) expect(slots).toContain(id);
	});

	test('本物のスマホの 1 列のカードに読み替える（calendar は Next Task、feeling は Weekly Feeling、frequent は Hataskey App、おはなと Hatady は組）', () => {
		const compact = Object.fromEntries(FAVORITE_CARDS.map(c => [c.id, c.compact]));
		expect(compact).toMatchObject({ calendar: 'next', feeling: 'weekly', frequent: 'tools', flowers: 'pair', reading: 'pair', todo: 'todo', stats: 'stats' });
		for (const c of FAVORITE_CARDS) expect(MOBILE).toContain(c.compact);
	});

	test('絵は Tabler の ti-*', () => {
		for (const c of FAVORITE_CARDS) expect(c.icon).toMatch(/^ti-[a-z0-9-]+$/);
	});

	test('名前は、お気に入りのページでそのカードが見出しに出す字と同じ出どころ（HATASK_COMPACT_HEADINGS）。見出しのないカードだけ HATASK_HOME_SLOTS の label', () => {
		for (const id of FAVORITE_AVAILABLE) {
			const heading = (HATASK_COMPACT_HEADINGS as Record<string, string | undefined>)[id];
			expect(favoriteName(id)).toBe(heading ?? HATASK_HOME_SLOTS.find(s => s.id === id)!.label);
		}
		// 見出しのないカード（よく使うアプリの段・ログイン日数・ウィジェット）は今までの名前のまま
		for (const id of ['quick', 'login', 'widgets']) {
			expect((HATASK_COMPACT_HEADINGS as Record<string, string | undefined>)[id]).toBeUndefined();
			expect(favoriteName(id)).toBe(HATASK_HOME_SLOTS.find(s => s.id === id)!.label);
		}
		// 札と見出しが食い違っていた 4 枚（モックの帯と同じ字）
		expect(favoriteCardNames(null)).toEqual(['Next Task', 'Hatask ToDo', 'Weekly Feeling', 'Flowers']);
		expect(favoriteCardNames(['stats', 'nope'])).toEqual(['This Week']);
	});

	test('輪の項目の cards を、選べるカードだけの重ならない 4 枚までにする。null・空・読めない値は既定の 4 枚', () => {
		expect(favoriteCards(null)).toEqual(['calendar', 'todo', 'feeling', 'flowers']);
		expect(favoriteCards([])).toEqual(['calendar', 'todo', 'feeling', 'flowers']);
		expect(favoriteCards('broken')).toEqual(['calendar', 'todo', 'feeling', 'flowers']);
		expect(favoriteCards(['stats', 'carousel', 'stats', 'meal', 'plan', 'focus', 'todo'])).toEqual(['stats', 'meal', 'plan', 'focus']);
	});
});

describe('選んだカードだけの 1 列のホームの並び', () => {
	test('本物のスマホの 1 列に、選んだカードだけを選んだ順に出す（いつも出る Next Task・This Week・Hataskey App も、選ばなければ出ない）', () => {
		const layout = favoritesHomeLayout(defaultHataskHomeLayout(), ['todo', 'calendar', 'feeling', 'flowers']);
		expect(hataskCompactCards(MOBILE, layout)).toEqual(['todo', 'next', 'weekly', 'pair']);
		expect(hataskCompactCards(MOBILE, favoritesHomeLayout(defaultHataskHomeLayout(), ['frequent', 'stats']))).toEqual(['tools', 'stats']);
	});

	test('おはなだけ選ぶと、組の Hatady は隠す。両方選ぶと、先に選んだ位置に組で 1 つ', () => {
		const one = favoritesHomeLayout(defaultHataskHomeLayout(), ['flowers', 'todo']);
		expect(one.hidden).toContain('reading');
		expect(one.hidden).not.toContain('flowers');
		expect(hataskCompactCards(MOBILE, one)).toEqual(['pair', 'todo']);
		const both = favoritesHomeLayout(defaultHataskHomeLayout(), ['reading', 'todo', 'flowers']);
		expect(both.hidden).not.toContain('reading');
		expect(both.hidden).not.toContain('flowers');
		expect(hataskCompactCards(MOBILE, both)).toEqual(['pair', 'todo']);
	});

	test('選んでいないホームのカードは隠す（設定の「表示するカラム」の名前で）', () => {
		const layout = favoritesHomeLayout(defaultHataskHomeLayout(), ['meal']);
		expect(layout.hidden).toEqual(HATASK_HOME_CARDS.map(c => c.id).filter(id => id !== 'meal'));
	});

	test('ウィジェットは、選んだときだけ土台のウィジェットを出す（土台が空なら既定の時計とメモ）', () => {
		const base = { ...defaultHataskHomeLayout(), widgets: ['rss' as const], widgetData: { rss: { url: 'x' } } };
		expect(favoritesHomeLayout(base, ['todo']).widgets).toEqual([]);
		const chosen = favoritesHomeLayout(base, ['widgets']);
		expect(chosen.widgets).toEqual(['rss']);
		expect(chosen.widgetData).toEqual({ rss: { url: 'x' } });
		expect(hataskCompactCards(MOBILE, chosen)).toEqual(['widgets']);
		expect(favoritesHomeLayout({ ...base, widgets: [] }, ['widgets']).widgets).toEqual(defaultHataskHomeLayout().widgets);
	});
});

describe('UI V だけのホームの値（vStorage）', () => {
	test('保存がなければ本物のホームの既定。読めない値も既定', () => {
		expect(loadFavoritesHome(storage)).toEqual(defaultHataskHomeLayout());
		store.set(FAVORITES_HOME_KEY, '{broken');
		expect(loadFavoritesHome(storage)).toEqual(defaultHataskHomeLayout());
	});

	test('中のウィジェットの設定だけを、UI V の鍵に保存する（選んだカードの並び・隠す・only は保存しない）', () => {
		const base = loadFavoritesHome(storage);
		const shown = favoritesHomeLayout(base, ['widgets', 'todo']);
		const next = saveFavoritesHome(storage, base, { ...shown, widgetData: { memo: { text: 'やること' } } });
		expect(next).toEqual({ ...defaultHataskHomeLayout(), widgetData: { memo: { text: 'やること' } } });
		expect(FAVORITES_HOME_KEY).toBe('favorites-home');
		expect(JSON.parse(store.get(FAVORITES_HOME_KEY)!)).toEqual(next);
		expect(loadFavoritesHome(storage)).toEqual(next);
		expect(store.size).toBe(1);
	});
});
