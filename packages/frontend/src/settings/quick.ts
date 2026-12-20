/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingDef } from './types.js';
import { i18n } from '@/i18n.js';

// 簡易トグル（設計書 7）。設定のホームと、検索と HATabo の板に出す、押すだけで切り替わる丸いボタン

const names = () => i18n.ts._hata._settingsHub._quick._names;

/** 簡易トグルにできる項目の絵と短い名前（モックの QT と同じ 16 個） */
export const QUICK_TILES: Readonly<Record<string, { icon: string; name: () => string }>> = {
	darkMode: { icon: 'ti ti-moon', name: () => names().darkMode },
	soundOn: { icon: 'ti ti-volume', name: () => names().soundOn },
	push: { icon: 'ti ti-device-mobile-message', name: () => names().push },
	realtime: { icon: 'ti ti-bolt', name: () => names().realtime },
	animation: { icon: 'ti ti-transform', name: () => names().animation },
	dsMedia: { icon: 'ti ti-photo-off', name: () => names().dsMedia },
	boldFont: { icon: 'ti ti-bold', name: () => names().boldFont },
	alwaysCw: { icon: 'ti ti-eye', name: () => names().alwaysCw },
	renoteConfirm: { icon: 'ti ti-repeat', name: () => names().renoteConfirm },
	blur: { icon: 'ti ti-blur', name: () => names().blur },
	swipe: { icon: 'ti ti-arrows-horizontal', name: () => names().swipe },
	haptic: { icon: 'ti ti-device-mobile', name: () => names().haptic },
	keepOn: { icon: 'ti ti-sun', name: () => names().keepOn },
	hourly: { icon: 'ti ti-clock', name: () => names().hourly },
	grouped: { icon: 'ti ti-stack-2', name: () => names().grouped },
	fRenote: { icon: 'ti ti-repeat', name: () => names().fRenote },
};

/** はじめに出す 8 個 */
export const QUICK_DEFAULT: readonly string[] = ['darkMode', 'soundOn', 'push', 'realtime', 'animation', 'dsMedia', 'boldFont', 'renoteConfirm'];

/** 簡易トグルにしてよい項目。ほかのサーバーに送る物、変える前に確かめる物、体への注意がある物は入れない */
export function isQuickCandidate(def: SettingDef): boolean {
	return def.store != null && def.federated == null && def.confirm == null && def.caution == null && (def.kind === 'switch' || def.quick != null);
}

/** 今オンか */
export function quickValue(def: SettingDef): boolean {
	const value = def.store?.get();
	return def.quick != null ? value === def.quick.on : value === true;
}

/** 押したときに入れる値 */
export function quickNext(def: SettingDef): unknown {
	const on = quickValue(def);
	return def.quick != null ? on ? def.quick.off : def.quick.on : !on;
}
