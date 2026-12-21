/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const BAMBU_GLASS_THEMES = ['off', 'morning', 'dusk', 'night'] as const;
export type BambuGlassTheme = typeof BAMBU_GLASS_THEMES[number];
export type BambuSky = Exclude<BambuGlassTheme, 'off'>;

export const BAMBU_GLASS_IDS = { light: 'hata-bambu-light', dark: 'hata-bambu-dark' } as const;

export function bambuSkyFor(theme: unknown, paletteId?: string): BambuSky | null {
	const time = BAMBU_GLASS_THEMES.find(value => value === theme);
	if (time && time !== 'off') return time;
	if (paletteId === BAMBU_GLASS_IDS.light) return 'morning';
	if (paletteId === BAMBU_GLASS_IDS.dark) return 'night';
	return null;
}
