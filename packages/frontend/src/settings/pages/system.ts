/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { animImagesCaution } from '../defs/system.js';
import type { SettingCategory, SettingPage } from '../catalog.js';
import { i18n } from '@/i18n.js';

// 「動作とアクセシビリティ」のページの並び。項目の中身は defs/system.ts

const copy = i18n.ts._hata._settingsHub._system;
const groups = copy._groups;
const short = copy._short;

const motion: SettingPage = {
	path: 'system/motion', label: copy._pages.motion, icon: 'ti ti-transform', scene: 'motion',
	groups: [{
		rows: [
			{ as: 'tiles', items: [{ key: 'animation', icon: 'ti ti-transform' }] },
			{ as: 'note', items: [{ key: 'animation', text: i18n.ts.turnOffToImprovePerformance }] },
		],
	}, {
		rows: [{ as: 'tiles', items: [{ key: 'animMfm', icon: 'ti ti-palette', label: short.animMfm }] }],
	}, {
		rows: [{
			as: 'pictures', key: 'animImages', art: {
				always: { icon: 'ti ti-player-play' },
				interaction: { icon: 'ti ti-hand-finger' },
				inactive: { icon: 'ti ti-clock-play' },
				never: { icon: 'ti ti-player-pause' },
			},
		}, {
			as: 'caution', lines: animImagesCaution,
		}],
	}],
};

const control: SettingPage = {
	path: 'system/control', label: copy._pages.control, icon: 'ti ti-hand-finger', scene: 'control',
	groups: [{
		title: groups.touch,
		rows: [{
			as: 'tiles', items: [
				{ key: 'swipe', icon: 'ti ti-arrows-horizontal', label: short.swipe },
				{ key: 'pull', icon: 'ti ti-arrow-down', label: short.pull },
				{ key: 'haptic', icon: 'ti ti-device-mobile', label: short.haptic },
				{ key: 'keepOn', icon: 'ti ti-sun', label: short.keepOn },
				{ key: 'selectable', icon: 'ti ti-typography', label: short.selectable },
			],
		}],
	}, {
		rows: [
			{ as: 'select', key: 'menuStyle', icon: 'ti ti-menu-2' },
			{ as: 'select', key: 'contextMenu', icon: 'ti ti-pointer' },
		],
	}, {
		rows: [{
			as: 'tiles', items: [
				{ key: 'followConfirm', icon: 'ti ti-user-plus', label: short.followConfirm },
				{ key: 'followReplies', icon: 'ti ti-messages', label: short.followReplies },
			],
		}],
	}],
};

const perf: SettingPage = {
	path: 'system/perf', label: copy._pages.perf, icon: 'ti ti-gauge', scene: 'data',
	groups: [{
		title: groups.update,
		rows: [{
			as: 'tiles', items: [{ key: 'realtime', icon: 'ti ti-bolt', label: short.realtime }],
		}, {
			as: 'note', items: [{ key: 'realtime', text: i18n.ts._settings.realtimeMode_description }],
		}, {
			as: 'reveal', when: 'realtime', equals: false, rows: [{
				as: 'range', key: 'poll', low: { icon: 'ti ti-player-play' }, high: { icon: 'ti ti-player-track-next' },
			}],
		}],
	}, {
		title: groups.noLoad,
		rows: [{
			as: 'tiles', items: [
				{ key: 'dsMedia', icon: 'ti ti-photo', label: short.dsMedia },
				{ key: 'dsAvatar', icon: 'ti ti-user-circle', label: short.dsAvatar },
				{ key: 'dsUrl', icon: 'ti ti-link', label: short.dsUrl },
				{ key: 'dsThumb', icon: 'ti ti-app-window', label: short.dsThumb },
				{ key: 'dsCode', icon: 'ti ti-code', label: short.dsCode },
			],
		}, {
			as: 'links', items: [{ key: 'dsAll', icon: 'ti ti-antenna-bars-3', label: short.dsAll }],
		}],
	}, {
		title: groups.draw,
		rows: [{
			as: 'tiles', items: [
				{ key: 'hqPlaceholder', icon: 'ti ti-photo', label: short.hqPlaceholder },
				{ key: 'stickyIcons', icon: 'ti ti-pin', label: short.stickyIcons },
			],
		}, {
			as: 'note', items: [
				{ key: 'hqPlaceholder', text: i18n.ts.turnOffToImprovePerformance },
				{ key: 'stickyIcons', text: i18n.ts.turnOffToImprovePerformance },
			],
		}],
	}, {
		rows: [{
			as: 'range', key: 'pageCache', low: { icon: 'ti ti-file' }, high: { icon: 'ti ti-stack-2' },
		}, {
			as: 'note', items: [{ key: 'pageCache', text: i18n.ts.numberOfPageCacheDescription }],
		}],
	}],
};

const lang: SettingPage = {
	path: 'system/lang', label: copy._pages.lang, icon: 'ti ti-language', scene: 'lang',
	groups: [{
		rows: [{ as: 'select', key: 'lang', icon: 'ti ti-language' }],
	}, {
		rows: [{
			as: 'pictures', key: 'region', art: {
				N: { rects: [[16, 4, 40, 38, 'panel', 19], [16, 4, 40, 19, 'accent', 19]] },
				S: { rects: [[16, 4, 40, 38, 'panel', 19], [16, 23, 40, 19, 'accent', 19]] },
			},
		}],
	}, {
		rows: [{ as: 'tiles', items: [{ key: 'ads', icon: 'ti ti-ad' }] }],
	}],
};

const cp: SettingPage = {
	path: 'system/cp', label: 'CherryPick', icon: 'ti ti-cherry', origin: 'cherrypick', scene: 'motion',
	groups: [{
		title: groups.external,
		rows: [{
			as: 'tiles', items: [{ key: 'extWarn', icon: 'ti ti-external-link', label: short.extWarn }],
		}, {
			as: 'reveal', when: 'extWarn', rows: [{ as: 'links', items: [{ key: 'trusted', icon: 'ti ti-shield-check' }] }],
		}],
	}, {
		title: groups.search,
		rows: [{
			as: 'select', key: 'searchEngine', icon: 'ti ti-search',
		}, {
			as: 'reveal', when: 'searchEngine', equals: 'other', rows: [{
				as: 'fields', items: [
					{ key: 'searchUrl', icon: 'ti ti-link' },
					{ key: 'searchQuery', icon: 'ti ti-question-mark' },
				],
			}],
		}],
	}, {
		title: groups.connection,
		rows: [{ as: 'select', key: 'disconnected', icon: 'ti ti-plug-connected-x' }],
	}],
};

export const systemCategory: SettingCategory = {
	id: 'system', label: copy.title, icon: 'ti ti-accessible', hue: 195,
	pages: [motion, control, perf, lang, cp],
};
