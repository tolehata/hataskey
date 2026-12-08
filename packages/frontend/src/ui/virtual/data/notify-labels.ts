/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 通知の板（VNotifySheet）のタブ・フィルタの種類・日付の見出しの字。移した logic/notify-filter.js の表（NOTIFY_TABS・NOTIFY_TYPES の label・
// groupByDay の既定）は日本語の直書きなので、画面の字は id（鍵）から locales の _hata._uiV.notify を引いて出す。日本語は notify-filter.js と同じ。
// 日付の見出しは、今日は本物の i18n.ts.today、昨日は _uiV.notify.yesterday、月日は Intl（いまの表示の言語。月と日だけ。日本語は「12月3日」、英語は「December 3」）。
// 行の時刻も Intl（日本語は「10:05」、英語は「10:05 AM」）。

import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';

/** 引ける字だけを返す（ない鍵は空） */
function pick(table: object, key: string): string {
	const value = Object.hasOwn(table, key) ? (table as Record<string, unknown>)[key] : undefined;
	return typeof value === 'string' ? value : '';
}

/** タブの名前（all・mention・direct・standard・hatady・hatask・hataFeed） */
export function notifyTabName(id: string): string {
	return pick(i18n.ts._hata._uiV.notify.tabNames, id);
}

/** フィルタの種類の名前（reaction・reply・…・hatask・hataFeed） */
export function notifyTypeName(id: string): string {
	return pick(i18n.ts._hata._uiV.notify.typeNames, id);
}

/** 言語ごとの書式（月日と時刻。1 度だけ作って使い回す） */
const dayFormats = new Map<string, Intl.DateTimeFormat>();
const timeFormats = new Map<string, Intl.DateTimeFormat>();

/** 書式を作る。Intl が知らない言語（kab-KAB など）は、本物の utility/intl-const.ts と同じく en-US に逃がす */
function cachedFormat(cache: Map<string, Intl.DateTimeFormat>, lang: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	let format = cache.get(lang);
	if (!format) {
		try {
			format = new Intl.DateTimeFormat(lang, options);
		} catch (err) {
			console.warn('Unsupported locale for date format, falling back to en-US', err);
			format = new Intl.DateTimeFormat('en-US', options);
		}
		cache.set(lang, format);
	}
	return format;
}

/** 月日の書式 */
function dayFormat(lang: string): Intl.DateTimeFormat {
	return cachedFormat(dayFormats, lang, { month: 'long', day: 'numeric' });
}

/** 行の時刻の字（時と分）。lang を省くと本物の画面の表示言語 */
export function notifyTime(at: number, lang: string = versatileLang): string {
	return cachedFormat(timeFormats, lang, { hour: '2-digit', minute: '2-digit' }).format(at);
}

/** 日付の見出しの字（groupByDay の第 3 引数）。lang は月日の書き方に使う言語（省くと本物の画面の表示言語） */
export function notifyDayLabels(lang: string = versatileLang): { today: string; yesterday: string; date: (d: Date) => string } {
	const format = dayFormat(lang);
	return {
		today: i18n.ts.today,
		yesterday: i18n.ts._hata._uiV.notify.yesterday,
		date: d => format.format(d),
	};
}
