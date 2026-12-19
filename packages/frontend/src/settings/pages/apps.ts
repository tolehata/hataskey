/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { savedHataskZone } from '../defs/apps.js';
import { hataskExportReminderStore } from '../notify-stores.js';
import { loadHata, MOOD_ICONS } from './notify.js';
import type { SettingCategory, SettingGroup, SettingPage } from '../catalog.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { formatHataskTimeZone } from '@/utility/hatask-mood-reminder.js';

// 「Hataskeyアプリ」のページの並び。項目の中身は defs/apps.ts

const copy = i18n.ts._hata._settingsHub._apps;
const notifyShort = i18n.ts._hata._settingsHub._notify._short;
const short = copy._short;

/** Hatask の値は「通知とサウンド › Hataskey」と同じ保存先。書き出しのリマインドは別の鍵なので、ここで一緒に読む */
async function loadHatask(): Promise<void> {
	const [, reminder] = await Promise.allSettled([loadHata(), hataskExportReminderStore.load()]);
	if (reminder.status === 'rejected') {
		console.error(reminder.reason);
		os.toast(i18n.ts._hata._settingsHub._notify._load.failed);
	}
}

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
	onShown: loadHatask,
	groups: [{
		rows: [{ as: 'links', items: [{ key: 'hgHome', icon: 'ti ti-layout-grid', label: short.hgHome }, { key: 'hgPlus', icon: 'ti ti-plus', label: short.hgPlus }, { key: 'hgNav', icon: 'ti ti-layout-navbar', label: short.hgNav }] }],
	}, {
		rows: [{ as: 'pictures', key: 'week' }],
	}, hataskNotify, {
		title: copy._groups.mood,
		rows: [{
			as: 'tiles', items: [
				{ key: 'moodReview', icon: 'ti ti-history', label: short.moodReview },
				{ key: 'moodAvg', icon: 'ti ti-trending-up', label: short.moodAvg },
			],
		}],
	}, {
		rows: [{ as: 'tiles', items: [{ key: 'htAnim', icon: 'ti ti-transform', label: short.htAnim }] }],
	}, {
		title: copy._groups.data,
		rows: [{
			as: 'links', items: [{ key: 'htExport', icon: 'ti ti-file-export' }],
		}, {
			as: 'tiles', items: [{ key: 'htExportRemind', icon: 'ti ti-bell', label: short.htExportRemind }],
		}, {
			as: 'links', items: [{ key: 'htTz', icon: 'ti ti-world', label: short.htTz, value: () => formatHataskTimeZone(savedHataskZone()) }],
		}, {
			as: 'note', items: [{ key: 'htTz', text: copy._notes.htTz }],
		}],
	}],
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
	groups: [quakeNotify, {
		rows: [
			{ as: 'select', key: 'eqPref', icon: 'ti ti-map-pin' },
			{ as: 'pictures', key: 'eqPoll' },
		],
	}],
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
