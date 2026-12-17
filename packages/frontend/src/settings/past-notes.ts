/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 過去のノートの公開範囲を変える設定（makeNotesFollowersOnlyBefore・makeNotesHiddenBefore）の値と、画面の選択肢の対応。
// 値は、null が「なし」、負が「投稿してから経過した秒」、0 以上が「この日時（秒）より前」

export type PastNotesChoice = 'none' | '1h' | '1d' | '3d' | '1w' | '1m' | '3m' | '1y' | 'months' | 'date';
export type PastNotesPeriod = Exclude<PastNotesChoice, 'none' | 'months' | 'date'>;

const DAY = 86400;
const MONTH = 30 * DAY;

export const pastNotesPeriods: Readonly<Record<PastNotesPeriod, number>> = {
	'1h': 3600,
	'1d': DAY,
	'3d': 3 * DAY,
	'1w': 7 * DAY,
	'1m': MONTH,
	'3m': 3 * MONTH,
	'1y': 12 * MONTH,
};

/** サーバーは 32 ビットの整数で保存する */
const MAX_SECONDS = 2 ** 31 - 1;
export const MAX_PAST_MONTHS = Math.floor(MAX_SECONDS / MONTH);

export function toChoice(value: number | null): PastNotesChoice {
	if (value == null) return 'none';
	if (value >= 0) return 'date';
	return (Object.keys(pastNotesPeriods) as PastNotesPeriod[]).find(key => pastNotesPeriods[key] === -value) ?? 'months';
}

/** 保存する値。months と date は、欄の字（月数か、yyyy-MM-dd）から決める。まだ決まっていなければ undefined */
export function fromChoice(choice: PastNotesChoice, text = ''): number | null | undefined {
	switch (choice) {
		case 'none': return null;
		case 'months': {
			const digits = text.normalize('NFKC').trim();
			const months = /^\d+$/.test(digits) ? Number(digits) : 0;
			return months >= 1 && months <= MAX_PAST_MONTHS ? -months * MONTH : undefined;
		}
		case 'date': {
			const matched = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
			if (matched == null) return undefined;
			const [year, month, day] = matched.slice(1).map(Number);
			const date = new Date(year, month - 1, day);
			const seconds = Math.floor(date.getTime() / 1000);
			// 無い日（2 月 31 日など）は、Date が別の日にする
			return date.getMonth() === month - 1 && seconds >= 0 && seconds <= MAX_SECONDS ? seconds : undefined;
		}
		default: return -pastNotesPeriods[choice];
	}
}

/** 経過した月数。30 日で割り切れなければ小数 */
export function monthsOf(value: number): number {
	return Math.round(-value / MONTH * 100) / 100;
}

/** この端末の時刻での日付（yyyy-MM-dd） */
export function dateOf(value: number): string {
	const date = new Date(value * 1000);
	return [String(date.getFullYear()).padStart(4, '0'), ...[date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0'))].join('-');
}
