/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { describe, expect, test } from 'vitest';
import {
	HATASK_HOME_CARDS, HATASK_HOME_DEFAULT_COLUMNS, HATASK_HOME_WIDGETS,
	defaultHataskHomeLayout, hataDarkSyncedTheme, hataProfileAcctFromPath, hataskCompactCards, hataskHomeDarkSync,
	isDefaultHataskHomeColumns, isHataskHomeCardShown, moveHataskHomeColumn, normalizeHataskHomeLayout,
	swapHataskHomeColumns, toggleHataskHomeCard, toggleHataskHomeWidget,
} from './hatask-home-layout.js';
import type { HataskCompactCard } from './hatask-home-layout.js';

describe('統合ホームの配置（段階⑥）', () => {
	test('既定はキャンバスどおり：全部表示・5列の既定の順・時計とメモ・ダーク連動オン', () => {
		expect(HATASK_HOME_CARDS).toHaveLength(15);
		expect(HATASK_HOME_WIDGETS).toHaveLength(9);
		expect(defaultHataskHomeLayout()).toEqual({ hidden: [], columns: ['today', 'plan', 'todo', 'kiroku', 'social'], widgets: ['digitalClock', 'memo'], widgetData: {}, darkSync: true });
		expect(normalizeHataskHomeLayout(undefined)).toEqual(defaultHataskHomeLayout());
		expect(normalizeHataskHomeLayout('broken')).toEqual(defaultHataskHomeLayout());
	});

	test('壊れた値を直す：知らない名前・重複は捨て、列は5つとも1回ずつ、ウィジェットは2つまで', () => {
		const layout = normalizeHataskHomeLayout({
			hidden: ['todo', 'todo', 'nope', 3],
			columns: ['social', 'social', 'x', 'plan'],
			widgets: ['rss', 'memo', 'trends', 'bogus'],
			widgetData: { memo: { height: 100 }, bogus: { a: 1 }, rss: [1, 2], trends: { big: 'x'.repeat(5000) } },
			darkSync: false,
		});
		expect(layout.hidden).toEqual(['todo']);
		expect(layout.columns).toEqual(['social', 'plan', 'today', 'todo', 'kiroku']);
		expect(layout.widgets).toEqual(['rss', 'memo']);
		expect(layout.widgetData).toEqual({ memo: { height: 100 } });
		expect(layout.darkSync).toBe(false);
		// 空の配列は「ウィジェットなし」として残す（既定に戻さない）
		expect(normalizeHataskHomeLayout({ widgets: [] }).widgets).toEqual([]);
	});

	test('表示・非表示とウィジェットの切り替え。2つ選んでいるときは3つ目を足せない', () => {
		const base = defaultHataskHomeLayout();
		const hidden = toggleHataskHomeCard(base, 'meal');
		expect(isHataskHomeCardShown(hidden, 'meal')).toBe(false);
		expect(isHataskHomeCardShown(toggleHataskHomeCard(hidden, 'meal'), 'meal')).toBe(true);
		expect(toggleHataskHomeWidget(base, 'rss')).toBe(base); // 2つ選択中
		const one = toggleHataskHomeWidget(base, 'memo');
		expect(one.widgets).toEqual(['digitalClock']);
		expect(toggleHataskHomeWidget(one, 'rss').widgets).toEqual(['digitalClock', 'rss']);
	});

	test('列の入れ替え（ドラッグ）と左右への移動（キーボード）', () => {
		const base = defaultHataskHomeLayout();
		expect(isDefaultHataskHomeColumns(base)).toBe(true);
		const swapped = swapHataskHomeColumns(base, 'today', 'social');
		expect(swapped.columns).toEqual(['social', 'plan', 'todo', 'kiroku', 'today']);
		expect(isDefaultHataskHomeColumns(swapped)).toBe(false);
		expect(swapHataskHomeColumns(base, 'todo', 'todo')).toBe(base);
		expect(moveHataskHomeColumn(base, 'plan', -1).columns).toEqual(['plan', 'today', 'todo', 'kiroku', 'social']);
		expect(moveHataskHomeColumn(base, 'today', -1)).toBe(base); // 端では動かない
		expect(moveHataskHomeColumn(base, 'social', 1)).toBe(base);
		expect(HATASK_HOME_DEFAULT_COLUMNS).toEqual(['today', 'plan', 'todo', 'kiroku', 'social']);
	});

	test('ダーク連動：暗い系のテーマでオンのときだけ。表示のテーマは明るいものだけ暗くする', () => {
		const base = defaultHataskHomeLayout();
		expect(hataskHomeDarkSync(base, 'night')).toBe(true);
		expect(hataskHomeDarkSync(base, 'opal')).toBe(false);
		expect(hataskHomeDarkSync(base, null)).toBe(false);
		expect(hataskHomeDarkSync({ ...base, darkSync: false }, 'night')).toBe(false);
		expect(hataDarkSyncedTheme('light', true)).toBe('dark');
		expect(hataDarkSyncedTheme('paper', true)).toBe('dark');
		expect(hataDarkSyncedTheme('hataskey', true)).toBe('dark');
		expect(hataDarkSyncedTheme('espresso', true)).toBe('espresso');
		expect(hataDarkSyncedTheme('dark', true)).toBe('dark');
		expect(hataDarkSyncedTheme('paper', false)).toBe('paper'); // 陽性対照: オフなら変えない
	});

	test('スマホ・デッキの並び：隠したカードを除き、列を並べ替えたときだけ列の順に寄せる', () => {
		const base: HataskCompactCard[] = ['carousel', 'quick', 'login', 'meal', 'plan', 'focus', 'widgets', 'todo', 'pair', 'feed', 'notices'];
		const layout = defaultHataskHomeLayout();
		expect(hataskCompactCards(base, layout)).toEqual(base);
		expect(hataskCompactCards(base, { ...layout, widgets: [] })).not.toContain('widgets');
		// おはなと Hatady は組。片方だけ隠しても組は残し、両方隠したら組ごと消す
		const flowersHidden = toggleHataskHomeCard(layout, 'flowers');
		expect(hataskCompactCards(base, flowersHidden)).toContain('pair');
		expect(hataskCompactCards(base, toggleHataskHomeCard(flowersHidden, 'reading'))).not.toContain('pair');
		const reordered = swapHataskHomeColumns(layout, 'today', 'social');
		expect(hataskCompactCards(base, reordered)).toEqual(['notices', 'plan', 'focus', 'widgets', 'todo', 'feed', 'login', 'meal', 'pair', 'carousel', 'quick']);
	});

	test('プロフィールの住所だけを受け取る', () => {
		expect(hataProfileAcctFromPath('/@alice')).toBe('alice');
		expect(hataProfileAcctFromPath('/@alice@example.com')).toBe('alice@example.com');
		expect(hataProfileAcctFromPath('/@alice/')).toBe('alice');
		expect(hataProfileAcctFromPath('/@alice?tab=notes')).toBe('alice');
		expect(hataProfileAcctFromPath('/@alice/notes')).toBeNull();
		expect(hataProfileAcctFromPath('/notes/abc')).toBeNull();
		expect(hataProfileAcctFromPath('/')).toBeNull();
	});
});
