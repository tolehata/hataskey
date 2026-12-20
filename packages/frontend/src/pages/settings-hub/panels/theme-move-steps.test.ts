/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test } from 'vitest';
import { THEME_MOVE_STEPS, clearThemeMoveDraft, createThemeMoveSteps, readThemeMoveDraft, writeThemeMoveDraft } from './theme-move-steps.js';

beforeEach(() => {
	window.localStorage.clear();
});

describe('引き継ぎの段', () => {
	test('6 つの段を、はじめに・ライト・ダーク・ほかのテーマ・外観・確認の順に進む', () => {
		expect(THEME_MOVE_STEPS).toEqual(['intro', 'light', 'dark', 'more', 'look', 'ask']);
		const steps = createThemeMoveSteps(null, true);
		expect(steps.state.step).toBe(0);
		expect(steps.state.light).toBe('current');
		expect(steps.state.dark).toBe('current');
		expect(steps.state.fix).toBe(true);
	});

	test('move button only on the last step', () => {
		const steps = createThemeMoveSteps(null, true);
		for (let i = 0; i < 5; i++) {
			expect(steps.isLast.value).toBe(false);
			steps.next();
		}
		expect(steps.state.step).toBe(5);
		expect(steps.isLast.value).toBe(true);
		steps.next();
		expect(steps.state.step).toBe(5);
	});

	test('move is disabled until confirmed', () => {
		const steps = createThemeMoveSteps(null, true);
		steps.state.confirmed = true;
		expect(steps.canMove.value).toBe(false);
		while (!steps.isLast.value) steps.next();
		expect(steps.canMove.value).toBe(false);
		steps.state.confirmed = true;
		expect(steps.canMove.value).toBe(true);
	});

	test('confirmation is cleared when the step changes', () => {
		const steps = createThemeMoveSteps(null, true);
		while (!steps.isLast.value) steps.next();
		steps.state.confirmed = true;
		steps.go(1);
		expect(steps.state.confirmed).toBe(false);
		steps.go(5);
		expect(steps.state.confirmed).toBe(false);
	});

	test('まだ進んでいない段へは飛べない。済んだ段へは戻れる', () => {
		const steps = createThemeMoveSteps(null, true);
		steps.go(3);
		expect(steps.state.step).toBe(0);
		steps.next();
		steps.next();
		steps.go(0);
		expect(steps.state.step).toBe(0);
		steps.go(2);
		expect(steps.state.step).toBe(2);
		steps.back();
		expect(steps.state.step).toBe(1);
	});
});

describe('端末の控え', () => {
	test('選んだ内容と段を控え、次に開いたら続きから', () => {
		const steps = createThemeMoveSteps(null, false);
		steps.next();
		steps.next();
		steps.state.light = 'sakura';
		steps.state.more = ['d-astro'];
		writeThemeMoveDraft('u1', steps.toDraft());
		const again = createThemeMoveSteps(readThemeMoveDraft('u1'), true);
		expect(again.state).toMatchObject({ step: 2, max: 2, light: 'sakura', dark: 'current', more: ['d-astro'], fix: false, confirmed: false });
	});

	test('控えはアカウントごと。ほかのアカウントでは続きから始めない', () => {
		const steps = createThemeMoveSteps(null, false);
		steps.next();
		writeThemeMoveDraft('u1', steps.toDraft());
		expect(readThemeMoveDraft('u2')).toBeNull();
		expect(readThemeMoveDraft('u1')?.step).toBe(1);
	});

	test('確認の段の印は控えない', () => {
		const steps = createThemeMoveSteps(null, true);
		while (!steps.isLast.value) steps.next();
		steps.state.confirmed = true;
		const again = createThemeMoveSteps(steps.toDraft(), true);
		expect(again.state.step).toBe(5);
		expect(again.state.confirmed).toBe(false);
	});

	test('形の違う控えは読まない', () => {
		for (const value of [{ version: 2 }, { version: 1, step: 9, max: 9, light: 'current', dark: 'current', more: [], fix: true }, { version: 1, step: 1, max: 1, light: 'nope', dark: 'current', more: [], fix: true }, 'x']) {
			window.localStorage.setItem('themeMoveDraft', JSON.stringify(typeof value === 'object' ? { ...value, userId: 'u1' } : value));
			expect(readThemeMoveDraft('u1')).toBeNull();
		}
		window.localStorage.setItem('themeMoveDraft', '{');
		expect(readThemeMoveDraft('u1')).toBeNull();
		// アカウントの id の無い前の形も読まない
		window.localStorage.setItem('themeMoveDraft', JSON.stringify({ version: 1, step: 1, max: 1, light: 'current', dark: 'current', more: [], fix: true }));
		expect(readThemeMoveDraft('u1')).toBeNull();
	});

	test('消すと残らない', () => {
		writeThemeMoveDraft('u1', createThemeMoveSteps(null, true).toDraft());
		clearThemeMoveDraft('u2');
		expect(readThemeMoveDraft('u1')).not.toBeNull();
		clearThemeMoveDraft('u1');
		expect(readThemeMoveDraft('u1')).toBeNull();
		expect(window.localStorage.getItem('themeMoveDraft')).toBeNull();
	});
});
