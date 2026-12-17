/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { bottomBar } from '../bottom-bar.js';
import { currentUiId, isUiAvailable, uiName } from '../current-ui.js';
import { mergeFeeds, splitFeeds } from '../rss-feeds.js';
import { local } from '../server-stores.js';
import { settleBeforeReload } from '../settle-staged.js';
import { chosenStore, pref, prefPair } from '../stores.js';
import { timelineTabs } from '../timeline-tabs.js';
import { uiC } from '../v-store.js';
import { panel, setting, words } from './define.js';
import type { Feed } from '../rss-feeds.js';
import type { SettingDef, SettingStore, UiId } from '../types.js';
import type { StoredUi } from '@/utility/switch-ui.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { activeUi } from '@/utility/active-ui.js';
import { foldableLayoutMode, setFoldableLayoutMode } from '@/utility/hatasaba-device-prefs.js';
import { suggestReload } from '@/utility/reload-suggest.js';
import { switchUi } from '@/utility/switch-ui.js';

// 「画面の構成」の項目。ページの中の並びと絵は pages/ui.ts

const copy = i18n.ts._hata._settingsHub._ui;
const names = copy._items;
const states = copy._state;
const aliases = copy._aliases;
const setup = i18n.ts._hata._uiSetup;
const custom = i18n.ts._hata._customSettings;
const editWindow = i18n.ts._hata._hatasabaUi._editWindow;
const rss = i18n.ts._hata._hataskeyUi3._rss;

// #region UI の種類
const storedUis = { simple: 'simple', s: 'hataskey3', c: 'code', v: 'virtual' } as const satisfies Record<Exclude<UiId, 'misskey'>, StoredUi>;

/** 使用する UI は、確かめてから画面ごと移る（choose） */
const usingUi: SettingStore<UiId> = {
	get: currentUiId,
	set: async () => { throw new Error('The UI is changed only by choosing it'); },
	reset: async () => {},
	initial: currentUiId,
	snapshot: () => async () => {},
	prefKeys: [],
};

/** Misskey UI は、標準とデッキのどちらかを選んでもらう。注意の文は MkUISetup と同じ */
async function askMisskeyUi(): Promise<StoredUi | null> {
	const { canceled, result } = await os.actions({
		type: 'warning',
		title: i18n.tsx._hata._uiSetup.switchConfirm({ ui: uiName('misskey') }),
		text: setup.deprecatedWarning,
		actions: [
			{ value: 'default', text: copy._options.standard, primary: true },
			{ value: 'deck', text: i18n.ts.deck },
			{ value: 'cancel', text: i18n.ts.cancel },
		],
	});
	return canceled || result === 'cancel' ? null : result as 'default' | 'deck';
}

async function askUi(ui: Exclude<UiId, 'misskey'>): Promise<StoredUi | null> {
	const { title, body } = i18n.ts._hata._uiV.switchNotice;
	const { canceled } = await os.confirm(ui === 'v'
		? { type: 'info', title, text: body, okText: setup.switchAction }
		: { type: 'question', title: i18n.tsx._hata._uiSetup.switchConfirm({ ui: uiName(ui) }), okText: setup.switchAction });
	return canceled ? null : storedUis[ui];
}

let choosing = false;

async function chooseUi(ui: UiId): Promise<void> {
	if (choosing || !isUiAvailable(ui)) return;
	choosing = true;
	try {
		const saved = miLocalStorage.getItem('ui') ?? 'simple';
		// ?ui= で一時的に表示している UI は、選び直すと保存する
		const using = activeUi ?? saved;
		const isUsed = (next: StoredUi) => next === using && next === saved;
		if (ui !== 'misskey' && isUsed(storedUis[ui])) return;
		const next = ui === 'misskey' ? await askMisskeyUi() : await askUi(ui);
		if (next == null || isUsed(next)) return;
		if (await settleBeforeReload()) switchUi(next, using);
	} finally {
		choosing = false;
	}
}

const kind: SettingDef[] = [
	setting<UiId>({
		key: 'ui', page: 'ui/kind', label: names.ui, kind: 'segment', origin: 'hataskey', resettable: false,
		store: usingUi, choose: chooseUi,
		locked: ui => isUiAvailable(ui as UiId) ? null : i18n.ts.unavailable,
		aliases: words(aliases.ui, 'Hataskey UI', 'Misskey UI', 'ui switch'),
	}),
	setting({
		key: 'foldable', page: 'ui/kind', label: custom._ui.foldableSection, kind: 'segment', origin: 'hataskey', uis: ['simple'],
		store: local({ read: () => foldableLayoutMode.value, write: setFoldableLayoutMode, initial: 'auto' }),
		options: [
			{ value: 'auto', label: custom._ui.foldableModeAuto },
			{ value: 'on', label: custom._ui.foldableModeOn },
			{ value: 'off', label: custom._ui.foldableModeOff },
		],
		aliases: words(aliases.foldable, 'foldable fold'),
	}),
	setting({
		key: 'deviceKind', page: 'ui/kind', label: i18n.ts.overridedDeviceKind, kind: 'select', after: ['reload'],
		store: pref('overridedDeviceKind'),
		options: [
			{ value: null, label: i18n.ts.auto },
			{ value: 'smartphone', label: i18n.ts.smartphone },
			{ value: 'tablet', label: i18n.ts.tablet },
			{ value: 'desktop', label: i18n.ts.desktop },
		],
		aliases: words(aliases.deviceKind, 'device type'),
	}),
];
// #endregion

// #region ナビゲーション
async function openSideStudio(router: { pushByPath(path: string): void } | null | undefined): Promise<void> {
	(router ?? (await import('@/router.js')).mainRouter).pushByPath('/hata-side-studio');
}

const nav: SettingDef[] = [
	setting<string[]>({
		key: 'topNav', page: 'ui/nav', label: names.topNav, kind: 'order', uis: ['simple', 's', 'v', 'misskey'],
		store: chosenStore(() => (timelineTabs(currentUiId()) ?? timelineTabs('simple')!).store),
		prefNames: {
			'simpleUi.topNav': names.topNav,
			'simpleUi.showTrendingTab': editWindow.showTrendingTab,
			'simpleUi.showHatadyTab': editWindow.showHatadyTab,
			'simpleUi.extraTabOrder': `${i18n.ts._hata._hataskeyUi3.tabTrending} / Hatady: ${i18n.ts.rearrange}`,
			'virtual.timelineOrder': `Hataskey UI V: ${i18n.ts.rearrange}`,
			enableHomeTimeline: i18n.ts._timelines.home,
			enableLocalTimeline: i18n.ts._timelines.local,
			enableSocialTimeline: i18n.ts._timelines.social,
			enableGlobalTimeline: i18n.ts._timelines.global,
			enableMediaTimeline: i18n.ts._timelines.media,
			enableBubbleTimeline: i18n.ts._timelines.bubble,
			enableListTimeline: i18n.ts.lists,
			enableAntennaTimeline: i18n.ts.antennas,
			enableChannelTimeline: i18n.ts.channel,
		},
		// Misskey UI のタブ（pages/timeline.vue）は、開いたときの値のまま
		applied: () => {
			if (currentUiId() === 'misskey') suggestReload();
		},
		aliases: words(aliases.topNav, i18n.ts._hata._hataskeyUi3.tabTrending, 'Hatady', 'timeline tab'),
	}),
	setting<string[]>({
		key: 'bottomNav', page: 'ui/nav', label: names.bottomNav, kind: 'order', origin: 'hataskey', uis: ['simple', 's'],
		store: chosenStore(() => (bottomBar(currentUiId()) ?? bottomBar('simple')!).store),
		aliases: words(aliases.bottomNav, 'bottom navigation bar'),
	}),
	setting({
		key: 'sideStudio', page: 'ui/nav', label: names.sideStudio, kind: 'action', origin: 'hataskey', uis: ['simple', 's', 'c'], resettable: false,
		store: null,
		run: async context => openSideStudio(context?.router),
		aliases: words(aliases.sideMenu, 'HataSideStudio', 'side menu sidebar'),
	}),
	setting({
		key: 'navMenu', page: 'ui/nav', label: names.sideStudio, kind: 'nav', uis: ['misskey'],
		store: pref('menu'),
		aliases: words(aliases.sideMenu, i18n.ts.navbar, 'side menu navbar'),
		panel: panel(() => import('@/pages/settings-hub/panels/NavMenuPanel.vue')),
	}),
	setting({
		key: 'tabBarBottom', page: 'ui/nav', label: i18n.ts._settings.showPageTabBarBottom, kind: 'switch',
		store: pref('showPageTabBarBottom'),
		aliases: words(aliases.tabBarBottom, 'tab bar bottom'),
	}),
];
// #endregion

// #region RSS
const rssSwitches = prefPair(
	['simpleUi.deckRssEnabled', 'hataskeyUi3RssEnabled'],
	(v): UiId[] => [...v['simpleUi.deckRssEnabled'] ? ['simple'] as const : [], ...v.hataskeyUi3RssEnabled ? ['s'] as const : []],
	next => ({ 'simpleUi.deckRssEnabled': next.includes('simple'), hataskeyUi3RssEnabled: next.includes('s') }),
);

const feeds = prefPair(
	['simpleUi.deckRssFeeds', 'hataskeyUi3RssFeeds'],
	(v): Feed[] => mergeFeeds(v['simpleUi.deckRssFeeds'], v.hataskeyUi3RssFeeds),
	next => {
		const { deck, s } = splitFeeds({ deck: prefer.s['simpleUi.deckRssFeeds'], s: prefer.s.hataskeyUi3RssFeeds }, next);
		return { 'simpleUi.deckRssFeeds': deck, hataskeyUi3RssFeeds: s };
	},
);

const rssAt: SettingStore<UiId[]> = {
	...rssSwitches,
	set: async next => {
		const added = next.filter(ui => !rssSwitches.get().includes(ui));
		const deck = prefer.s['simpleUi.deckRssFeeds'];
		const s = prefer.s.hataskeyUi3RssFeeds;
		const saving = [rssSwitches.set(next)];
		// 一覧は 1 つに見えるので、フィードがまだ無い UI で表示するときは、もう片方の物を写す
		if (added.includes('simple') && deck.length === 0) saving.push(pref('simpleUi.deckRssFeeds').set(s));
		if (added.includes('s') && s.length === 0) saving.push(pref('hataskeyUi3RssFeeds').set(deck));
		await Promise.all(saving);
	},
	reset: () => rssAt.set(rssAt.initial()),
	snapshot: () => {
		const restores = [rssSwitches.snapshot(), feeds.snapshot()];
		return async () => { await Promise.all(restores.map(restore => restore())); };
	},
};

const rssDefs: SettingDef[] = [
	setting<any>({
		key: 'rssAt', page: 'ui/rss', label: names.rssAt, kind: 'chips', origin: 'hataskey',
		store: rssAt,
		locked: ui => ui === 'simple' || ui === 's' ? null : ui === 'misskey' ? states.statusbar : states.unsupported,
		prefNames: {
			'simpleUi.deckRssEnabled': `Hataskey UI: ${i18n.ts._hata._hatasabaUi._deck.showRss}`,
			hataskeyUi3RssEnabled: `Hataskey UI S: ${rss.enabled}`,
		},
		aliases: words(aliases.rss, rss.enabled, 'rss news'),
	}),
	setting<Feed[]>({
		key: 'rssFeeds', page: 'ui/rss', label: names.rssFeeds, kind: 'custom', origin: 'hataskey',
		store: feeds,
		prefNames: { 'simpleUi.deckRssFeeds': `Hataskey UI: ${rss.feeds}`, hataskeyUi3RssFeeds: `Hataskey UI S: ${rss.feeds}` },
		aliases: words(aliases.rss, rss.feedUrl, 'rss feed url'),
	}),
	setting({
		key: 'sRssAuto', page: 'ui/rss', label: `RSS: ${rss.autoSwitch}`, kind: 'switch', origin: 'hataskey', uis: ['s'],
		store: pref('hataskeyUi3RssAutoSwitch'),
		aliases: words(aliases.rss, 'rss auto'),
	}),
	setting({
		key: 'sRssSec', page: 'ui/rss', label: `RSS: ${rss.readSeconds}`, kind: 'segment', origin: 'hataskey', uis: ['s'],
		store: pref('hataskeyUi3RssReadSeconds'),
		options: ([6, 10, 15, 30] as const).map(value => ({ value, label: i18n.tsx._hata._settingsHub._ui.seconds({ n: String(value) }) })),
		aliases: words(aliases.rss, 'rss seconds'),
	}),
	setting({
		key: 'sRssRead', page: 'ui/rss', label: `RSS: ${rss.readMode}`, kind: 'segment', origin: 'hataskey', uis: ['s'],
		store: pref('hataskeyUi3RssReadMode'),
		options: [{ value: 'full', label: rss.full }, { value: 'summary', label: rss.summary }],
		aliases: words(aliases.rss, 'rss read'),
	}),
];
// #endregion

// #region 表示するもの
const widgetsC = uiC('showWidgets');
const widgetsArea = pref('enableWidgetsArea');
const canUseC = () => isUiAvailable('c');

async function setWidgetsArea(write: () => Promise<void>): Promise<void> {
	const before = prefer.s.enableWidgetsArea;
	await write();
	// Misskey UI の枠（ui/universal.vue）は、開いたときの値のまま
	if (prefer.s.enableWidgetsArea !== before && currentUiId() === 'misskey') suggestReload();
}

/** Hataskey UI と UI S は、いつも表示している */
const widgetAt: SettingStore<UiId[]> = {
	get: () => ['simple', 's', ...canUseC() && widgetsC.get() ? ['c'] as const : [], ...widgetsArea.get() ? ['misskey'] as const : []],
	set: async next => {
		await Promise.all([
			canUseC() && next.includes('c') !== widgetsC.get() ? widgetsC.set(next.includes('c')) : null,
			setWidgetsArea(() => widgetsArea.set(next.includes('misskey'))),
		]);
	},
	reset: () => widgetAt.set(widgetAt.initial()),
	initial: () => ['simple', 's', ...canUseC() ? ['c'] as const : [], 'misskey'],
	snapshot: () => {
		const restoreC = canUseC() ? widgetsC.snapshot() : null;
		const restoreArea = widgetsArea.snapshot();
		return async () => { await Promise.all([restoreC?.(), setWidgetsArea(restoreArea)]); };
	},
	showSaved: () => widgetsC.showSaved?.(),
	prefKeys: widgetsArea.prefKeys,
};

function widgetLock(ui: unknown): string | null {
	switch (ui) {
		case 'simple':
		case 's': return states.always;
		case 'c': return canUseC() ? null : i18n.ts.unavailable;
		case 'v': return states.unsupported;
		default: return null;
	}
}

const parts: SettingDef[] = [
	setting<any>({
		key: 'widgetAt', page: 'ui/parts', label: names.widgetAt, kind: 'chips',
		store: widgetAt, locked: widgetLock,
		aliases: words(aliases.widgetAt, i18n.ts.widgets, 'widget area'),
	}),
	setting({
		key: 'clockAt', page: 'ui/parts', label: names.clockAt, kind: 'switch', origin: 'hataskey',
		store: pref('simpleUi.deckClock'),
		aliases: words(aliases.clockAt, 'deck clock'),
	}),
	setting({
		key: 'onlineAt', page: 'ui/parts', label: names.onlineAt, kind: 'switch', origin: 'hataskey',
		store: pref('simpleUi.deckOnlineUsers'),
		aliases: words(aliases.onlineAt, 'deck online users'),
	}),
];
// #endregion

export const uiDefs: readonly SettingDef[] = [...kind, ...nav, ...rssDefs, ...parts];
