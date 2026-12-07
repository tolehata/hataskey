/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { createVActions, registerActions } from './inject.js';
import type { VActions } from './inject.js';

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

	test('createVActions で作っていない物には入れられない', () => {
		const stray: VActions = { openRoute() {}, openNote() {}, openProfile() {}, openComposer() {}, goToPage() {}, toast() {} };
		expect(() => registerActions(stray, { openRoute() {} })).toThrow();
	});
});
