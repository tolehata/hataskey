/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes の「今日の窓」の文言。スライドの形と読み込みは utility/hata-carousel.ts。

/** 時間帯のあいさつ。文末の「、」で行を分ける（デザインの「文は、と。で改行」）。 */
export function hataTodayGreeting(now: Date, userName?: string | null): string[] {
	const hour = now.getHours();
	const hello = hour >= 5 && hour < 11 ? 'おはようございます' : hour >= 11 && hour < 18 ? 'こんにちは' : 'こんばんは';
	const name = userName?.trim();
	return name ? [`${hello}、`, `${name}さん`] : [hello];
}

const dayFormatter = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric' });
const weekdayFormatter = new Intl.DateTimeFormat('ja-JP', { weekday: 'long' });
const timeFormatter = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit' });

/** 「11月15日 日曜日 ・ 14:01」。スマホは時刻を出さない（デザインどおり）。 */
export function hataTodayDateLabel(now: Date, withTime = true): string {
	const date = `${dayFormatter.format(now)} ${weekdayFormatter.format(now)}`;
	return withTime ? `${date} ・ ${timeFormatter.format(now)}` : date;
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
