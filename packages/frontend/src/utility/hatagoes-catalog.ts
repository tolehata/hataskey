/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
const catalogCopy = () => i18n.ts._hata._hatask._catalog;

/** A catalog entry is a destination in an existing screen, not a new route. */
export type HatagoesApp = 'hatask' | 'hatady' | 'hatafeed';

/** UI visibility hint only. The destination must still enforce its existing ACL. */
export type HatagoesAccess = 'canAccessHataFeed' | 'canUseMascot' | 'canUseHatabo' | 'moderator' | 'admin' | 'hatafeedStaff' | 'hataskRecap';

export type HatagoesCatalogEntry = {
	readonly id: string;
	readonly app: HatagoesApp;
	readonly label: string;
	readonly icon: string;
	readonly path: string;
	/** Existing in-page tab. Consumers must activate it when opening the path. */
	readonly tab?: string;
	/** Existing modal action on the owning app. Path is its real route fallback. */
	readonly action?: 'settings' | 'whats-new' | 'recap';
	readonly access?: HatagoesAccess;
	/** HataGoes の中で展開せず、HataGoes を出てそのページを独立した画面として開く */
	readonly standalone?: true;
	/** Apps のタイルに付ける札。いまは Recap の NEW だけ */
	readonly badge?: 'new';
};

// Paths are taken from router.definition.ts. Hatady and HataFeed use in-page
// tabs; their design-document paths such as /hatady/records and
// /hatafeed/issues are not routes. Detail variants are not separate catalog
// entries. HataGoes home and All Screens are permanent UI
// slots, outside the five account-wide pins.
export const HATAGOES_CATALOG = [
	{ id: 'hatask.today', app: 'hatask', get label() { return catalogCopy().today; }, icon: 'ti ti-home', path: '/hatask' },
	{ id: 'hatask.cal', app: 'hatask', get label() { return catalogCopy().calendar; }, icon: 'ti ti-calendar', path: '/hatask?tab=cal' },
	{ id: 'hatask.todo', app: 'hatask', label: 'ToDo', icon: 'ti ti-checkbox', path: '/hatask?tab=todo' },
	{ id: 'hatask.mood', app: 'hatask', get label() { return catalogCopy().mood; }, icon: 'ti ti-mood-smile', path: '/hatask?tab=mood' },
	{ id: 'hatask.meal', app: 'hatask', get label() { return catalogCopy().meals; }, icon: 'ti ti-bowl', path: '/hatask?tab=meal' },
	{ id: 'hatask.recipe', app: 'hatask', get label() { return catalogCopy().recipes; }, icon: 'ti ti-chef-hat', path: '/hatask?tab=recipe' },
	{ id: 'hatask.garden', app: 'hatask', get label() { return catalogCopy().flowers; }, icon: 'ti ti-flower', path: '/hatask?tab=garden' },
	{ id: 'hatask.support', app: 'hatask', get label() { return catalogCopy().supportInfo; }, icon: 'ti ti-heart-handshake', path: '/hatask?tab=support' },
	{ id: 'hatask.ranking', app: 'hatask', get label() { return catalogCopy().rankings; }, icon: 'ti ti-trophy', path: '/hatask?tab=ranking' },
	{ id: 'hatask.omikuji', app: 'hatask', get label() { return catalogCopy().omikuji; }, icon: 'ti ti-flag-3', path: '/hatask?tab=omikuji', badge: 'new' },
	{ id: 'hatask.review', app: 'hatask', get label() { return catalogCopy().hataskModeration; }, icon: 'ti ti-shield-search', path: '/hatask?tab=review', access: 'moderator' },
	{ id: 'hatask.apps', app: 'hatask', label: 'Hatask App', icon: 'ti ti-layout-grid', path: '/hatask?tab=hataskapps' },
	{ id: 'hatask.tools', app: 'hatask', label: 'Hataskey App', icon: 'ti ti-apps', path: '/hatask?tab=apps' },
	{ id: 'hatask.appearance', app: 'hatask', get label() { return catalogCopy().hataskSettings; }, icon: 'ti ti-settings', path: '/hatask', action: 'settings' },
	{ id: 'hatask.recap', app: 'hatask', label: 'Recap', icon: 'ti ti-player-play', path: '/hatask', action: 'recap', access: 'hataskRecap', badge: 'new' },
	{ id: 'hatask.whats-new', app: 'hatask', get label() { return catalogCopy().whatsNew; }, icon: 'ti ti-news', path: '/hatask', action: 'whats-new' },

	{ id: 'hatady.home', app: 'hatady', get label() { return catalogCopy().hatadyHome; }, icon: 'ti ti-home', path: '/hatady', tab: 'home' },
	{ id: 'hatady.records', app: 'hatady', get label() { return catalogCopy().hatadyRecords; }, icon: 'ti ti-notebook', path: '/hatady', tab: 'records' },
	{ id: 'hatady.collection', app: 'hatady', get label() { return catalogCopy().hatadyCollection; }, icon: 'ti ti-books', path: '/hatady', tab: 'collection' },
	{ id: 'hatady.profile', app: 'hatady', get label() { return catalogCopy().hatadyMe; }, icon: 'ti ti-user', path: '/hatady', tab: 'profile' },
	{ id: 'hatady.moderation', app: 'hatady', get label() { return catalogCopy().hatadyModeration; }, icon: 'ti ti-shield', path: '/hatady', tab: 'moderation', access: 'moderator' },
	{ id: 'hatady.settings', app: 'hatady', get label() { return catalogCopy().hatadySettings; }, icon: 'ti ti-settings', path: '/hatady', action: 'settings' },

	{ id: 'hatafeed.home', app: 'hatafeed', get label() { return catalogCopy().hatafeedHome; }, icon: 'ti ti-home', path: '/hatafeed', tab: 'home', access: 'canAccessHataFeed' },
	{ id: 'hatafeed.issues', app: 'hatafeed', get label() { return catalogCopy().issues; }, icon: 'ti ti-message-report', path: '/hatafeed', tab: 'issues', access: 'canAccessHataFeed' },
	{ id: 'hatafeed.roadmap', app: 'hatafeed', get label() { return catalogCopy().roadmap; }, icon: 'ti ti-map', path: '/hatafeed', tab: 'roadmap', access: 'canAccessHataFeed' },
	{ id: 'hatafeed.beta', app: 'hatafeed', get label() { return catalogCopy().beta; }, icon: 'ti ti-flask', path: '/hatafeed/beta', access: 'canAccessHataFeed' },
	{ id: 'hatafeed.emoji', app: 'hatafeed', get label() { return catalogCopy().emoji; }, icon: 'ti ti-mood-smile', path: '/hatafeed', tab: 'emoji', access: 'canAccessHataFeed' },
	{ id: 'hatafeed.display-settings', app: 'hatafeed', get label() { return catalogCopy().hatafeedDisplaySettings; }, icon: 'ti ti-settings', path: '/hatafeed', action: 'settings', access: 'canAccessHataFeed' },
	{ id: 'hatafeed.settings', app: 'hatafeed', get label() { return catalogCopy().hatafeedSettings; }, icon: 'ti ti-settings', path: '/settings/hatafeed', access: 'canAccessHataFeed' },

	{ id: 'hatask.hatabo', app: 'hatask', label: 'HATabo', icon: 'ti ti-message-chatbot', path: '/hatabo', access: 'canUseHatabo', standalone: true },
	{ id: 'hatask.emotion-analysis', app: 'hatask', label: 'HATAlyze', icon: 'ti ti-scan', path: '/hatask/emotion-analysis' },
	{ id: 'hatask.side-studio', app: 'hatask', label: 'HataSideStudio', icon: 'ti ti-layout-sidebar', path: '/hata-side-studio' },
	{ id: 'hatask.earthquake', app: 'hatask', label: '地震情報', icon: 'ti ti-activity', path: '/earthquake' },
	{ id: 'hatask.mascot', app: 'hatask', get label() { return catalogCopy().mascot; }, icon: 'ti ti-mood-smile', path: '/mascot', access: 'canUseMascot' },
	{ id: 'hatask.games', app: 'hatask', get label() { return catalogCopy().games; }, icon: 'ti ti-device-gamepad', path: '/games' },
	{ id: 'hatask.bubble-game', app: 'hatask', get label() { return catalogCopy().bubbleGame; }, icon: 'ti ti-bubble', path: '/bubble-game' },
	{ id: 'hatask.reversi', app: 'hatask', get label() { return catalogCopy().reversi; }, icon: 'ti ti-grid-dots', path: '/reversi' },
	{ id: 'hatask.hatakyu-tower', app: 'hatask', get label() { return i18n.ts._hata._games._tower.title; }, icon: 'ti ti-stack-2', path: '/hatakyu-tower' },
	{ id: 'hatask.clicker', app: 'hatask', get label() { return catalogCopy().clicker; }, icon: 'ti ti-pointer', path: '/clicker' },
	{ id: 'hatask.qr', app: 'hatask', get label() { return catalogCopy().qrCode; }, icon: 'ti ti-qrcode', path: '/qr' },
	{ id: 'hatask.scratchpad', app: 'hatask', get label() { return catalogCopy().scratchpad; }, icon: 'ti ti-pencil', path: '/scratchpad' },
	{ id: 'hatask.api-console', app: 'hatask', get label() { return catalogCopy().apiConsole; }, icon: 'ti ti-terminal', path: '/api-console' },
	{ id: 'hatask.pages', app: 'hatask', get label() { return catalogCopy().pages; }, icon: 'ti ti-news', path: '/pages' },
	{ id: 'hatask.play', app: 'hatask', label: 'Play', icon: 'ti ti-player-play', path: '/play' },
	{ id: 'hatask.gallery', app: 'hatask', get label() { return catalogCopy().gallery; }, icon: 'ti ti-icons', path: '/gallery' },
	{ id: 'hatask.settings', app: 'hatask', get label() { return catalogCopy().hataskeySettings; }, icon: 'ti ti-settings', path: '/settings/hata-custom' },
	{ id: 'hatask.support-admin', app: 'hatask', get label() { return catalogCopy().supportManagement; }, icon: 'ti ti-shield', path: '/admin/support', access: 'admin' },
] as const satisfies readonly HatagoesCatalogEntry[];

export type HatagoesScreenId = (typeof HATAGOES_CATALOG)[number]['id'];

export type HatagoesCatalogGroup = 'hatask' | 'hataskey' | 'developer' | 'games' | 'contents' | 'hatady' | 'hatafeed';
// These existing routes are outside the HataGoes mock. Keep their catalog IDs
// for legacy navigation and saved preferences, but omit them from its selectors.
const hiddenHataGoesIds = new Set<string>([
	'hatask.scratchpad', 'hatask.api-console', 'hatask.reversi',
	'hatask.clicker', 'hatask.bubble-game', 'hatask.hatakyu-tower', 'hatask.play', 'hatask.gallery',
	'hatask.games', 'hatask.qr', 'hatask.pages', 'hatask.settings', 'hatask.support-admin', 'hatafeed.settings',
]);
export function isHatagoesVisibleScreen(screen: HatagoesCatalogEntry): boolean {
	return !hiddenHataGoesIds.has(screen.id);
}
const developerIds = new Set<string>(['hatask.scratchpad', 'hatask.api-console']);
const gameIds = new Set<string>(['hatask.games', 'hatask.bubble-game', 'hatask.reversi', 'hatask.hatakyu-tower', 'hatask.clicker']);
const contentIds = new Set<string>(['hatask.pages', 'hatask.play', 'hatask.gallery', 'hatask.whats-new']);
const hataskeyIds = new Set<string>(['hatask.tools', 'hatask.hatabo', 'hatask.emotion-analysis', 'hatask.side-studio', 'hatask.earthquake', 'hatask.mascot', 'hatask.qr', 'hatask.settings', 'hatask.support-admin']);

/** Presentation only: route ownership and saved pin IDs remain stable. */
export function getHatagoesCatalogGroup(screen: HatagoesCatalogEntry): HatagoesCatalogGroup {
	if (screen.app !== 'hatask') return screen.app;
	if (developerIds.has(screen.id)) return 'developer';
	if (gameIds.has(screen.id)) return 'games';
	if (contentIds.has(screen.id)) return 'contents';
	if (hataskeyIds.has(screen.id)) return 'hataskey';
	return 'hatask';
}

const screensById: ReadonlyMap<string, HatagoesCatalogEntry> = new Map(
	HATAGOES_CATALOG.map(screen => [screen.id, screen]),
);

export function getHatagoesScreen(id: string): HatagoesCatalogEntry | undefined {
	return screensById.get(id);
}

export const DEFAULT_HATAGOES_PINS = [
	'hatask.cal',
	'hatask.todo',
	'hatady.records',
	'hatady.collection',
	'hatafeed.issues',
] as const satisfies readonly HatagoesScreenId[];

export const HATAGOES_PIN_LIMIT = 5;

/** Normalize stored account data without filling intentionally empty slots. */
export function normalizeHatagoesPins(value: unknown): HatagoesScreenId[] {
	if (!Array.isArray(value)) return [...DEFAULT_HATAGOES_PINS];
	const result: HatagoesScreenId[] = [];
	const seen = new Set<string>();
	for (const id of value) {
		if (typeof id !== 'string') continue;
		if (!screensById.has(id) || seen.has(id)) continue;
		seen.add(id);
		result.push(id as HatagoesScreenId);
		if (result.length === HATAGOES_PIN_LIMIT) break;
	}
	return result;
}
