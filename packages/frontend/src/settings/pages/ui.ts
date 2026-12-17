/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { bottomBar } from '../bottom-bar.js';
import { currentUiId } from '../current-ui.js';
import { loadUiC } from '../v-store.js';
import type { SettingCategory, SettingPage } from '../catalog.js';
import SetFeeds from '@/components/settings-hub/SetFeeds.vue';
import SetTimelineTabs from '@/components/settings-hub/SetTimelineTabs.vue';
import { i18n } from '@/i18n.js';
import UiArt from '@/pages/settings-hub/UiArt.vue';

// 「画面の構成」のページの並び。項目の中身は defs/ui.ts

const copy = i18n.ts._hata._settingsHub._ui;
const names = copy._pages;
const short = copy._short;
const rss = i18n.ts._hata._hataskeyUi3._rss;
const widgets = i18n.ts._widgets;

const kind: SettingPage = {
	path: 'ui/kind', label: names.kind, icon: 'ti ti-layout-board', scene: 'ui',
	groups: [{
		rows: [{ as: 'uis', key: 'ui', icon: 'ti ti-layout-board', single: true, art: UiArt }],
	}, {
		rows: [{
			as: 'two', rows: [{
				as: 'pictures', key: 'foldable', label: short.foldable, art: {
					auto: { icon: 'ti ti-wand' },
					on: { rects: [[1, 3, 34, 40, 'panel', 6], [37, 3, 34, 40, 'panel', 6], [8, 10, 20, 26, 'accent']] },
					off: { rects: [[19, 3, 34, 40, 'panel', 6], [26, 10, 20, 26, 'accent']] },
				},
			}, {
				as: 'select', key: 'deviceKind', icon: 'ti ti-devices',
			}],
		}],
	}],
};

const nav: SettingPage = {
	path: 'ui/nav', label: names.nav, icon: 'ti ti-layout-navbar', scene: 'nav',
	groups: [{
		rows: [{ as: 'custom', key: 'topNav', component: SetTimelineTabs, icon: 'ti ti-layout-navbar' }],
	}, {
		rows: [{
			as: 'order', key: 'bottomNav', icon: 'ti ti-layout-bottombar', items: () => bottomBar(currentUiId())?.items() ?? [],
			get max() { return bottomBar(currentUiId())?.max; },
			get fixed() { return bottomBar(currentUiId())?.fixed; },
		}],
	}, {
		rows: [{
			as: 'links', items: [
				{ key: 'sideStudio', icon: 'ti ti-layout-sidebar' },
				{ key: 'navMenu', icon: 'ti ti-layout-sidebar' },
			],
		}, {
			as: 'tiles', items: [{ key: 'tabBarBottom', icon: 'ti ti-layout-bottombar', label: short.tabBarBottom }],
		}],
	}],
};

const rssPage: SettingPage = {
	path: 'ui/rss', label: 'RSS', icon: 'ti ti-rss', scene: 'rss',
	groups: [{
		rows: [{ as: 'uis', key: 'rssAt', icon: 'ti ti-devices', label: short.rssAt, art: UiArt, part: 'rss' }],
	}, {
		rows: [{ as: 'custom', key: 'rssFeeds', component: SetFeeds, icon: 'ti ti-rss', label: rss.feeds }],
	}, {
		rows: [{
			as: 'tiles', items: [{ key: 'sRssAuto', icon: 'ti ti-player-play', label: short.sRssAuto }],
		}, {
			as: 'reveal', when: 'sRssAuto', rows: [{ as: 'pictures', key: 'sRssSec', label: short.sRssSec }],
		}],
	}, {
		rows: [{
			as: 'pictures', key: 'sRssRead', label: short.sRssRead, art: { full: { icon: 'ti ti-file-text' }, summary: { icon: 'ti ti-list' } },
		}],
	}],
};

const parts: SettingPage = {
	path: 'ui/parts', label: names.parts, icon: 'ti ti-apps', scene: 'parts', onShown: loadUiC,
	groups: [{
		rows: [{ as: 'uis', key: 'widgetAt', icon: 'ti ti-layout-sidebar-right', label: i18n.ts.widgets, art: UiArt, part: 'widget' }],
	}, {
		rows: [{ as: 'uis', key: 'rssAt', icon: 'ti ti-rss', label: 'RSS', art: UiArt, part: 'rss' }],
	}, {
		title: copy._groups.deckToolbar,
		rows: [{
			as: 'tiles', items: [
				{ key: 'clockAt', icon: 'ti ti-clock', label: widgets.clock },
				{ key: 'onlineAt', icon: 'ti ti-users', label: widgets.onlineUsers },
			],
		}],
	}],
};

export const uiCategory: SettingCategory = {
	id: 'ui', label: copy.title, icon: 'ti ti-layout-dashboard', hue: 5,
	pages: [kind, nav, rssPage, parts],
};
