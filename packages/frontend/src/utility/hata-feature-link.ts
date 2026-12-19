/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { appSettingsPath, readHubMode } from '@/utility/open-app-settings.js';
import { isHatagoesVisibleScreen } from '@/utility/hatagoes-catalog.js';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import { hatagoesScreenPath } from '@/utility/hatagoes-navigation.js';
import { hataskRecapScreenVisible, loadHataskRecapStatus } from '@/utility/hatask-recap-status.js';

export function canFeed() {
	return !!$i && ($i.isAdmin || $i.isModerator || $i.policies.canAccessHataFeed === true);
}

export function visible(screen: HatagoesCatalogEntry) {
	if (!isHatagoesVisibleScreen(screen) && !['hatask.qr', 'hatask.scratchpad', 'hatask.api-console', 'hatask.games', 'hatask.bubble-game', 'hatask.reversi', 'hatask.clicker', 'hatask.play', 'hatask.gallery', 'hatask.pages', 'hatask.settings'].includes(screen.id)) return false;
	if (screen.app === 'hatafeed' && !canFeed()) return false;
	switch (screen.access) {
		case 'admin': return $i?.isAdmin;
		case 'hatafeedStaff': case 'moderator': return $i?.isAdmin || $i?.isModerator;
		case 'canUseMascot': return $i?.policies.canUseMascot !== false;
		case 'hataskRecap': return hataskRecapScreenVisible();
		default: return true;
	}
}

export async function featureLink(screen: HatagoesCatalogEntry): Promise<{ label: string; path?: string; open?: () => Promise<void> } | undefined> {
	if (screen.access === 'hataskRecap') await loadHataskRecapStatus();
	if (!visible(screen)) return;
	const label = screen.label;
	if (screen.action === 'whats-new') return { label, open: async () => {
		const [os, dialog] = await Promise.all([import('@/os.js'), import('@/components/MkHataWhatsNew.vue')]);
		const { dispose } = os.popup(dialog.default, {}, { closed: () => dispose() });
	} };
	if (screen.action === 'settings') {
		// 新しい設定画面の端末では、設定画面のそのアプリのページへ移る
		if (readHubMode()) return { label, path: appSettingsPath(screen.app) };
		if (screen.app === 'hatask') return { label, path: '/hatask?view=settings' };
		return { label, open: async () => {
			const os = await import('@/os.js');
			if (screen.app === 'hatady') {
				const { dispose } = os.popup((await import('@/components/HatadyDisplaySettings.vue')).default, {}, { closed: () => dispose() });
			} else if (canFeed()) {
				const { dispose } = os.popup((await import('@/components/HataFeedDisplaySettings.vue')).default, {}, { closed: () => dispose() });
			}
		} };
	}
	if (screen.action === 'recap') {
		return { label, open: async () => {
			const [{ openHataskRecap }, { chatTheme, motion }, os] = await Promise.all([
				import('@/utility/hatask-recap-open.js'), import('@/ui/chat/workspace.js'), import('@/os.js'),
			]);
			await openHataskRecap({ popup: os.popup, theme: chatTheme.value, motion: motion.value });
		} };
	}
	return { label, path: hatagoesScreenPath(screen) };
}
