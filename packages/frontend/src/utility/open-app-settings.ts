/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { iAmAdmin } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';

// アプリの中の「設定」の入口を 1 つにまとめる。新しい設定画面を使う端末では、そのアプリのページへ移る。
// ほかの端末では、今までの窓（呼ぶ側が渡す fallback）を開く

export type SettingsApp = 'hatask' | 'hatady' | 'hatafeed' | 'quake' | 'mascot';

/** 開発中の新しい設定画面を使う端末か（管理者が端末ごとに切り替える。gateway.vue と同じ印） */
export function readHubMode(): boolean {
	return iAmAdmin === true && miLocalStorage.getItem('settingsHub') === 'true';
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
 * アプリの設定を開く。新しい設定画面の端末ではそのページへ（デッキでも窓を増やさない forcePage）、ほかの端末では fallback。
 * 道筋の定義は画面と部品を芋づるで引き込むので、押したときにだけ読む
 */
export async function openAppSettings(app: SettingsApp, section: string | undefined, fallback: () => void): Promise<void> {
	if (!readHubMode()) {
		fallback();
		return;
	}
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath(appSettingsPath(app, section), 'forcePage');
}
