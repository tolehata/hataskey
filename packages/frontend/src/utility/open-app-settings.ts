/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// アプリの中の「設定」の入口を 1 つにまとめる。新しい設定画面の、そのアプリのページへ移る

export type SettingsApp = 'hatask' | 'hatady' | 'hatafeed' | 'quake' | 'mascot';

// 旗鯖fork: 端末の選択は使わず、開いている設定画面の URL だけで判定する。
export function usesNewSettings(path = window.location.pathname): boolean {
	return !/^\/old\/settings(?:[/?#]|$)/u.test(path);
}

/** 以前の設定画面の検索・項目の照合には従来の道筋を使う。 */
export function settingsContentPath(path: string): string {
	return usesNewSettings(path) ? path : path.slice(4);
}

/** 以前の設定画面内で移動するときだけ、設定のリンクに接頭辞を付ける。 */
export function settingsNavigationPath(current: string, target: string): string {
	return !usesNewSettings(current) && /^\/settings(?:[/?#]|$)/u.test(target) ? '/old' + target : target;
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
 * fallback（今までの窓）は、窓を消す次の版まで呼ぶ側に残しているだけで、呼ばない。
 * 道筋の定義は画面と部品を芋づるで引き込むので、押したときにだけ読む
 */
export async function openAppSettings(app: SettingsApp, section: string | undefined, fallback?: () => void): Promise<void> {
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath(appSettingsPath(app, section), 'forcePage');
}
