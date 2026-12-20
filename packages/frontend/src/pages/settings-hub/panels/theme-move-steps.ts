/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, reactive } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { miLocalStorage } from '@/local-storage.js';
import { HATA_LOOK_THEMES } from '@/utility/hata-look.js';

// テーマの引き継ぎのウィザードの段と、選んだ内容。画面（ThemeMovePanel.vue）から切り離し、DOM を使わない

export const THEME_MOVE_STEPS = ['intro', 'light', 'dark', 'more', 'look', 'ask'] as const;
export type ThemeMoveStepId = typeof THEME_MOVE_STEPS[number];

/** ライト・ダークに使うテーマ。'current' は「これまでの配色」（今そちらで当てているテーマを変換した物） */
export type ThemePick = 'current' | HataLookTheme;

/** 端末に控える物。確認の段の印は、もう一度確かめてもらうので控えない */
export type ThemeMoveDraft = { version: 1; step: number; max: number; light: ThemePick; dark: ThemePick; more: string[]; fix: boolean };

const LAST = THEME_MOVE_STEPS.length - 1;

function isPick(value: unknown): value is ThemePick {
	return value === 'current' || (HATA_LOOK_THEMES as readonly unknown[]).includes(value);
}

function isStep(value: unknown): value is number {
	return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= LAST;
}

/** 控えはアカウントの id 付き（2026-12-20）。ほかのアカウントの控えと、id の無い前の形は読まない */
export function readThemeMoveDraft(userId: string): ThemeMoveDraft | null {
	let value: unknown;
	try {
		value = miLocalStorage.getItemAsJson(`themeMoveDraft:${userId}`) ?? miLocalStorage.getItemAsJson('themeMoveDraft');
	} catch {
		return null;
	}
	if (value == null || typeof value !== 'object') return null;
	const d = value as Record<string, unknown>;
	if (d.userId !== userId) return null;
	if (d.version !== 1 || !isStep(d.step) || !isStep(d.max) || d.max < d.step) return null;
	if (!isPick(d.light) || !isPick(d.dark) || typeof d.fix !== 'boolean') return null;
	if (!Array.isArray(d.more) || !d.more.every(id => typeof id === 'string')) return null;
	return { version: 1, step: d.step, max: d.max, light: d.light, dark: d.dark, more: [...d.more as string[]], fix: d.fix };
}

export function writeThemeMoveDraft(userId: string, draft: ThemeMoveDraft): void {
	miLocalStorage.setItemAsJson(`themeMoveDraft:${userId}`, { ...draft, userId });
}

export function clearThemeMoveDraft(userId: string): void {
	miLocalStorage.removeItem(`themeMoveDraft:${userId}`);
	// 旧形式の下書きは本人のものだけ消す。別のアカウントでは触らない。
	try {
		if (miLocalStorage.getItemAsJson('themeMoveDraft')?.userId === userId) miLocalStorage.removeItem('themeMoveDraft');
	} catch {
		// 読めない旧形式は復元の対象外
	}
}

/** 段の進み方。進めるのは次の段まで、戻れるのは済んだ段まで。段を移ると、確認の段の印は外れる */
export function createThemeMoveSteps(draft: ThemeMoveDraft | null, fix: boolean) {
	const state = reactive({
		step: draft?.step ?? 0,
		max: draft?.max ?? 0,
		light: draft?.light ?? 'current' as ThemePick,
		dark: draft?.dark ?? 'current' as ThemePick,
		more: draft?.more ?? [] as string[],
		fix: draft?.fix ?? fix,
		confirmed: false,
	});
	const id = computed<ThemeMoveStepId>(() => THEME_MOVE_STEPS[state.step]);
	const isLast = computed(() => state.step === LAST);
	const canMove = computed(() => isLast.value && state.confirmed);

	function go(step: number): void {
		if (!isStep(step) || step > state.max || step === state.step) return;
		state.step = step;
		state.confirmed = false;
	}

	function next(): void {
		if (isLast.value) return;
		state.max = Math.max(state.max, state.step + 1);
		go(state.step + 1);
	}

	function back(): void {
		go(state.step - 1);
	}

	function toDraft(): ThemeMoveDraft {
		return { version: 1, step: state.step, max: state.max, light: state.light, dark: state.dark, more: [...state.more], fix: state.fix };
	}

	return { state, id, isLast, canMove, go, next, back, toDraft };
}
