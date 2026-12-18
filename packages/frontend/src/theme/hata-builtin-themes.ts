/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: Hata Look の 24 種を、Hataskey の組み込みのテーマ（id は `hata-<Hata Look の id>`）として持つ。
// 以前の組み込みのテーマ（theme.ts の getBuiltinThemes の 37 種）には足さない。引き継いだ人のテーマの一覧は段階 3 の②で作る。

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

export function findHataBuiltinTheme(id: string): HataTheme | null {
	if (!id.startsWith(PREFIX)) return null;
	const look = id.slice(PREFIX.length);
	return isHataLookTheme(look) ? hataBuiltinTheme(look) : null;
}
