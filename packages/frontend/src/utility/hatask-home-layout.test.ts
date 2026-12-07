/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { describe, expect, test } from 'vitest';
import {
	HATASK_HOME_CARDS, HATASK_HOME_DEFAULT_COLUMNS, HATASK_HOME_SLOTS, HATASK_HOME_WIDGETS,
	defaultHataskHomeLayout, hataDarkSyncedTheme, hataProfileAcctFromPath, hataskCompactCards, hataskHomeDarkSync, hataskHomePlacement,
	isDefaultHataskHomeColumns, isDefaultHataskHomePlacement, isHataskHomeCardShown, moveHataskHomeCard, normalizeHataskHomeLayout, nudgeHataskHomeCard,
	planHataskHomeOverflow, resetHataskHomePlacement, toggleHataskHomeCard, toggleHataskHomeWidget,
} from './hatask-home-layout.js';
import type { HataskCompactCard, HataskHomePlacement, HataskHomeSlotId } from './hatask-home-layout.js';

const DEFAULT_PLACEMENT: HataskHomePlacement = [
	['quick', 'calendar', 'stats', 'frequent'],
	['plan', 'rsvp', 'focus', 'widgets'],
	['todo', 'feed', 'support'],
	['login', 'feeling', 'flowers', 'quake', 'meal', 'reading'],
	['notices', 'timeline'],
];

describe('統合ホームの配置（段階⑥）', () => {
	test('既定はキャンバスどおり：全部表示・5列の既定の順・時計とメモ・ダーク連動オン', () => {
		expect(HATASK_HOME_CARDS).toHaveLength(15);
		expect(HATASK_HOME_WIDGETS).toHaveLength(9);
		expect(defaultHataskHomeLayout()).toEqual({ hidden: [], columns: ['today', 'plan', 'todo', 'kiroku', 'social'], placement: null, widgets: ['digitalClock', 'memo'], widgetData: {}, darkSync: true });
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

	// 旗鯖fork(2026-11-29 利用者の指示): 列ごとの入れ替えをやめ、カード1枚ずつを好きな列の好きな位置へ動かす
	test('置き場所：はじめは今までの5列の中身。前に列を入れ替えていた人は、その見た目のまま読み替える', () => {
		const base = defaultHataskHomeLayout();
		expect(HATASK_HOME_DEFAULT_COLUMNS).toEqual(['today', 'plan', 'todo', 'kiroku', 'social']);
		expect(hataskHomePlacement(base)).toEqual(DEFAULT_PLACEMENT);
		expect(isDefaultHataskHomePlacement(base)).toBe(true);
		// カルーセルは動かせるカードに入らない（いつも1列目のいちばん上）。どのカードも1回ずつ
		expect(HATASK_HOME_SLOTS.map(slot => slot.id)).not.toContain('carousel');
		expect([...DEFAULT_PLACEMENT.flat()].sort()).toEqual(HATASK_HOME_SLOTS.map(slot => slot.id).sort());
		const swapped = normalizeHataskHomeLayout({ columns: ['social', 'plan', 'todo', 'kiroku', 'today'] });
		expect(swapped.placement).toBeNull();
		expect(hataskHomePlacement(swapped)).toEqual([DEFAULT_PLACEMENT[4], DEFAULT_PLACEMENT[1], DEFAULT_PLACEMENT[2], DEFAULT_PLACEMENT[3], DEFAULT_PLACEMENT[0]]);
		expect(isDefaultHataskHomePlacement(swapped)).toBe(false);
		expect(isDefaultHataskHomeColumns(swapped)).toBe(false);
	});

	test('カードを好きな列の好きな位置へ動かす。動かないときは同じ値を返す（保存しない）', () => {
		const base = defaultHataskHomeLayout();
		const moved = moveHataskHomeCard(base, 'focus', 3, 1);
		expect(hataskHomePlacement(moved)[1]).toEqual(['plan', 'rsvp', 'widgets']);
		expect(hataskHomePlacement(moved)[3]).toEqual(['login', 'focus', 'feeling', 'flowers', 'quake', 'meal', 'reading']);
		expect(base.placement).toBeNull(); // 元の値は書き換えない
		// 同じ列の中：index は、動かすカードを抜いたあとの並びでの位置
		expect(hataskHomePlacement(moveHataskHomeCard(base, 'plan', 1, 2))[1]).toEqual(['rsvp', 'focus', 'plan', 'widgets']);
		expect(hataskHomePlacement(moveHataskHomeCard(base, 'widgets', 1, 0))[1]).toEqual(['widgets', 'plan', 'rsvp', 'focus']);
		// 範囲の外は端に寄せる。空の列にも置ける
		expect(hataskHomePlacement(moveHataskHomeCard(base, 'todo', 4, 99))[4]).toEqual(['notices', 'timeline', 'todo']);
		const emptied = moveHataskHomeCard(moveHataskHomeCard(base, 'notices', 0, 0), 'timeline', 0, 0);
		expect(hataskHomePlacement(emptied)[4]).toEqual([]);
		expect(hataskHomePlacement(moveHataskHomeCard(emptied, 'meal', 4, 0))[4]).toEqual(['meal']);
		// 同じ場所・無い列・知らないカードはそのまま
		expect(moveHataskHomeCard(base, 'plan', 1, 0)).toBe(base);
		expect(moveHataskHomeCard(base, 'plan', 5, 0)).toBe(base);
		expect(moveHataskHomeCard(base, 'plan', -1, 0)).toBe(base);
		expect(moveHataskHomeCard(base, 'carousel' as HataskHomeSlotId, 2, 0)).toBe(base);
	});

	test('キーボード：上下は列の中、左右は隣の列の同じ高さ（短い列ならいちばん下）。端では動かない', () => {
		const base = defaultHataskHomeLayout();
		expect(hataskHomePlacement(nudgeHataskHomeCard(base, 'rsvp', 'up'))[1]).toEqual(['rsvp', 'plan', 'focus', 'widgets']);
		expect(hataskHomePlacement(nudgeHataskHomeCard(base, 'rsvp', 'down'))[1]).toEqual(['plan', 'focus', 'rsvp', 'widgets']);
		expect(nudgeHataskHomeCard(base, 'plan', 'up')).toBe(base);
		expect(nudgeHataskHomeCard(base, 'widgets', 'down')).toBe(base);
		expect(hataskHomePlacement(nudgeHataskHomeCard(base, 'rsvp', 'left'))[0]).toEqual(['quick', 'rsvp', 'calendar', 'stats', 'frequent']);
		// きろく（6枚）の5番目を右へ：右の列は2枚しか無いので、いちばん下
		expect(hataskHomePlacement(nudgeHataskHomeCard(base, 'meal', 'right'))[4]).toEqual(['notices', 'timeline', 'meal']);
		expect(nudgeHataskHomeCard(base, 'quick', 'left')).toBe(base);
		expect(nudgeHataskHomeCard(base, 'timeline', 'right')).toBe(base);
	});

	test('保存した置き場所を整える：知らないカード・重なりは捨て、足りないカードははじめの列へ、列は5本', () => {
		const layout = normalizeHataskHomeLayout({ placement: [['focus', 'focus', 'nope', 'carousel'], 'broken', ['todo'], [], ['timeline'], ['meal'], ['quick']] });
		expect(layout.placement).toHaveLength(5);
		expect(layout.placement![0]).toEqual(['focus', 'calendar', 'stats', 'frequent']);
		expect(layout.placement![1]).toEqual(['plan', 'rsvp', 'widgets']);
		expect(layout.placement![2]).toEqual(['todo', 'feed', 'support']);
		// 6本目・7本目の列にあったカードは、最後の列へ寄せる
		expect(layout.placement![4]).toEqual(['timeline', 'meal', 'quick', 'notices']);
		expect([...layout.placement!.flat()].sort()).toEqual(HATASK_HOME_SLOTS.map(slot => slot.id).sort());
		expect(normalizeHataskHomeLayout({ placement: 'broken' }).placement).toBeNull();
		// 整えた値は、もう一度整えても変わらない
		expect(normalizeHataskHomeLayout(layout).placement).toEqual(layout.placement);
	});

	test('はじめの並びに戻す（前の列の入れ替えも戻す）', () => {
		const moved = moveHataskHomeCard(normalizeHataskHomeLayout({ columns: ['social', 'plan', 'todo', 'kiroku', 'today'], hidden: ['meal'] }), 'focus', 0, 0);
		const reset = resetHataskHomePlacement(moved);
		expect(isDefaultHataskHomePlacement(reset)).toBe(true);
		expect(reset.hidden).toEqual(['meal']); // ほかの設定は変えない
	});

	test('入りきらない列のカードは隣の列へ送る（表示だけ）。元の置き場所は変えない', () => {
		const heights: Partial<Record<HataskHomeSlotId, number>> = { quick: 80, calendar: 200, stats: 120, frequent: 100, plan: 120, focus: 180, widgets: 150, todo: 120, feed: 150, support: 120, login: 80, feeling: 180, flowers: 130, meal: 120, reading: 110, notices: 150, timeline: 120 };
		const need = (id: HataskHomeSlotId) => heights[id] ?? 0; // rsvp・quake はいま出ていない
		const plan = (capacity: number, placement = DEFAULT_PLACEMENT, fixed = [150]) => planHataskHomeOverflow(placement, { need, capacity, gap: 10, fixed });
		// 十分に高い画面では、置いたとおり
		expect(plan(1000)).toEqual(DEFAULT_PLACEMENT);
		// 1列目（カルーセル150 + 80+200+120+100 + 間隔40 = 690）が 600 に入らない → いちばん下の Frequent を右隣のいちばん下へ
		const tight = plan(600);
		expect(tight[0]).toEqual(['quick', 'calendar', 'stats']);
		expect(tight[1]).toEqual(['plan', 'rsvp', 'focus', 'widgets', 'frequent']);
		expect(DEFAULT_PLACEMENT[0]).toEqual(['quick', 'calendar', 'stats', 'frequent']); // 元は変えない
		// 送った先も入らなければ、さらに右へ。右端の列が入らないときは、空きのある左隣へ戻す
		// （右端 180+180+200+120+間隔30 = 710 が 500 に入らない → Timeline、カレンダーの順に左隣へ。左隣は 150+120+200+間隔20 = 490 で収まる）
		const crowded: HataskHomePlacement = [[], [], [], ['notices'], ['feeling', 'focus', 'calendar', 'timeline']];
		expect(planHataskHomeOverflow(crowded, { need, capacity: 500, gap: 10 })).toEqual([[], [], [], ['notices', 'timeline', 'calendar'], ['feeling', 'focus']]);
		// 1枚だけの列は、入らなくても送らない（どこへ送っても入らない）
		expect(planHataskHomeOverflow([['calendar'], [], [], [], []], { need, capacity: 100, gap: 10 })).toEqual([['calendar'], [], [], [], []]);
		// どこにも空きが無ければ、右端の列に残す（その列の中でスクロールする）
		const full = planHataskHomeOverflow([['feeling'], ['focus'], ['calendar'], ['flowers', 'login'], ['notices', 'widgets']], { need, capacity: 200, gap: 10 });
		expect([full[3], full[4]]).toEqual([['flowers'], ['notices', 'widgets', 'login']]);
		// 高さが測れていないとき（capacity 0）は何もしない
		expect(plan(0)).toEqual(DEFAULT_PLACEMENT);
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
		// 前の「列ごとに入れ替える」で保存した順番は、スマホ・デッキでは今までどおり効く
		const reordered = normalizeHataskHomeLayout({ columns: ['social', 'plan', 'todo', 'kiroku', 'today'] });
		// PC でカードを動かしても、スマホ・デッキの並びは変えない（利用者の裁定 2026-11-29）
		expect(hataskCompactCards(base, moveHataskHomeCard(layout, 'focus', 4, 0))).toEqual(base);
		expect(hataskCompactCards(base, reordered)).toEqual(['notices', 'plan', 'focus', 'widgets', 'todo', 'feed', 'login', 'meal', 'pair', 'carousel', 'quick']);
	});

	// 旗鯖fork(2026-12-08 Hataskey UI V のお気に入り): 選んだカードだけの柱は、only の並びのカードだけを、その順に出す
	test('スマホの1列に only を渡すと、その並びのカードだけを、その順に出す', () => {
		const mobile: HataskCompactCard[] = ['carousel', 'quick', 'login', 'quake', 'weekly', 'meal', 'rsvp', 'next', 'stats', 'plan', 'focus', 'widgets', 'todo', 'pair', 'support', 'feed', 'notices', 'tools'];
		const layout = defaultHataskHomeLayout();
		// いつも出るカード（Next Task・This Week・Hataskey App）や、あるときだけ出るカード（Invitations・地震）も、only になければ出さない
		expect(hataskCompactCards(mobile, { ...layout, only: ['next', 'todo', 'weekly', 'pair'] })).toEqual(['next', 'todo', 'weekly', 'pair']);
		expect(hataskCompactCards(mobile, { ...layout, only: ['tools', 'stats'] })).toEqual(['tools', 'stats']);
		// 列を並べ替えた値でも、only の順のまま
		const reordered = normalizeHataskHomeLayout({ columns: ['social', 'plan', 'todo', 'kiroku', 'today'] });
		expect(hataskCompactCards(mobile, { ...reordered, only: ['quick', 'notices'] })).toEqual(['quick', 'notices']);
		// 隠したカード・ウィジェットのないウィジェットの段・重なり・この並び（base）にないカードは出さない
		expect(hataskCompactCards(mobile, { ...toggleHataskHomeCard(layout, 'todo'), widgets: [], only: ['todo', 'widgets', 'meal', 'meal', 'frequent'] })).toEqual(['meal']);
		// 陽性対照：only がない（null・省く）ときは今までどおり
		expect(hataskCompactCards(mobile, { ...layout, only: null })).toEqual(hataskCompactCards(mobile, layout));
	});

	test('only は保存しない（読み直すと消える。サーバーの homeV4 に入らない）', () => {
		const layout = normalizeHataskHomeLayout({ ...defaultHataskHomeLayout(), only: ['next', 'todo'] });
		expect(layout).not.toHaveProperty('only');
		expect(layout).toEqual(defaultHataskHomeLayout());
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
