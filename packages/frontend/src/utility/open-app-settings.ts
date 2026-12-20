/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { miLocalStorage } from '@/local-storage.js';

// アプリの中の「設定」の入口を 1 つにまとめる。新しい設定画面の、そのアプリのページへ移る

export type SettingsApp = 'hatask' | 'hatady' | 'hatafeed' | 'quake' | 'mascot';

/**
 * 設定のトップで新しい設定画面を出す端末か。既定は新しい画面で、「以前の設定画面」を選んだ端末だけ以前の画面。
 * 選んだかは端末ごと（アカウントには残さない）。以前の画面は次の版で無くなる
 */
export function usesNewSettings(): boolean {
	return miLocalStorage.getItem('settingsPrevious') !== 'true';
}

/** 「以前の設定画面」を選ぶ・やめる。開発中に管理者が使った印（settingsHub）も、ここで消す */
export function choosePreviousSettings(previous: boolean): void {
	if (previous) miLocalStorage.setItem('settingsPrevious', 'true');
	else miLocalStorage.removeItem('settingsPrevious');
	miLocalStorage.removeItem('settingsHub');
}

const THEME = '/settings/look/theme';
const hataNotify = (key: string) => `/settings/notify/hata?focusSetting=${key}`;

/**
 * 以前の設定の窓の節の id（data-hatagoes-setting など）を、新しい画面の行き先に読み替える。
 * 値が「/」で始まれば道筋、ほかはそのアプリのページの項目の鍵。載っていない節は、ページの頭を開く
 */
export const APP_SETTINGS_SECTIONS: Record<SettingsApp, Record<string, string>> = {
	hatask: {
		calendar: 'week',
		moodReview: 'moodReview',
		moodReminder: hataNotify('htMood'),
		planReminder: hataNotify('htTodo'),
		dataSafety: 'htExport',
		recordTransfer: 'htExport',
		exportReminder: 'htExportRemind',
		help: 'htHelp',
		tutorials: 'htHelp',
		notifications: hataNotify('htUtage'),
		animation: 'htAnim',
		themePicker: THEME,
	},
	hatady: { theme: THEME, themePicker: THEME, manage: 'hdField', tutorials: 'hdHelp' },
	hatafeed: { theme: THEME, themePicker: THEME, projects: 'hfProject', tutorials: 'hfHelp' },
	quake: { pref: 'eqPref' },
	mascot: { characters: 'msChars' },
};

export function appSettingsPath(app: SettingsApp, section?: string): string {
	const page = `/settings/apps/${app}`;
	const sections = APP_SETTINGS_SECTIONS[app];
	const target = section != null && Object.hasOwn(sections, section) ? sections[section] : undefined;
	if (target == null) return page;
	return target.startsWith('/') ? target : `${page}?focusSetting=${encodeURIComponent(target)}`;
}

/**
 * アプリの設定を開く。新しい設定画面のそのページへ（デッキでも窓を増やさない forcePage）。
 * 新しい道筋は、以前の設定画面を選んだ端末でも新しい画面で開く（gateway.vue）。
 * fallback（今までの窓）は、窓を消す次の版まで呼ぶ側に残しているだけで、呼ばない。
 * 道筋の定義は画面と部品を芋づるで引き込むので、押したときにだけ読む
 */
export async function openAppSettings(app: SettingsApp, section: string | undefined, fallback?: () => void): Promise<void> {
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath(appSettingsPath(app, section), 'forcePage');
}
