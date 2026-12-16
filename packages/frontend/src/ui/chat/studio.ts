/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MenuSource } from './layout-model.js';
import { createDefaultProfile, getActiveHataSideProfile, getHataSideStudioMenuDisplayLabel, sanitizeHataSideStudioStore } from '@/utility/hata-side-studio.js';
import type { HataSideStudioProfile, SidebarSourceItem } from '@/utility/hata-side-studio.js';

function flatten(profile: HataSideStudioProfile): MenuSource[] {
	const expanded = profile.expanded.nodes.flatMap(n => n.type === 'group' ? n.children : [n]);
	const items = new Map<string, MenuSource>();
	for (const b of [...expanded, ...profile.collapsed.buttons]) {
		if (b.type !== 'button') continue;
		const id = b.targetId && ['lists', 'antennas'].includes(b.menuId) ? b.menuId + ':' + b.targetId : b.menuId;
		if (items.has(id)) continue;
		const title = getHataSideStudioMenuDisplayLabel(b.menuId, b.label);
		const name = title === getHataSideStudioMenuDisplayLabel(b.menuId) ? undefined : title;
		items.set(id, { id, name, visible: expanded.includes(b) });
	}
	return [...items.values()];
}

// UI Sの初期値は通常UIから自動で複製される。作りたての既定値より、実際の並び替えを優先する。
export function initialMenu(source: readonly SidebarSourceItem[], stores: readonly (string | null)[]): MenuSource[] {
	const baseline = JSON.stringify(flatten(createDefaultProfile(source)));
	const profiles: { items: MenuSource[]; custom: boolean; time: number }[] = [];
	for (const raw of stores) {
		if (!raw) continue;
		try {
			const saved = JSON.parse(raw);
			if (!Array.isArray(saved?.profiles) || !saved.profiles.some((p: HataSideStudioProfile) => Array.isArray(p?.expanded?.nodes))) continue;
			const profile = getActiveHataSideProfile(sanitizeHataSideStudioStore(saved, source));
			const items = flatten(profile);
			const time = Date.parse(saved.profiles.find((p: HataSideStudioProfile) => p?.id === profile.id)?.updatedAt);
			profiles.push({ items, custom: JSON.stringify(items) !== baseline, time: Number.isFinite(time) ? time : 0 });
		} catch {
			// 保存元には触れず、次のプロファイルか通常のメニューを利用する。
		}
	}
	profiles.sort((a, b) => Number(b.custom) - Number(a.custom) || b.time - a.time);
	const primary = profiles[0]?.items;
	if (!primary) return source.map(t => ({ id: t.id, visible: t.visible }));
	const ids = new Set(primary.map(t => t.id));
	return [...primary, ...source.filter(t => !ids.has(t.id)).map(t => ({ id: t.id, visible: false }))];
}
