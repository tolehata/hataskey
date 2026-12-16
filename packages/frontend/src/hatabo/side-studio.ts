/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import {
	getActiveHataSideProfile, getHataSideStudioGroupDisplayName, getHataSideStudioMenuDisplayLabel,
	getHataSideStudioProfileDisplayName, getHataSideStudioStorageKey, getHataSideWidgetDisplayLabel,
	HATA_SIDE_STUDIO_STORAGE_KEY, HATA_SIDE_STUDIO_UI_S_STORAGE_KEY, sanitizeHataSideStudioStore,
} from '@/utility/hata-side-studio.js';
import type { HataSideButton, HataSideWidget } from '@/utility/hata-side-studio.js';
import { contains, copy, result } from './core.js';
import type { Resolver } from './types.js';

const labels = i18n.ts._hata._hataSideStudio._main;
const links = [{ label: 'HataSideStudio', path: '/hata-side-studio' }];

function readProfiles(key: ReturnType<typeof getHataSideStudioStorageKey>) {
	const raw = miLocalStorage.getItem(key);
	if (!raw) return;
	const data: unknown = JSON.parse(raw);
	if (!data || typeof data !== 'object' || !('profiles' in data) || !Array.isArray(data.profiles) || !data.profiles.length) return;
	return sanitizeHataSideStudioStore(data);
}

// この端末だけのレイアウト。カスタム名やウィジェットの内容を回答のサーバー保存分に含めない。
export const studio: Resolver = async d => {
	if (d.action === 'open') return result(copy.openInApp, { links, autoOpen: true });
	const key = d.field === 'simple' ? HATA_SIDE_STUDIO_STORAGE_KEY : d.field === 'hataskey3' ? HATA_SIDE_STUDIO_UI_S_STORAGE_KEY : getHataSideStudioStorageKey();
	const layout = readProfiles(key);
	const title = 'HataSideStudio · ' + (key === HATA_SIDE_STUDIO_UI_S_STORAGE_KEY ? 'Hataskey UI S' : 'Hataskey UI');
	if (!layout) return result(title + '\n' + copy.noMatch, { links });
	const active = getActiveHataSideProfile(layout);
	if (d.section === 'profiles') return result(title + ' · ' + labels.savedProfiles, {
		links, table: {
			columns: [labels.profileName, copy.status, labels.expandedMenu, labels.collapsedMenu],
			rows: layout.profiles.map(p => [getHataSideStudioProfileDisplayName(p.name), p.id === active.id ? i18n.ts.inUse : '—',
				p.expanded.nodes.length, p.collapsed.buttons.length]),
		},
	});
	const rows: string[][] = [];

	function add(node: HataSideButton | HataSideWidget, where: string, position: string) {
		const label = node.type === 'button' ? getHataSideStudioMenuDisplayLabel(node.menuId, node.label) : getHataSideWidgetDisplayLabel(node.kind, node.label);
		const standard = node.type === 'button' ? getHataSideStudioMenuDisplayLabel(node.menuId) : getHataSideWidgetDisplayLabel(node.kind);
		if (!contains([label, standard, where].join(' '), d.query)) return;
		rows.push([where + ' · ' + position, label === standard ? label : label + ' (' + standard + ')']);
	}

	if (d.section !== 'collapsed') active.expanded.nodes.forEach((node, i) => {
		if (node.type === 'group') {
			const where = labels.expandedMenu + ' · ' + getHataSideStudioGroupDisplayName(node.name);
			node.children.forEach((child, n) => add(child, where, (i + 1) + ' – ' + (n + 1)));
		} else add(node, labels.expandedMenu, String(i + 1));
	});
	if (d.section !== 'expanded') active.collapsed.buttons.forEach((button, i) => add(button, labels.collapsedMenu, String(i + 1)));
	return result(rows.length ? title + ' · ' + getHataSideStudioProfileDisplayName(active.name) : copy.noMatch, {
		summary: title, links, table: rows.length ? { columns: [labels.location, copy.name], rows } : undefined,
	});
};
