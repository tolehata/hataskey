/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { initIntlString, normalizeString, normalizeStringWithHiragana } from '@/utility/intl-string.js';
import { isSettingShown, settingDefs, settingPlaces, uiName } from './catalog.js';
import type { SettingCategory, SettingPage } from './catalog.js';
import type { SettingDef, UiId } from './types.js';

export type SettingHit = {
	def: SettingDef;
	category: SettingCategory;
	page: SettingPage;
	/** 「UI ごとの設定」の項目の UI */
	ui?: UiId;
};

/** かなに読み替えると別の字になる物もあるので、元の字でも比べる */
type Text = { plain: string; hiragana: string };

type Entry = SettingHit & { name: Text; aliases: Text[]; places: Text[] };

function textOf(str: string): Text {
	return { plain: normalizeString(str), hiragana: normalizeStringWithHiragana(str) };
}

let entries: Entry[] | null = null;
let preparing: Promise<void> | null = null;

/** 1 度だけ作る。名前は、読み込みのあとで変わらない */
function getEntries(): Entry[] {
	return entries ??= [...settingPlaces].flatMap(([key, { category, page, label, ui }]) => {
		const def = settingDefs.get(key);
		return def == null ? [] : [{
			def, category, page, ui,
			name: textOf(def.label),
			aliases: [...(label == null ? [] : [label]), ...(def.aliases ?? [])].map(textOf),
			places: [page.label, category.label, ...(ui == null ? [] : [uiName(ui)])].map(textOf),
		}];
	});
}

/** かなの読み替えを読み込む。終わる前に探した結果は、終わってから探し直す */
export function prepareSettingSearch(): Promise<void> {
	return preparing ??= initIntlString(true).then(() => {
		entries = null;
	}, err => {
		preparing = null;
		throw err;
	});
}

const tests = {
	is: (text: string, word: string) => text === word,
	startsWith: (text: string, word: string) => text.startsWith(word),
	includes: (text: string, word: string) => text.includes(word),
};

function matches(text: Text, word: Text, how: keyof typeof tests): boolean {
	return tests[how](text.plain, word.plain) || tests[how](text.hiragana, word.hiragana);
}

/** 当たり方。小さいほど先に出す。当たらなければ Infinity */
function rankOf({ name, aliases, places }: Entry, word: Text): number {
	if (matches(name, word, 'is')) return 0;
	if (matches(name, word, 'startsWith')) return 1;
	if (matches(name, word, 'includes')) return 2;
	if (aliases.some(alias => matches(alias, word, 'includes'))) return 3;
	if (places.some(place => matches(place, word, 'includes'))) return 4;
	return Infinity;
}

/** 当たり方つきで探す。rank は rankOf と同じで、小さいほど強い（HATabo が、1 位がはっきり強いかを見るのに使う） */
export function rankSettings(query: string, limit?: number): { hit: SettingHit; rank: number }[] {
	const words = normalizeString(query).split(/\s+/).filter(word => word !== '');
	if (words.length === 0) return [];
	const whole = textOf(words.join(' '));
	const each = words.map(textOf);
	return getEntries()
		.map(entry => ({ entry, rank: Math.min(rankOf(entry, whole), Math.max(...each.map(word => rankOf(entry, word)))) }))
		.filter(({ entry, rank }) => rank < Infinity && isSettingShown(entry.def))
		.sort((a, b) => a.rank - b.rank)
		.slice(0, limit)
		.map(({ entry: { def, category, page, ui }, rank }) => ({ hit: { def, category, page, ui }, rank }));
}

/**
 * 出している項目を探す。名前の完全一致・前方一致・部分一致、別名、ページ名・カテゴリー名・UI の名前の順で、同じならページの並び順。
 * 空白で区切ると、すべてを含む物だけ
 */
export function searchSettings(query: string, limit?: number): SettingHit[] {
	return rankSettings(query, limit).map(({ hit }) => hit);
}
