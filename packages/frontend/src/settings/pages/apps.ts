/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { savedHataskZone } from '../defs/apps.js';
import { hataskExportReminderStore, loadMascotSettings } from '../notify-stores.js';
import { loadHata, MOOD_ICONS } from './notify.js';
import type { SettingCategory, SettingGroup, SettingPage, SettingRow } from '../catalog.js';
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

const ms = copy._mascot;
const mascotShort = ms._short;
const devices = { pc: 'ti ti-device-laptop', sp: 'ti ti-device-mobile' };
const mascotCopy = i18n.ts._hata._mascotSettings;

/** マスコットを表示する端末が 1 つも無いときは、表示の行をしまう */
const whenShown = (rows: SettingRow[]): SettingRow[] => [{ as: 'reveal', when: 'msAt', rows }];

const mascotGroups: SettingGroup[] = [{
	rows: [
		{ as: 'two', rows: [
			{ as: 'chips', key: 'msAt', icon: 'ti ti-ghost', icons: devices },
			{ as: 'chips', key: 'msEyeAt', icon: 'ti ti-eye', icons: devices },
		] },
		{ as: 'note', items: [{ key: 'msEyeAt', text: mascotCopy.eyeReducedMotionNote }] },
		{ as: 'chips', key: 'msDecoAt', icon: 'ti ti-sticker', icons: devices },
	],
}, {
	rows: whenShown([{ as: 'tiles', items: [{ key: 'msName', icon: 'ti ti-id', label: mascotShort.msName }] }]),
}, {
	title: ms._groups.phrases,
	rows: whenShown([
		{ as: 'pictures', key: 'msFreq' },
		{ as: 'reveal', when: 'msFreq', equals: 'custom', rows: [{ as: 'two', rows: [
			{ as: 'fields', items: [{ key: 'msMin', icon: 'ti ti-clock-down', label: mascotShort.msMin }] },
			{ as: 'fields', items: [{ key: 'msMax', icon: 'ti ti-clock-up', label: mascotShort.msMax }] },
		] }] },
		{
			as: 'tiles', items: [
				{ key: 'msNotify', icon: 'ti ti-bell', label: mascotShort.msNotify },
				{ key: 'msHatask', icon: 'ti ti-checkbox', label: mascotShort.msHatask },
				{ key: 'msUnread', icon: 'ti ti-number-123', label: mascotShort.msUnread },
				{ key: 'msBirthday', icon: 'ti ti-cake', label: mascotShort.msBirthday },
				{ key: 'msRandom', icon: 'ti ti-message-circle', label: mascotShort.msRandom },
			],
		},
		{ as: 'reveal', when: 'msNotify', rows: [
			{ as: 'tiles', items: [{ key: 'msReplaceToast', icon: 'ti ti-message-off', label: notifyShort.msReplaceToast }] },
			{ as: 'range', key: 'msFace', low: { icon: 'ti ti-hourglass-low' }, high: { icon: 'ti ti-hourglass-high' } },
		] },
	]),
}, {
	title: ms._groups.look,
	rows: whenShown([
		{ as: 'two', rows: [
			{ as: 'range', key: 'msDim', low: { icon: 'ti ti-circle-dashed' }, high: { icon: 'ti ti-circle-filled' } },
			{ as: 'colors', key: 'msDimC', icons: ['ti ti-background'], labels: [ms.dimColor] },
		] },
		{ as: 'two', rows: [
			{ as: 'range', key: 'msLine', low: { icon: 'ti ti-line-dashed' }, high: { icon: 'ti ti-line' } },
			{ as: 'colors', key: 'msLineC', icons: ['ti ti-border-outer'], labels: [ms.lineColor] },
		] },
		{ as: 'note', items: [{ key: 'msLine', text: mascotCopy.outlineDescription }] },
	]),
}, {
	rows: whenShown([{ as: 'range', key: 'msBack', low: { icon: 'ti ti-clock-bolt' }, high: { icon: 'ti ti-clock-pause' } }]),
}, {
	rows: [{ as: 'links', items: [{ key: 'msChars', icon: 'ti ti-brush', label: mascotShort.msChars }] }],
}, {
	// まだ同意していない人には、行の代わりに案内と、同意の画面があるマスコットの画面への入口を出す
	rows: [
		{ as: 'note', items: [{ key: 'msConsent', text: ms.consentNote, label: mascotCopy.consentTitle }] },
		{ as: 'links', items: [{ key: 'msConsent', icon: 'ti ti-ghost' }] },
	],
}];

async function loadMascot(): Promise<void> {
	const [, mascot] = await Promise.allSettled([loadHata(), loadMascotSettings()]);
	if (mascot.status === 'rejected') {
		console.error(mascot.reason);
		os.toast(ms.loadFailed);
	}
}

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
			as: 'links', items: [{ key: 'htExport', icon: 'ti ti-file-export' }, { key: 'htHelp', icon: 'ti ti-help-circle', label: short.htHelp }],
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
		rows: [{ as: 'links', items: [
			{ key: 'hdField', icon: 'ti ti-tag' },
			{ key: 'hdExport', icon: 'ti ti-file-export', label: short.hdExport },
			{ key: 'hdHelp', icon: 'ti ti-help-circle', label: short.htHelp },
		] }],
	}, {
		title: i18n.ts.notifications,
		rows: [{ as: 'whom', items: [{ key: 'rcv_hatady', icon: 'ti ti-heart-handshake' }] }],
	}],
};

const hatafeed: SettingPage = {
	path: 'apps/hatafeed', scene: 'appsHataFeed', label: 'HataFeed', app: 'hatafeed', icon: 'ti ti-message-report', origin: 'hataskey',
	groups: [{
		rows: [{ as: 'links', items: [
			{ key: 'hfProject', icon: 'ti ti-folder', label: short.hfProject },
			{ key: 'hfExport', icon: 'ti ti-file-export' },
			{ key: 'hfHelp', icon: 'ti ti-help-circle', label: short.htHelp },
		] }],
	}, {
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
	onShown: loadMascot,
	groups: mascotGroups,
};

export const appsCategory: SettingCategory = {
	id: 'apps', label: copy.title, icon: 'ti ti-apps', hue: 120,
	pages: [hatask, hatady, hatafeed, quake, mascot],
};
