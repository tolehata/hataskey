/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { loadHata, MOOD_ICONS } from './notify.js';
import type { SettingCategory, SettingGroup, SettingPage } from '../catalog.js';
import { i18n } from '@/i18n.js';

// 「Hataskeyアプリ」のページの並び。項目の中身は defs/apps.ts

const copy = i18n.ts._hata._settingsHub._apps;
const notifyShort = i18n.ts._hata._settingsHub._notify._short;

// 通知の項目の持ち主は「通知とサウンド › Hataskey」。アプリのページにも、同じ項目を添える（モックの pages.js）

const hataskNotify: SettingGroup = {
	title: i18n.ts.notifications,
	rows: [{
		as: 'tiles', items: [
			{ key: 'htTodo', icon: 'ti ti-checkbox', label: notifyShort.htTodo },
			{ key: 'htShared', icon: 'ti ti-calendar-event', label: notifyShort.htShared },
			{ key: 'htMood', icon: 'ti ti-mood-smile', label: notifyShort.htMood },
		],
	}, {
		as: 'reveal', when: 'htMood', rows: [{ as: 'chips', key: 'htMoodTime', icon: 'ti ti-clock', icons: MOOD_ICONS }],
	}],
};

const quakeNotify: SettingGroup = {
	rows: [{
		as: 'tiles', items: [{ key: 'eqNotify', icon: 'ti ti-wave-sine', label: notifyShort.eqNotify }],
	}, {
		as: 'reveal', when: 'eqNotify', rows: [
			{ as: 'pictures', key: 'eqMode' },
			{ as: 'reveal', when: 'eqMode', equals: 'intensity', rows: [{ as: 'select', key: 'eqMin', icon: 'ti ti-chart-bar' }] },
		],
	}],
};

const mascotNotify: SettingGroup = {
	title: i18n.ts.notifications,
	rows: [{
		as: 'tiles', items: [{ key: 'msNotify', icon: 'ti ti-message-circle' }],
	}, {
		as: 'reveal', when: 'msNotify', rows: [{
			as: 'tiles', items: [{ key: 'msReplaceToast', icon: 'ti ti-bell-off', label: notifyShort.msReplaceToast }],
		}],
	}],
};

const hatask: SettingPage = {
	path: 'apps/hatask', scene: 'appsHatask', label: 'Hatask', app: 'hatask', icon: 'ti ti-checkbox', origin: 'hataskey',
	onShown: loadHata,
	groups: [hataskNotify],
};

const hatady: SettingPage = {
	path: 'apps/hatady', scene: 'appsHatady', label: 'Hatady', app: 'hatady', icon: 'ti ti-book', origin: 'hataskey',
	groups: [{
		title: i18n.ts.notifications,
		rows: [{ as: 'whom', items: [{ key: 'rcv_hatady', icon: 'ti ti-heart-handshake' }] }],
	}],
};

const hatafeed: SettingPage = {
	path: 'apps/hatafeed', scene: 'appsHataFeed', label: 'HataFeed', app: 'hatafeed', icon: 'ti ti-message-report', origin: 'hataskey',
	groups: [{
		title: i18n.ts.notifications,
		rows: [{ as: 'tiles', items: [{ key: 'rcv_hatafeed', icon: 'ti ti-rss' }] }],
	}],
};

const quake: SettingPage = {
	path: 'apps/quake', scene: 'appsQuake', label: copy._pages.quake, icon: 'ti ti-activity-heartbeat', origin: 'hataskey',
	onShown: loadHata,
	groups: [quakeNotify],
};

const mascot: SettingPage = {
	path: 'apps/mascot', scene: 'appsMascot', label: copy._pages.mascot, icon: 'ti ti-ghost', origin: 'hataskey',
	onShown: loadHata,
	groups: [mascotNotify],
};

export const appsCategory: SettingCategory = {
	id: 'apps', label: copy.title, icon: 'ti ti-apps', hue: 120,
	pages: [hatask, hatady, hatafeed, quake, mascot],
};
