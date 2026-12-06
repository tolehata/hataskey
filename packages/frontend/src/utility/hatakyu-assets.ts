/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * Hataskey fork: ハタキュアセットの中央レジストリ（入口）。
 *
 * ⚠️画面ごとに raw な URL を書かず、必ずこのレジストリの key を経由する。
 *   表（HATAKYU_ASSETS）と URL の組み立ては hatakyu-asset-table.ts にあり、ここから出し直している。
 *   ここには、利用者設定（ハタキュ表示のオン・オフ）を読む関数を置く。
 */

import { prefer } from '@/preferences.js';
import type { HatakyuAssetKey } from '@/utility/hatakyu-asset-table.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

export { HATAKYU_ASSET_BASE, HATAKYU_ASSETS, hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
export type { HatakyuAssetDef, HatakyuAssetKey, HatakyuAssetStatus } from '@/utility/hatakyu-asset-table.js';

/**
 * ハタキュ表示が利用者設定で有効か。
 * ⚠️テンプレート内で呼べば、設定の切替に自動で追従する(reactive ref を読むため)。
 */
export function useHatakyuBranding(): boolean {
	return prefer.r['hataBranding.useHatakyu'].value;
}

/**
 * 有効ならハタキュ画像、無効なら従来画像のURLを返す。
 * ⚠️従来画像のURLは呼び出し側が「元々何だったか」を明示するために渡す(復元先を失わないため)。
 */
export function brandedIconUrl(key: HatakyuAssetKey, fallbackUrl: string): string {
	return useHatakyuBranding() ? hatakyuAssetUrl(key) : fallbackUrl;
}
