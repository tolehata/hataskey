/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes 新ホームの中に UI S（hataskey3）のタイムラインと投稿欄を置くときの色の橋渡し。
// UI S の色は基準3色（アクセント・地・文字）から作れるので、新テーマのトークンをそのまま渡す。

import type { HataLookTheme } from '@/utility/hata-look.js';
import { HATA_LOOK_TOKENS, isLightHataLook } from '@/utility/hata-look.js';
import { hk3ThemeStyle } from '@/components/hataskey3/hk3-theme.js';

/** UI S の部品に付ける CSS 変数。地はカードの色（panel）に合わせる。 */
export function hataHk3Style(theme: HataLookTheme): Record<string, string> {
	const t = HATA_LOOK_TOKENS[theme];
	return {
		...hk3ThemeStyle(isLightHataLook(theme) ? 'light' : 'dark', { accent: t.accent, bg: t.panel, fg: t.text }),
		// UI S の画面全体（ui/hataskey3.vue）が置く拡大率。外で使うときは等倍。
		'--hk3-ui-scale': '1',
	};
}
