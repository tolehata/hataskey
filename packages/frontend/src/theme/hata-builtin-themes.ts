/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: Hata Look の 24 種を、Hataskey の組み込みのテーマ（id は `hata-<Hata Look の id>`）として持つ。
// 以前の組み込みのテーマ（theme.ts の getBuiltinThemes の 37 種）には足さない。引き継いだ人のテーマの一覧は段階 3 の②で作る。

import { i18n } from '@/i18n.js';
import { BAMBU_GLASS_IDS } from '@/utility/bambu-glass.js';
import { HATA_LOOK_BLENDS, HATA_LOOK_THEMES, HATA_LOOK_TOKENS, hataLookLocalName, isHataLookTheme, isLightHataLook } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import type { HataTheme } from './hata-theme.js';

const PREFIX = 'hata-';

export function hataBuiltinThemeId(look: HataLookTheme): string {
	return `${PREFIX}${look}`;
}

export function hataBuiltinTheme(look: HataLookTheme): HataTheme {
	return {
		id: hataBuiltinThemeId(look),
		name: hataLookLocalName(look),
		author: 'Hataskey',
		base: isLightHataLook(look) ? 'light' : 'dark',
		props: {},
		hataLook: {
			version: 1,
			look,
			pattern: HATA_LOOK_BLENDS[look] ? `hatask:${look}` : 'none',
			tokens: { ...HATA_LOOK_TOKENS[look] },
		},
	};
}

/** 24 種（HATA_LOOK_THEMES の順） */
export function getHataBuiltinThemes(): HataTheme[] {
	return HATA_LOOK_THEMES.map(hataBuiltinTheme);
}

// 竹林を描く Hataskey UI 専用。Hatask の配色一覧には混ぜない。
export function bambuGlassTheme(scheme: 'light' | 'dark'): HataTheme {
	const light = scheme === 'light';
	const base = HATA_LOOK_TOKENS[light ? 'sprout' : 'firefly'];
	const tokens = light
		? { ...base, bg: '#E3F3EB', panel2: '#EAF6F0', accent: '#096958', accentSoft: 'rgba(9,105,88,0.12)' }
		: { ...base, bg: '#0B1B31', panel: '#132A41', accent: '#89E6D9', accentSoft: 'rgba(137,230,217,0.14)' };
	return {
		id: BAMBU_GLASS_IDS[scheme], name: i18n.ts._bambuGlass.name, author: 'Hataskey', base: scheme, props: {},
		hataLook: { version: 1, look: null, pattern: 'none', tokens },
	};
}

export function findHataBuiltinTheme(id: string): HataTheme | null {
	if (id === BAMBU_GLASS_IDS.light) return bambuGlassTheme('light');
	if (id === BAMBU_GLASS_IDS.dark) return bambuGlassTheme('dark');
	if (!id.startsWith(PREFIX)) return null;
	const look = id.slice(PREFIX.length);
	return isHataLookTheme(look) ? hataBuiltinTheme(look) : null;
}
