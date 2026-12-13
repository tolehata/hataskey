/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';
import type { HataSeason } from '@/utility/hata-look.js';

// 旗鯖fork: HataGoes の「今日の窓」の文言。スライドの形と読み込みは utility/hata-carousel.ts。

/** 時間帯のあいさつ。文末の「、」で行を分ける（デザインの「文は、と。で改行」）。 */
export function hataTodayGreeting(now: Date, userName?: string | null): string[] {
	const hour = now.getHours();
	const copy = i18n.ts._hata._hatask._todayGreeting;
	const hello = hour >= 5 && hour < 11 ? copy.morning : hour >= 11 && hour < 18 ? copy.afternoon : copy.evening;
	const name = userName?.trim();
	return name ? [i18n.tsx._hata._hatask._todayGreeting.helloLine({ hello }), i18n.tsx._hata._hatask._todayGreeting.nameLine({ name })] : [hello];
}

const dayFormatter = new Intl.DateTimeFormat(versatileLang, { month: 'long', day: 'numeric' });
const weekdayFormatter = new Intl.DateTimeFormat(versatileLang, { weekday: 'long' });
const timeFormatter = new Intl.DateTimeFormat(versatileLang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** 「11月15日 日曜日 ・ 14:01」。スマホは時刻を出さない（デザインどおり）。 */
export function hataTodayDateLabel(now: Date, withTime = true): string {
	const date = `${dayFormatter.format(now)} ${weekdayFormatter.format(now)}`;
	return withTime ? `${date} ・ ${timeFormatter.format(now)}` : date;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 日本時間の暦日の通し番号（1970-01-01 が 0）。端末のタイムゾーンによらず、同じ瞬間なら同じ日。 */
export function hataJstDayNumber(now: Date): number {
	return Math.floor((now.getTime() + JST_OFFSET_MS) / DAY_MS);
}

export type HataTodayBackdrop = 'meadow' | 'tree' | HataSeason;

/**
 * 旗鯖fork(2026-11-27 利用者の指示): 日付カード（今日の窓）の背景。草原と季節の木を日替わりで出す。
 * 草原は明るいテーマのときだけ（暗いテーマはいつも季節の木）。日本時間の日付で決めるので、その日のあいだは変わらず、端末をまたいでも同じ。
 * 旗鯖fork(2026-12-13): 季節テーマ（クリスマス・お正月。hataLookSeason）のときは、日に関わらずその季節の景色（HataSeasonScene）。
 */
export function hataTodayBackdrop(now: Date, light: boolean, season: HataSeason | null = null): HataTodayBackdrop {
	if (season) return season;
	if (!light) return 'tree';
	// 日の番号を整数のハッシュでかき混ぜ、いちばん上の桁で決める（ただの交互にしない）
	let h = Math.imul(hataJstDayNumber(now) ^ 0x9e3779b9, 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	h ^= h >>> 16;
	return h >>> 31 === 0 ? 'meadow' : 'tree';
}

/** 「、」「。」の直後で行を分ける。区切りそのものは前の行に残す。 */
export function splitJapaneseLines(text: string): string[] {
	const lines = text.split(/(?<=[、。])/u).map(line => line.trim()).filter(line => line !== '');
	return lines.length ? lines : [text];
}

/**
 * 行き先として許すのは、アプリ内のパス（`/` 始まり、`//` は不可）と http(s) の URL だけ。
 * `javascript:` などはここで落とす（管理者が入力した値でも、そのまま href にはしない）。
 */
export function safeHataTodayHref(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const href = value.trim();
	if (href.startsWith('/') && !href.startsWith('//') && !href.includes('\\')) return href;
	try {
		const url = new URL(href);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
	} catch {
		return undefined;
	}
}
