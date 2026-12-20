/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): テーマの見本を押した所の色が、編集しているテーマのどの色かを当てる。DOM を使わない。
// 押した所の地（fill）は背景・パネル・アクセントなどと、字（text）は文字・補助・アクセントの上の字・7 色と比べ、OKLab でいちばん近いもの。

import { labDistance, over, parseColor } from '@/theme/hata-color.js';
import type { Rgba } from '@/theme/hata-color.js';
import type { HataExtraKey } from '@/theme/hata-theme.js';
import type { EditKey } from '@/theme/theme-edit.js';
import type { HataLookTokens } from '@/utility/hata-look.js';

/** これより遠ければ、どの色でもない（OKLab の距離） */
const NEAR = 0.06;

const FILL_KEYS = ['bg', 'panel', 'panel2', 'accent', 'accentSoft', 'line', 'line2'] as const;
const TEXT_KEYS = ['text', 'sub', 'muted', 'onAccent', 'accent', 'link', 'mention', 'hashtag', 'renote', 'success', 'warn', 'error'] as const;

export function tokenAt(
	style: { color: string; backgroundColor: string; borderColor: string },
	tokens: HataLookTokens,
	extra: Record<HataExtraKey, string>,
	hit: 'fill' | 'text',
): EditKey | null {
	const panel = parseColor(tokens.panel) ?? [255, 255, 255, 1];
	const flat = (v: string): Rgba | null => {
		const c = parseColor(v);
		return c == null || c[3] === 0 ? null : over(c, panel);
	};
	const seen = flat(hit === 'fill' ? style.backgroundColor : style.color);
	if (seen == null) return null;
	const value = (k: EditKey) => (Object.hasOwn(extra, k) ? extra[k as HataExtraKey] : tokens[k as keyof HataLookTokens]);
	let best: EditKey | null = null;
	let bestDistance = NEAR;
	for (const k of hit === 'fill' ? FILL_KEYS : TEXT_KEYS) {
		const c = flat(value(k));
		if (c == null) continue;
		const d = labDistance(c, seen);
		if (d < bestDistance) {
			best = k;
			bestDistance = d;
		}
	}
	return best;
}
