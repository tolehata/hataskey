/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// おみくじの中身。番号（1〜100）をひとつ引くと、運勢・文・花がすべて決まる。保存するのは日ごとの番号だけ。

import { floraData, getHataskFlowerSeason } from '@/utility/hatask-flora.js';
import type { HataskFlowerSeason } from '@/utility/hatask-flora.js';
import { HATASK_FLOWER_IMAGE_NAMES } from '@/utility/hatask-flower-image.js';

export const OMIKUJI_LUCKS = ['daikichi', 'kichi', 'chukichi', 'shokichi', 'suekichi', 'kyo'] as const;
export type OmikujiLuck = typeof OMIKUJI_LUCKS[number];
export type OmikujiTone = 'good' | 'fair' | 'rest';

/** 100 枚のうちの枚数。番号はどれも同じ確率で出るので、そのまま割合になる */
export const OMIKUJI_SHARE: Readonly<Record<OmikujiLuck, number>> = { daikichi: 17, kichi: 30, chukichi: 20, shokichi: 14, suekichi: 11, kyo: 8 };
const TONES: Readonly<Record<OmikujiLuck, OmikujiTone>> = { daikichi: 'good', kichi: 'good', chukichi: 'fair', shokichi: 'fair', suekichi: 'rest', kyo: 'rest' };

type Third = 0 | 1 | 2;

export type OmikujiSlip = {
	no: number;
	luck: OmikujiLuck;
	tone: OmikujiTone;
	/** 見出しと本文の番号（運勢ごとに 0〜2） */
	reading: Third;
	/** 願い事・仕事と学び・待ち人・健康の番号（調子ごとに 0〜2） */
	wish: Third;
	work: Third;
	person: Third;
	health: Third;
	/** 今日のひとつの番号（0〜9） */
	task: number;
};

export type OmikujiDay = { no: number; tied?: true; todo?: true };
export type OmikujiDays = Record<string, OmikujiDay>;

const isSlipNumber = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100;

export function omikujiSlip(no: number): OmikujiSlip {
	if (!isSlipNumber(no)) throw new RangeError('Omikuji number must be an integer from 1 to 100');
	// 37 と 100 は互いに素なので、番号と並びは 1 対 1。隣り合う番号に同じ運勢が固まらない
	let rank = (no * 37 + 11) % 100;
	let luck: OmikujiLuck = 'kyo';
	for (const candidate of OMIKUJI_LUCKS) {
		luck = candidate;
		if (rank < OMIKUJI_SHARE[candidate]) break;
		rank -= OMIKUJI_SHARE[candidate];
	}
	const third = (value: number): Third => Math.floor(value) % 3 as Third;
	return {
		no, luck, tone: TONES[luck],
		reading: third(rank),
		wish: third(rank / 3),
		work: third(rank + no / 2),
		person: third(no / 3),
		health: third(no / 5),
		task: Math.floor(no * 7 / 10) % 10,
	};
}

/** 1〜100 をかたよりなく引く（余りで偏る分は引き直す） */
export function drawOmikuji(random: () => number = () => crypto.getRandomValues(new Uint8Array(1))[0]): number {
	for (;;) {
		const value = random();
		if (value < 200) return value % 100 + 1;
	}
}

// 絵があり、花言葉の縁起がよい花だけを季節ごとに選ぶ（「偽り」「片思い」などの花は入れない）
const FLOWERS: Readonly<Record<HataskFlowerSeason, readonly (keyof typeof HATASK_FLOWER_IMAGE_NAMES)[]>> = {
	spring: ['sp2', 'sp3', 'sp6', 'sp7', 'sp8', 'sp9', 'sp10', 'sp11', 'sp12'],
	summer: ['su1', 'su2', 'su4', 'su6', 'su8', 'su9', 'su11', 'su12'],
	autumn: ['au1', 'au2', 'au3', 'au4', 'au6', 'au7', 'au8', 'au9', 'au11', 'au12'],
	winter: ['wi1', 'wi3', 'wi5', 'wi6', 'wi7', 'wi8', 'wi9', 'wi10', 'wi11', 'wi12'],
};
const meanings = new Map(floraData.map(item => [item.name, item.hanakotoba ?? '']));

/** 今日の花。日付の季節の花から、番号で決める。名前と花言葉は日本語のまま返す（表示の側で訳す） */
export function omikujiFlower(no: number, day: string): { speciesId: string; name: string; hanakotoba: string } {
	const [year, month, date] = day.split('-').map(Number);
	const flowers = FLOWERS[getHataskFlowerSeason(new Date(year, month - 1, date, 12))];
	const speciesId = flowers[(no * 13 + date) % flowers.length];
	const name = HATASK_FLOWER_IMAGE_NAMES[speciesId];
	return { speciesId, name, hanakotoba: meanings.get(name) ?? '' };
}

export function omikujiDayKey(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** 保存した値を読む。知らない形なら、上書きして消さないように投げる */
export function readOmikujiDays(value: unknown): OmikujiDays {
	if (value == null) return {};
	const days = typeof value === 'object' && (value as { v?: unknown }).v === 1 ? (value as { days?: unknown }).days : null;
	if (typeof days !== 'object' || days === null || Array.isArray(days)) throw new Error('Unsupported omikuji record');
	return Object.fromEntries(Object.entries(days as Record<string, unknown>).flatMap(([day, entry]) => {
		const { no, tied, todo } = (entry ?? {}) as Partial<Record<keyof OmikujiDay, unknown>>;
		if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isSlipNumber(no)) return [];
		return [[day, { no, ...(tied === true ? { tied } : {}), ...(todo === true ? { todo } : {}) }]];
	})) as OmikujiDays;
}

export function packOmikujiDays(days: OmikujiDays): { v: 1; days: OmikujiDays } {
	return { v: 1, days };
}

export type OmikujiCell = { day: string; date: number } | null;

/** 暦の週ごとの並び。月の外は null */
export function omikujiMonth(year: number, month: number, weekStart: 'sun' | 'mon'): OmikujiCell[][] {
	const lead = (new Date(year, month, 1).getDay() - (weekStart === 'mon' ? 1 : 0) + 7) % 7;
	const count = new Date(year, month + 1, 0).getDate();
	return Array.from({ length: Math.ceil((lead + count) / 7) }, (_, week) => Array.from({ length: 7 }, (__, column) => {
		const date = week * 7 + column - lead + 1;
		return date < 1 || date > count ? null : { day: omikujiDayKey(new Date(year, month, date)), date };
	}));
}
