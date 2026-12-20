/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { bottomBar } from '../bottom-bar.js';
import { currentUiId } from '../current-ui.js';
import { loadUiC } from '../v-store.js';
import { composerPositionRow } from './post.js';
import type { SettingCategory, SettingPage } from '../catalog.js';
import SetFeeds from '@/components/settings-hub/SetFeeds.vue';
import SetTimelineTabs from '@/components/settings-hub/SetTimelineTabs.vue';
import { i18n } from '@/i18n.js';
import UiArt from '@/pages/settings-hub/UiArt.vue';
import { basicTimelineIconClass } from '@/timelines.js';

// 「画面の構成」のページの並び。項目の中身は defs/ui.ts と defs/ui-each.ts

const copy = i18n.ts._hata._settingsHub._ui;
const names = copy._pages;
const short = copy._short;
const rss = i18n.ts._hata._hataskeyUi3._rss;
const widgets = i18n.ts._widgets;
const groups = copy._groups;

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
		title: groups.deckToolbar,
		rows: [{
			as: 'tiles', items: [
				{ key: 'clockAt', icon: 'ti ti-clock', label: widgets.clock },
				{ key: 'onlineAt', icon: 'ti ti-users', label: widgets.onlineUsers },
			],
		}],
	}],
};

/** 「設定する UI」で選んだ UI の組だけを出す */
const each: SettingPage = {
	path: 'ui/each', label: names.each, icon: 'ti ti-adjustments', scene: 'ui',
	// UI C の値だけが、サーバーにある
	onShown: async viewed => {
		if (viewed === 'c') await loadUiC();
	},
	groups: [{
		// 通常表示とデッキのどちらでも効く
		ui: 'simple',
		rows: [{ as: 'tiles', items: [{ key: 'topMenu', icon: 'ti ti-layout-navbar', label: short.topMenu }] }],
	}, {
		ui: 'simple', title: i18n.ts.deck,
		rows: [{
			as: 'tiles', items: [
				{ key: 'deckForce', icon: 'ti ti-columns-3', label: short.deckForce },
				{ key: 'deckSimple', icon: 'ti ti-menu-2', label: short.deckSimple },
				{ key: 'hdLock', icon: 'ti ti-lock' },
			],
		}, {
			as: 'pictures', key: 'hdBar', label: short.hdBar, art: {
				top: { rects: [[1, 1, 70, 44, 'panel', 5], [1, 1, 70, 9, 'accent']] },
				right: { rects: [[1, 1, 70, 44, 'panel', 5], [60, 1, 11, 44, 'accent']] },
				bottom: { rects: [[1, 1, 70, 44, 'panel', 5], [1, 36, 70, 9, 'accent']] },
			},
		}, {
			as: 'links', items: [{ key: 'deckTutorial', icon: 'ti ti-school', label: short.deckTutorial }],
		}],
	}, {
		ui: 'simple', title: i18n.ts._hata._hatasabaUi._simple.standardView,
		rows: [{
			as: 'tiles', items: [
				{ key: 'tabSwipe', icon: 'ti ti-arrows-horizontal', label: short.tabSwipe },
				{ key: 'pageHeader', icon: 'ti ti-text-caption', label: short.pageHeader },
			],
		}],
	}, {
		ui: 'simple',
		rows: [{ as: 'links', items: [{ key: 'hReset', icon: 'ti ti-refresh', danger: true }] }],
	}, {
		ui: 's',
		rows: [{
			as: 'two', rows: [{
				as: 'pictures', key: 'sMode', label: short.sMode, art: {
					false: { rects: [[1, 1, 70, 44, 'panel', 5], [5, 5, 10, 36], [19, 5, 48, 36, 'accent']] },
					true: { rects: [[1, 1, 70, 44, 'panel', 5], [5, 5, 18, 36, 'accent'], [27, 5, 18, 36, 'accent'], [49, 5, 18, 36, 'accent']] },
				},
			}, {
				as: 'pictures', key: 'sSize', art: {
					standard: { rects: [[6, 5, 60, 15], [6, 26, 60, 15, 'accent']] },
					small: { rects: [[6, 4, 60, 9], [6, 18, 60, 9, 'accent'], [6, 32, 60, 9]] },
				},
			}],
		}, {
			as: 'tiles', items: [
				{ key: 'sLive', icon: 'ti ti-bolt', label: i18n.ts._hata._hataskeyUi3.realtime },
				// Hataskey UI の組にもある、この端末の値
				{ key: 'tabSwipe', icon: 'ti ti-arrows-horizontal', label: short.tabSwipe },
			],
		}],
	}, {
		ui: 's', title: i18n.ts.postForm,
		rows: [composerPositionRow, {
			as: 'pictures', key: 'sEmojiPos', label: short.sEmojiPos, art: {
				afterShortcuts: { rects: [[1, 10, 70, 26, 'panel', 6], [6, 18, 10, 10], [19, 18, 10, 10], [32, 18, 10, 10, 'accent', 5], [56, 18, 10, 10]] },
				beforeVisibility: { rects: [[1, 10, 70, 26, 'panel', 6], [6, 18, 10, 10], [19, 18, 10, 10], [43, 18, 10, 10, 'accent', 5], [56, 18, 10, 10]] },
			},
		}, {
			as: 'select', key: 'sShort1', icon: 'ti ti-pencil', label: i18n.tsx._hata._settingsHub._ui._short.sShort({ n: '1' }),
		}, {
			as: 'select', key: 'sShort2', icon: 'ti ti-pencil', label: i18n.tsx._hata._settingsHub._ui._short.sShort({ n: '2' }),
		}],
	}, {
		ui: 's',
		rows: [{ as: 'links', items: [{ key: 'sReset', icon: 'ti ti-refresh', danger: true }] }],
	}, {
		ui: 'c',
		rows: [{
			as: 'tiles', items: [
				{ key: 'cProgress', icon: 'ti ti-progress', label: short.cProgress },
				{ key: 'cExample', icon: 'ti ti-bulb', label: short.cExample },
				{ key: 'cMotion', icon: 'ti ti-transform' },
			],
		}],
	}, {
		ui: 'v', title: groups.scenery,
		rows: [{
			as: 'pictures', key: 'vTime', art: { clock: { icon: 'ti ti-clock' }, cycle: { icon: 'ti ti-refresh' }, fixed: { icon: 'ti ti-pin' } },
		}, {
			as: 'reveal', when: 'vTime', equals: 'fixed', rows: [{ as: 'range', key: 'vHour', label: short.vHour, low: { icon: 'ti ti-moon' }, high: { icon: 'ti ti-sun' } }],
		}, {
			as: 'pictures', key: 'vWeather', art: {
				null: { icon: 'ti ti-wand' }, clear: { icon: 'ti ti-sun' }, rainLight: { icon: 'ti ti-cloud-rain' }, snow: { icon: 'ti ti-snowflake' }, sakura: { icon: 'ti ti-flower' }, leaves: { icon: 'ti ti-leaf' },
			},
		}, {
			as: 'pictures', key: 'vOlive', art: { auto: { icon: 'ti ti-tree' }, off: { icon: 'ti ti-minus' } },
		}],
	}, {
		ui: 'v', title: i18n.ts.display,
		rows: [{
			as: 'links', items: [{ key: 'vRing', icon: 'ti ti-carousel-horizontal' }],
		}, {
			as: 'pictures', key: 'vSource', art: {
				home: { icon: basicTimelineIconClass('home') }, local: { icon: basicTimelineIconClass('local') }, social: { icon: basicTimelineIconClass('social') }, global: { icon: basicTimelineIconClass('global') },
			},
		}, {
			as: 'tiles', items: [
				{ key: 'vMascot', icon: 'ti ti-ghost' },
				{ key: 'vFloat', icon: 'ti ti-flame' },
				{ key: 'vInvisible', icon: 'ti ti-eye-off', label: short.vInvisible },
			],
		}],
	}, {
		ui: 'v',
		rows: [{
			as: 'tiles', items: [{ key: 'vSound', icon: 'ti ti-volume', label: groups.ambience }],
		}, {
			as: 'reveal', when: 'vSound', rows: [{ as: 'range', key: 'vVol', label: i18n.ts.volume, low: { icon: 'ti ti-volume-3' }, high: { icon: 'ti ti-volume' } }],
		}],
	}, {
		ui: 'v',
		rows: [{
			as: 'pictures', key: 'vQuality', art: {
				auto: { icon: 'ti ti-wand' },
				low: { rects: [[30, 17, 12, 12, 'accent']] },
				medium: { rects: [[26, 13, 20, 20, 'accent']] },
				high: { rects: [[21, 8, 30, 30, 'accent']] },
			},
		}, {
			as: 'links', items: [{ key: 'vDetail', icon: 'ti ti-adjustments' }],
		}],
	}, {
		ui: 'misskey', title: i18n.ts.menu,
		rows: [{
			as: 'two', rows: [{
				as: 'pictures', key: 'menuDisplay', label: i18n.ts.display, art: {
					sideFull: { rects: [[1, 1, 70, 44, 'panel', 5], [5, 5, 20, 36, 'accent']] },
					sideIcon: { rects: [[1, 1, 70, 44, 'panel', 5], [5, 5, 8, 36, 'accent']] },
				},
			}, {
				as: 'tiles', items: [
					{ key: 'navbarSub', icon: 'ti ti-plus', label: short.navbarSub },
					{ key: 'titlebar', icon: 'ti ti-layout-navbar', label: short.titlebar },
				],
			}],
		}, {
			as: 'links', items: [{ key: 'statusbar', icon: 'ti ti-layout-bottombar' }],
		}],
	}, {
		ui: 'misskey', title: i18n.ts.deck,
		rows: [{
			as: 'links', items: [{ key: 'dkWall', icon: 'ti ti-photo', label: i18n.ts.wallpaper }],
		}, {
			as: 'two', rows: [{
				as: 'pictures', key: 'dkAlign', art: {
					left: { rects: [[1, 1, 70, 44, 'panel', 5], [5, 5, 14, 36, 'accent'], [22, 5, 14, 36, 'accent']] },
					center: { rects: [[1, 1, 70, 44, 'panel', 5], [20.5, 5, 14, 36, 'accent'], [37.5, 5, 14, 36, 'accent']] },
				},
			}, {
				as: 'pictures', key: 'dkNav', art: {
					left: { rects: [[1, 1, 70, 44, 'panel', 5], [1, 1, 11, 44, 'accent']] },
					top: { rects: [[1, 1, 70, 44, 'panel', 5], [1, 1, 70, 9, 'accent']] },
					bottom: { rects: [[1, 1, 70, 44, 'panel', 5], [1, 36, 70, 9, 'accent']] },
				},
			}],
		}, {
			as: 'two', rows: [{
				as: 'pictures', key: 'dkMenu', art: {
					right: { rects: [[1, 1, 70, 44, 'panel', 5], [60, 1, 11, 44, 'accent']] },
					bottom: { rects: [[1, 1, 70, 44, 'panel', 5], [1, 36, 70, 9, 'accent']] },
				},
			}, {
				as: 'range', key: 'dkGap', low: { icon: 'ti ti-arrows-minimize' }, high: { icon: 'ti ti-arrows-maximize' },
			}],
		}, {
			as: 'tiles', items: [
				{ key: 'dkMain', icon: 'ti ti-layout-columns' },
				{ key: 'dkWindow', icon: 'ti ti-app-window' },
				{ key: 'dkSimple', icon: 'ti ti-file-text' },
				{ key: 'dkSync', icon: 'ti ti-refresh', label: short.dkSync },
			],
		}],
	}],
};

export const uiCategory: SettingCategory = {
	id: 'ui', label: copy.title, icon: 'ti ti-layout-dashboard', hue: 5,
	pages: [kind, nav, rssPage, parts, each],
};
