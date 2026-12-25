/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Endpoints } from 'cherrypick-js';
import { i18n } from '@/i18n.js';
import { navbarItemDef } from '@/navbar.js';
import { getHatagoesScreen } from '@/utility/hatagoes-catalog.js';
import { featureLink, visible } from '@/utility/hata-feature-link.js';
import { $i } from '@/i.js';
import type { FeatureHighlight } from './highlight.js';

export type HighlightConfig = Endpoints['hata/ui-c/get']['res']['highlight'];
type Target = HighlightConfig['target'];
type NavbarEntry = { title: string; icon: string; show?: boolean; to?: string };

// 案内の対象の一覧（backend の uiCHighlightTargets）には、ナビから消した項目（'groups'）も残っている。
// ナビに無い項目は undefined になり、案内の対象にしない（保存済みの案内が指していても出さない）。
function navbarEntry(target: Target): NavbarEntry | undefined {
	return (navbarItemDef as unknown as Partial<Record<string, NavbarEntry>>)[target];
}

export function featureOption(target: Target) {
	const screen = getHatagoesScreen(target);
	if (screen) return { title: screen.label, icon: screen.icon, group: screen.app };
	if (target === 'settings') return { title: i18n.ts.settings, icon: 'ti ti-settings' };
	const entry = navbarEntry(target);
	if (entry && typeof entry.to === 'string') return { title: entry.title, icon: entry.icon };
	return undefined;
}

export function highlightDefault(target: Target, title: string) {
	return target === 'hatask.recap' ? i18n.ts._hata._uiC.recap : i18n.tsx._hata._uiC.highlightPlaceholder({ name: title });
}

// メニューに追加したり、管理者が指定した任意の URL へ移動したりしない。
export function resolveHighlight(config: HighlightConfig | undefined, navigate: (path: string) => void): FeatureHighlight | undefined {
	if (!config || config.target === 'off') return;
	const { target, text } = config;
	const option = featureOption(target);
	if (!option) return;
	const screen = getHatagoesScreen(target);
	const allowed = () => {
		if (!$i?.policies.canUseUiC) return false;
		if (config.startsAt && Date.now() < Date.parse(config.startsAt)) return false;
		if (config.endsAt && Date.now() >= Date.parse(config.endsAt)) return false;
		if (screen) return !!visible(screen);
		if (target === 'hatabo' && !$i.policies.canUseHatabo) return false;
		return target === 'settings' || navbarEntry(target)?.show !== false;
	};
	return {
		id: target + ':' + (config.startsAt ?? text),
		title: option.title, icon: option.icon,
		text: text.trim() || highlightDefault(target, option.title),
		active: allowed,
		async open() {
			if (!allowed()) return;
			if (screen) {
				const link = await featureLink(screen);
				if (link?.path) navigate(link.path);
				else await link?.open?.();
				return;
			}
			const path = target === 'settings' ? '/settings' : navbarEntry(target)?.to;
			if (typeof path === 'string') navigate(path);
		},
	};
}
