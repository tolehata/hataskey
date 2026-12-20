/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { driveSummary, loadDriveSummary } from '../drive-summary.js';
import type { SettingArt, SettingCategory, SettingPage } from '../catalog.js';
import bytes from '@/filters/bytes.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';

// 「ドライブとデータ」のページの並び。項目の中身は defs/data.ts

const copy = i18n.ts._hata._settingsHub._data;
const groups = copy._groups;
const short = copy._short;

/** 使用量と容量。取れるまでは空 */
function usageText(): string {
	const { usage, capacity } = driveSummary.value;
	return usage == null || capacity == null ? '' : `${bytes(usage, 1)} / ${bytes(capacity, 1)}`;
}

/** 保存先のフォルダーの名前。ルートは「-」。取れるまでは空 */
function folderText(): string {
	return prefer.r.uploadFolder.value == null ? '-' : driveSummary.value.folder ?? '';
}

/** 画像と動画の圧縮の、4 段階の絵（小さくなるほど、容量が軽い） */
const quality: Record<string, SettingArt> = {
	0: { rects: [[8, 6, 56, 34, 'accent', 4]] },
	1: { rects: [[14, 10, 44, 27, 'accent', 4]] },
	2: { rects: [[20, 13, 32, 20, 'accent', 4]] },
	3: { rects: [[26, 17, 20, 12, 'accent', 3]] },
};

const drive: SettingPage = {
	path: 'data/drive', label: copy._pages.drive, icon: 'ti ti-cloud', scene: 'dataDrive',
	// 使用量と、保存先のフォルダーの名前は、サーバーに聞く
	onShown: loadDriveSummary,
	groups: [{
		rows: [{
			as: 'links', items: [
				{ key: 'driveUsage', icon: 'ti ti-database', value: usageText },
				{ key: 'driveClean', icon: 'ti ti-eraser' },
				{ key: 'uploadFolder', icon: 'ti ti-folder', value: folderText },
			],
		}],
	}, {
		title: groups.compression,
		rows: [{
			as: 'two', rows: [
				{ as: 'pictures', key: 'imgQ', label: i18n.ts.image, art: quality, hint: copy._hint.compression },
				{ as: 'pictures', key: 'movQ', label: i18n.ts.video, art: quality, hint: copy._hint.compression },
			],
		}],
	}, {
		title: groups.upload,
		rows: [{
			as: 'tiles', items: [
				{ key: 'keepFilename', icon: 'ti ti-file-text', label: short.keepFilename },
				{ key: 'alwaysSensitive', icon: 'ti ti-eye-off', label: short.alwaysSensitive },
				{ key: 'autoSensitive', icon: 'ti ti-wand', label: short.autoSensitive },
			],
		}],
	}, {
		title: groups.watermark,
		rows: [{
			as: 'links', items: [{ key: 'watermark', icon: 'ti ti-copyright' }],
		}, {
			as: 'select', key: 'watermarkDefault', icon: 'ti ti-photo',
		}, {
			as: 'tiles', items: [{ key: 'watermarkSync', icon: 'ti ti-refresh', label: short.watermarkSync }],
		}],
	}],
};

const backup: SettingPage = {
	path: 'data/backup', label: copy._pages.backup, icon: 'ti ti-cloud-upload', scene: 'dataBackup',
	groups: [{
		rows: [{
			as: 'tiles', items: [{ key: 'autoBackup', icon: 'ti ti-cloud-upload' }],
		}, {
			as: 'links', items: [{ key: 'cloudBackup', icon: 'ti ti-cloud-upload' }],
		}],
	}, {
		title: groups.sync,
		rows: [{
			// 持ち主は「ドライブ」。ここにも添える
			as: 'tiles', items: [{ key: 'watermarkSync', icon: 'ti ti-copyright', label: short.watermarkPresets }],
		}],
	}, {
		rows: [{
			as: 'links', items: [
				{ key: 'profileNow', icon: 'ti ti-device-mobile', value: () => prefer.profile.name || `(${i18n.ts.noName})` },
				{ key: 'profilesList', icon: 'ti ti-stack-2' },
				{ key: 'hataTransfer', icon: 'ti ti-file-export' },
			],
		}],
	}],
};

const exportData: SettingPage = {
	path: 'data/export', label: copy._pages.export, icon: 'ti ti-package', scene: 'dataExport',
	groups: [{
		title: groups.exportTitle,
		rows: [{
			as: 'links', items: [
				{ key: 'expNotes', icon: 'ti ti-pencil', label: i18n.ts._exportOrImport.allNotes },
				{ key: 'expFav', icon: 'ti ti-star', label: i18n.ts._exportOrImport.favoritedNotes },
				{ key: 'expClip', icon: 'ti ti-paperclip', label: i18n.ts._exportOrImport.clips },
				{ key: 'expFollow', icon: 'ti ti-user-plus', label: i18n.ts._exportOrImport.followingList },
				{ key: 'expList', icon: 'ti ti-list', label: i18n.ts._exportOrImport.userLists },
				{ key: 'expMute', icon: 'ti ti-volume-off', label: i18n.ts._exportOrImport.muteList },
				{ key: 'expBlock', icon: 'ti ti-ban', label: i18n.ts._exportOrImport.blockingList },
				{ key: 'expAnt', icon: 'ti ti-antenna', label: i18n.ts.antennas },
			],
		}],
	}, {
		title: groups.importTitle,
		rows: [{
			as: 'links', items: [
				{ key: 'impFollow', icon: 'ti ti-user-plus', label: i18n.ts._exportOrImport.followingList },
				{ key: 'impList', icon: 'ti ti-list', label: i18n.ts._exportOrImport.userLists },
				{ key: 'impMute', icon: 'ti ti-volume-off', label: i18n.ts._exportOrImport.muteList },
				{ key: 'impBlock', icon: 'ti ti-ban', label: i18n.ts._exportOrImport.blockingList },
				{ key: 'impAnt', icon: 'ti ti-antenna', label: i18n.ts.antennas },
			],
		}],
	}],
};

const cache: SettingPage = {
	path: 'data/cache', label: copy._pages.cache, icon: 'ti ti-refresh', scene: 'dataCache',
	groups: [{
		rows: [{
			as: 'links', items: [
				{ key: 'clearCache', icon: 'ti ti-refresh' },
				{ key: 'tips', icon: 'ti ti-bulb' },
				{ key: 'tipsOff', icon: 'ti ti-bulb-off' },
				{ key: 'readChats', icon: 'ti ti-checks' },
			],
		}],
	}],
};

export const dataCategory: SettingCategory = {
	id: 'data', label: copy.title, icon: 'ti ti-database', hue: 215,
	pages: [drive, backup, exportData, cache],
};
