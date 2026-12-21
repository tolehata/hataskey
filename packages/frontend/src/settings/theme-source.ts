/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, ref } from 'vue';
import type { Theme } from '@/theme.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { currentUiId } from './current-ui.js';
import { bambuGlassTheme, findHataBuiltinTheme, getHataBuiltinThemes } from '@/theme/hata-builtin-themes.js';
import { listedThemes } from '@/theme/theme-entry.js';
import { themeMoved } from '@/theme/theme-moved.js';

// 「外観 › テーマ」のテーマの種類のタブ（Hataskey・Misskey・追加）。タブはページの間だけの状態で、保存しない

export type ThemeSource = 'hataskey' | 'misskey' | 'user';
export type ThemeScheme = 'light' | 'dark';

const chosen = ref<ThemeSource | null>(null);

/** 選んでいなければ、今の明るさで当てているテーマの種類を開く */
function guess(): ThemeSource {
	const theme = store.r.darkMode.value ? prefer.r.darkTheme.value : prefer.r.lightTheme.value;
	if (theme == null) return themeMoved.value ? 'hataskey' : 'misskey';
	if (findHataBuiltinTheme(theme.id) != null) return 'hataskey';
	if (listedThemes(prefer.r.themes.value).some(t => t.id === theme.id)) return 'user';
	return themeMoved.value ? 'hataskey' : 'misskey';
}

export const themeSource = computed<ThemeSource>({
	get: () => chosen.value ?? guess(),
	set: value => { chosen.value = value; },
});

/** ページを開き直したら、今のテーマの種類から開く */
export function resetThemeSource(): void {
	chosen.value = null;
}

/** 引き継いだ人の「Misskey」のタブ。一覧の代わりに錠の案内を出す */
export const themeMisskeyLocked = computed(() => themeMoved.value && themeSource.value === 'misskey');

export function themeScheme(theme: Theme): ThemeScheme {
	return theme.base === 'dark' || (theme as { kind?: string }).kind === 'dark' ? 'dark' : 'light';
}

/** タブの一覧。misskey は Misskey の組み込みのテーマ（読み込みに時間がかかるので、渡してもらう） */
export function themesOf(source: ThemeSource, scheme: ThemeScheme, misskey: readonly Theme[]): Theme[] {
	switch (source) {
		case 'hataskey': {
			const themes = getHataBuiltinThemes().filter(t => themeScheme(t) === scheme);
			return currentUiId() === 'simple' ? [bambuGlassTheme(scheme), ...themes] : themes;
		}
		case 'misskey': return themeMoved.value ? [] : misskey.filter(t => themeScheme(t) === scheme);
		case 'user': return listedThemes(prefer.r.themes.value).filter(t => findHataBuiltinTheme(t.id) == null && themeScheme(t) === scheme);
	}
}
