/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingArt, SettingCategory, SettingPage } from '../catalog.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';

// 「リアクションと絵文字」のページの並び。項目の中身は defs/reaction.ts

const copy = i18n.ts._hata._settingsHub._reaction;
const short = copy._short;

type Rect = Extract<SettingArt, { rects: unknown }>['rects'][number];

const round = (n: number) => Math.round(n * 100) / 100;
const SCREEN: Rect = [1, 1, 70, 44, 'panel', 6];

function count(n: number): string {
	return i18n.tsx._hata._settingsHub._search.count({ n: String(n) });
}

/** ノートの下のリアクションの札。h は札の高さ */
function reactionArt(h: number): SettingArt {
	const w = h * 2.1;
	const x = 36 - w / 2;
	const y = 23 - h / 2;
	const dot = h * .62;
	return { rects: [
		[round(x), round(y), round(w), h, 'panel', h / 2],
		[round(x + (h - dot) / 2), round(23 - dot / 2), round(dot), round(dot), 'accent', round(dot / 2)],
		[round(x + h), round(23 - h * .09), round(w - h * 1.35), round(h * .18), undefined, round(h * .09)],
	] };
}

/** ピッカーの絵文字の大きさ。3 つ並べる */
function pickerSizeArt(scale: number): SettingArt {
	const size = 6 + scale * 2;
	const gap = 3;
	const x = 36 - (size * 3 + gap * 2) / 2;
	return { rects: [0, 1, 2].map((i): Rect => [round(x + i * (size + gap)), 23 - size / 2, size, size, 'accent', round(size * .3)]) };
}

/** ピッカーの列の数。3 段に並べる */
function pickerColsArt(width: number): SettingArt {
	const n = width + 4;
	return { rects: Array.from({ length: n * 3 }, (_, i): Rect => [round(4 + (i % n) * 64 / n), 6 + Math.floor(i / n) * 12, round(64 / n - 2), 9, 'accent', 2]) };
}

const options = <T extends number>(values: readonly T[], art: (value: T) => SettingArt) => Object.fromEntries(values.map(value => [value, art(value)]));

const display: SettingPage = {
	path: 'reaction/display', label: i18n.ts.reaction, icon: 'ti ti-heart', scene: 'buttons',
	groups: [{
		rows: [{
			as: 'pictures', key: 'reactSize', label: short.reactSize, art: { small: reactionArt(12), medium: reactionArt(16), large: reactionArt(22) },
		}],
	}, {
		title: i18n.ts.display,
		rows: [{
			as: 'tiles', items: [
				{ key: 'reactCount', icon: 'ti ti-number-123', label: short.reactCount },
				{ key: 'reactLimit', icon: 'ti ti-arrows-minimize', label: short.reactLimit },
				{ key: 'reactAvailFirst', icon: 'ti ti-sort-ascending', label: short.reactAvailFirst },
			],
		}],
	}, {
		title: i18n.ts.operations,
		rows: [{
			as: 'tiles', items: [
				{ key: 'reactRemote', icon: 'ti ti-planet', label: short.reactRemote },
				{ key: 'reactConfirm', icon: 'ti ti-help-circle', label: short.reactConfirm },
				{ key: 'reactContext', icon: 'ti ti-pointer', label: short.reactContext },
			],
		}],
	}],
};

const picker: SettingPage = {
	path: 'reaction/picker', label: copy._pages.picker, icon: 'ti ti-grid-dots', scene: 'picker',
	groups: [{
		rows: [{
			as: 'two', rows: [
				{ as: 'pictures', key: 'pickerSize', label: short.pickerSize, art: options([1, 2, 3, 4, 5], pickerSizeArt) },
				{ as: 'pictures', key: 'pickerCols', label: short.pickerCols, art: options([1, 2, 3, 4, 5], pickerColsArt) },
			],
		}],
	}, {
		rows: [{
			as: 'two', rows: [
				{ as: 'pictures', key: 'pickerHeight', label: i18n.ts.height, art: options([1, 2, 3, 4], height => ({ rects: [[18, 42 - height * 10, 36, height * 10, 'accent', 4]] })) },
				{
					as: 'pictures', key: 'pickerStyle', label: short.pickerStyle, art: {
						auto: { icon: 'ti ti-wand' },
						popup: { rects: [SCREEN, [30, 12, 34, 26, 'accent', 4]] },
						drawer: { rects: [SCREEN, [1, 24, 70, 21, 'accent', 6]] },
					},
				},
			],
		}],
	}, {
		title: i18n.ts._emojiPalette.palettes,
		rows: [{
			as: 'links', items: [
				{ key: 'palettes', icon: 'ti ti-palette', label: i18n.ts.edit, value: () => count(prefer.r.emojiPalettes.value.length) },
				{ key: 'emojiDict', icon: 'ti ti-book', label: short.emojiDict, value: () => {
					const n = Object.keys(store.r.additionalUnicodeEmojiIndexes.value).length;
					return n === 0 ? i18n.ts.none : count(n);
				} },
			],
		}, {
			as: 'two', rows: [
				{ as: 'select', key: 'paletteMain', icon: 'ti ti-pencil', label: short.paletteMain },
				{ as: 'select', key: 'paletteReact', icon: 'ti ti-mood-happy', label: i18n.ts.reaction },
			],
		}, {
			as: 'tiles', items: [{ key: 'paletteSync', icon: 'ti ti-refresh', label: short.paletteSync }],
		}],
	}, {
		rows: [{ as: 'links', items: [{ key: 'pickerPreview', icon: 'ti ti-grid-dots', label: short.pickerPreview }] }],
	}],
};

export const reactionCategory: SettingCategory = {
	id: 'reaction', label: copy.title, icon: 'ti ti-mood-happy', hue: 78,
	pages: [display, picker],
};
