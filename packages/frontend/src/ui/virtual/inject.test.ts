/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { computed } from 'vue';
import { createVActions, createVLeftIsland, registerActions, registerLeftIsland } from './inject.js';
import type { VActions, VLeftIslandImpl, VLeftPanelEntry, VLeftPanelName } from './inject.js';

describe('VActions（部品どうしの呼び合いの口）', () => {
	test('中身が入るまでは何もせず、goToPage は景色を回す', () => {
		const world = { goToPage: vi.fn(() => true) };
		const actions = createVActions(world);
		expect(() => {
			actions.openRoute('/settings');
			actions.openNote('n1');
			actions.openProfile('u1');
			actions.openComposer();
			actions.toast('音を出します');
		}).not.toThrow();
		actions.goToPage('fire');
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
	});

	test('入れた中身は同じ物で呼ばれ、外すと自分の分だけ外れる', () => {
		const actions = createVActions({ goToPage: () => true });
		const openNote = actions.openNote;
		const first = vi.fn();
		const second = vi.fn();
		const offFirst = registerActions(actions, { openNote: first });
		actions.openNote('n1');
		expect(first).toHaveBeenCalledExactlyOnceWith('n1');
		const offSecond = registerActions(actions, { openNote: second });
		// 先に入れた分を外しても、あとから入れた分は残る
		offFirst();
		actions.openNote('n2');
		expect(second).toHaveBeenCalledExactlyOnceWith('n2');
		expect(first).toHaveBeenCalledTimes(1);
		offSecond();
		actions.openNote('n3');
		expect(second).toHaveBeenCalledTimes(1);
		// 配った物は入れ替わらない（取っておいた関数も、今の中身を呼ぶ）
		expect(actions.openNote).toBe(openNote);
	});

	test('入れた中身に引数をそのまま渡す', () => {
		const actions = createVActions({ goToPage: () => true });
		const openComposer = vi.fn();
		const openRoute = vi.fn();
		const openProfile = vi.fn();
		const toast = vi.fn();
		registerActions(actions, { openComposer, openRoute, openProfile, toast });
		actions.openComposer({});
		actions.openRoute('/my/notifications');
		actions.openProfile('u2');
		actions.toast('音を出します');
		expect(openComposer).toHaveBeenCalledExactlyOnceWith({});
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/my/notifications');
		expect(openProfile).toHaveBeenCalledExactlyOnceWith('u2');
		expect(toast).toHaveBeenCalledExactlyOnceWith('音を出します');
	});

	test('openNote は、開く位置（from）を渡されたらそれも渡す（渡されなければ投稿だけ）', () => {
		const actions = createVActions({ goToPage: () => true });
		const openNote = vi.fn();
		registerActions(actions, { openNote });
		actions.openNote('n1');
		actions.openNote('n2', { from: { x: 10, y: 20 } });
		expect(openNote.mock.calls).toEqual([['n1'], ['n2', { from: { x: 10, y: 20 } }]]);
	});

	test('createVActions で作っていない物には入れられない', () => {
		const stray: VActions = { openRoute() {}, openNote() {}, openProfile() {}, openComposer() {}, goToPage() {}, toast() {} };
		expect(() => registerActions(stray, { openRoute() {} })).toThrow();
	});
});

/** 左上の島の偽物（置き場の要素を作って控える。kind は手で決める） */
function fakeImpl() {
	const made = new Map<VLeftPanelName, { entry: VLeftPanelEntry; el: HTMLElement }>();
	const removed: VLeftPanelName[] = [];
	const impl: VLeftIslandImpl & { kindNow: VLeftPanelName | null } = {
		kindNow: null,
		add(entry) {
			const el = window.document.createElement(entry.tag);
			made.set(entry.name, { entry, el });
			return el;
		},
		remove(entry) {
			removed.push(entry.name);
			made.delete(entry.name);
		},
		get kind() { return impl.kindNow; },
		get headRect() { return { right: 300, bottom: 62 }; },
	};
	return { impl, made, removed };
}

describe('V_LEFT_ISLAND（左上の島の口）', () => {
	test('島が入る前に頼んだ置き場は覚えておき、入ったときに作る。外れたら置き場は null に戻る', () => {
		const island = createVLeftIsland();
		const onEvict = vi.fn();
		const roster = island.panel('roster', { tag: 'div', class: ['lc-roster'], attrs: { id: 'lc-roster', role: 'region' }, bottom: 108, exclusive: true, onEvict });
		expect(roster.el.value).toBeNull();
		expect(roster.shown).toBe(false);
		expect(island.kind).toBeNull();
		expect(island.headRect).toBeNull();

		const { impl, made, removed } = fakeImpl();
		const off = registerLeftIsland(island, impl);
		const entry = made.get('roster')!.entry;
		expect(entry).toMatchObject({ name: 'roster', tag: 'div', class: ['lc-roster'], attrs: { id: 'lc-roster', role: 'region' }, bottom: 108, exclusive: true, size: null });
		expect(roster.el.value).toBe(made.get('roster')!.el);
		expect(island.headRect).toEqual({ right: 300, bottom: 62 });

		// 入ったあとに頼んだ置き場は、その場で作る（既定は div・下に 16・押して開くものでない）
		const panel = island.panel('panel');
		expect(made.get('panel')!.entry).toMatchObject({ tag: 'div', class: [], attrs: {}, bottom: 16, exclusive: false, onEvict: null });
		expect(panel.el.value).toBe(made.get('panel')!.el);

		off();
		expect(removed.sort()).toEqual(['panel', 'roster']);
		expect(roster.el.value).toBeNull();
		expect(panel.el.value).toBeNull();
		expect(island.kind).toBeNull();
	});

	test('want は大きさを覚え（bottom を省くと頼んだときの値）、null でしまう', () => {
		const island = createVLeftIsland();
		const { impl, made } = fakeImpl();
		registerLeftIsland(island, impl);
		const roster = island.panel('roster', { bottom: 108 });
		const entry = made.get('roster')!.entry;
		roster.want({ w: 320, h: 200 });
		expect(entry.size).toEqual({ w: 320, h: 200, bottom: 108 });
		roster.want({ w: 320, h: 240, bottom: 140 });
		expect(entry.size).toEqual({ w: 320, h: 240, bottom: 140 });
		roster.want(null);
		expect(entry.size).toBeNull();
	});

	test('押して開くもの（exclusive）は同時に 1 つ：あとから want した方だけが残り、前の方に onEvict が来る', () => {
		const island = createVLeftIsland();
		const { impl, made } = fakeImpl();
		registerLeftIsland(island, impl);
		const evicted: string[] = [];
		const menu = island.panel('menu', { exclusive: true, onEvict: () => evicted.push('menu') });
		const roster = island.panel('roster', { exclusive: true, onEvict: () => evicted.push('roster') });
		const panel = island.panel('panel', { onEvict: () => evicted.push('panel') });
		menu.want({ w: 300, h: 400 });
		panel.want({ w: 200, h: 100 });
		expect(evicted).toEqual([]);
		roster.want({ w: 320, h: 200 });
		expect(evicted).toEqual(['menu']);
		expect(made.get('menu')!.entry.size).toBeNull();
		expect(made.get('roster')!.entry.size).not.toBeNull();
		// exclusive でないものは追い出さない・追い出されない
		expect(made.get('panel')!.entry.size).not.toBeNull();
		// しまってある方には来ない
		roster.want({ w: 320, h: 260 });
		expect(evicted).toEqual(['menu']);
	});

	test('shown は島が今そこを出しているか（反応する）', () => {
		const island = createVLeftIsland();
		const { impl } = fakeImpl();
		const roster = island.panel('roster');
		const shown = computed(() => roster.shown);
		expect(shown.value).toBe(false);
		impl.kindNow = 'roster';
		const off = registerLeftIsland(island, impl);
		// 島が入った（入れ替わった）ことで読み直す
		expect(shown.value).toBe(true);
		expect(island.kind).toBe('roster');
		off();
		expect(shown.value).toBe(false);
	});

	test('dispose で置き場を外し、同じ名前で頼み直すと前の頼みは外れる', () => {
		const island = createVLeftIsland();
		const { impl, made, removed } = fakeImpl();
		registerLeftIsland(island, impl);
		const first = island.panel('menu');
		const firstEl = first.el.value;
		const second = island.panel('menu');
		expect(removed).toEqual(['menu']);
		expect(first.el.value).toBeNull();
		expect(second.el.value).not.toBe(firstEl);
		// 外れた頼みの want・dispose は何もしない
		first.want({ w: 1, h: 1 });
		expect(made.get('menu')!.entry.size).toBeNull();
		first.dispose();
		expect(removed).toEqual(['menu']);
		second.dispose();
		expect(removed).toEqual(['menu', 'menu']);
		expect(second.el.value).toBeNull();
	});
});
