/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 全体に登録する SearchMarker から読まれ、どの起動にも入る。検索の本体（settings-search-v2.ts）は型だけを借りる
import type { SettingsCatalogDescriptorV2, SettingsCatalogV2 } from '@/utility/settings-search-v2.js';

export function getRelatedSettingsV2(catalog: SettingsCatalogV2, stableId: string, limit = Number.MAX_SAFE_INTEGER): SettingsCatalogDescriptorV2[] {
	const descriptor = catalog.byStableId.get(stableId);
	if (descriptor == null || limit <= 0) return [];
	return descriptor.relatedIds
		.map(id => catalog.byStableId.get(id))
		.filter((item): item is SettingsCatalogDescriptorV2 => item != null && (item.searchable || item.source === 'destination') && !item.destructive)
		.slice(0, limit);
}
