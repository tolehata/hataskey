/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { usedAfter } from '../emoji-palettes.js';
import { prefSync } from '../pref-sync.js';
import { pizzax } from '../server-stores.js';
import { pref, prefPair } from '../stores.js';
import { helpOf, panel, setting, words } from './define.js';
import type { EmojiPalette } from '../emoji-palettes.js';
import type { SettingDef, SettingStore } from '../types.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';

// 「リアクションと絵文字」の項目。ページの中の並びと絵は pages/reaction.ts。
// いいねボタンで使うリアクション（selectReaction）は、いいねボタンが起動のたびにオフへ戻り、読まれないので出さない（coverage.ts）

const copy = i18n.ts._hata._settingsHub._reaction;
const names = copy._items;
const aliases = copy._aliases;

/** ノートの見た目。開いているタイムラインと通知の一覧も描き直す */
const NOTES = ['timeline', 'notification'] as const;

// #region リアクション
const display: SettingDef[] = [
	setting({
		key: 'reactSize', page: 'reaction/display', label: names.reactSize, kind: 'segment',
		store: pref('reactionsDisplaySize'), after: NOTES,
		options: [
			{ value: 'small', label: i18n.ts.small },
			{ value: 'medium', label: i18n.ts.medium },
			{ value: 'large', label: i18n.ts.large },
		],
		aliases: words(aliases.reactSize, i18n.ts.reactionsDisplaySize, 'reaction size'),
	}),
	setting({
		key: 'reactCount', page: 'reaction/display', label: names.reactCount, kind: 'switch',
		store: pref('showReactionsCount'), after: NOTES,
		aliases: words(aliases.reactCount, i18n.ts.showReactionsCount, 'reaction count number'),
	}),
	setting({
		key: 'reactLimit', page: 'reaction/display', label: names.reactLimit, kind: 'switch',
		store: pref('limitWidthOfReaction'), after: NOTES,
		aliases: words(aliases.reactLimit, i18n.ts.limitWidthOfReaction, 'reaction width'),
	}),
	setting({
		key: 'reactAvailFirst', page: 'reaction/display', label: names.reactAvailFirst, kind: 'switch',
		store: pref('showAvailableReactionsFirstInNote'), after: ['reload'],
		aliases: words(aliases.reactAvailFirst, i18n.ts._settings.showAvailableReactionsFirstInNote, 'reaction available first order'),
	}),
	setting({
		key: 'reactConfirm', page: 'reaction/display', label: names.reactConfirm, kind: 'switch',
		store: pref('confirmOnReact'),
		aliases: words(aliases.reactConfirm, i18n.ts.confirmOnReact, 'reaction confirm'),
	}),
	setting({
		key: 'reactContext', page: 'reaction/display', label: names.reactContext, kind: 'switch',
		store: pref('useReactionPickerForContextMenu'),
		aliases: words(aliases.reactContext, i18n.ts.useReactionPickerForContextMenu, 'right click context menu reaction picker'),
	}),
	setting({
		key: 'reactRemote', page: 'reaction/display', label: names.reactRemote, kind: 'switch', origin: 'cherrypick',
		help: helpOf('reactRemote'),
		store: pref('reactableRemoteReactionEnabled'), after: ['reload'],
		aliases: words(aliases.reactRemote, i18n.ts._cherrypick.reactableRemoteReaction, 'remote custom emoji reaction'),
	}),
];
// #endregion

// #region 絵文字パレットとピッカー
/**
 * パレットの一覧。消したパレットを使っていた所（投稿とリアクション）は、同じ変更で「自動」に戻す。
 * 3 つの鍵を 1 つの保存先にするので、「元に戻す」で 3 つともそろって戻る。
 * 使用先の 2 つの鍵の持ち主は paletteMain・paletteReact なので、prefKeys（同期などのメニュー）には入れない
 */
const palettesStore: SettingStore<EmojiPalette[]> = { ...prefPair(
	['emojiPalettes', 'emojiPaletteForMain', 'emojiPaletteForReaction'],
	v => v.emojiPalettes,
	(palettes: EmojiPalette[]) => {
		const before = prefer.s.emojiPalettes;
		const main = usedAfter(prefer.s.emojiPaletteForMain, before, palettes);
		const reaction = usedAfter(prefer.s.emojiPaletteForReaction, before, palettes);
		return {
			emojiPalettes: palettes,
			...main !== prefer.s.emojiPaletteForMain ? { emojiPaletteForMain: main } : {},
			...reaction !== prefer.s.emojiPaletteForReaction ? { emojiPaletteForReaction: reaction } : {},
		};
	},
), prefKeys: ['emojiPalettes'] };

/** 使用するパレットの選択肢。「自動」は先頭のパレット */
function paletteOptions(): { value: string | null; label: string }[] {
	return [
		{ value: null, label: i18n.ts.auto },
		...prefer.r.emojiPalettes.value.map(palette => ({ value: palette.id, label: palette.name === '' ? `(${i18n.ts.noName})` : palette.name })),
	];
}

const paletteSync = prefSync('emojiPalettes');

export const EMOJI_INDEX_LANGS = ['ja-JP', 'ja-JP_hira', 'en-US'] as const;
export type EmojiIndexLang = typeof EMOJI_INDEX_LANGS[number];

/** 絵文字の追加辞書。アプリに同梱した物を読み込むので、外へは通信しない */
async function loadEmojiIndex(lang: EmojiIndexLang): Promise<Record<string, string[]>> {
	switch (lang) {
		case 'ja-JP': return (await import('@misskey-dev/emoji-data/indexes/ja-JP.json')).default;
		case 'ja-JP_hira': return (await import('@misskey-dev/emoji-data/indexes/ja-JP_hira.json')).default;
		case 'en-US': return (await import('@misskey-dev/emoji-data/indexes/en-US.json')).default;
	}
}

const emojiIndexes = pizzax('additionalUnicodeEmojiIndexes');

/** 追加辞書の 1 つの言語の入り切り。中を書き換えず、新しいオブジェクトを作って書く */
function emojiIndexStore(lang: EmojiIndexLang): SettingStore<boolean> {
	const self: SettingStore<boolean> = {
		get: () => emojiIndexes.get()[lang] != null,
		set: async on => {
			if (on === self.get()) return;
			if (on) {
				const index = await loadEmojiIndex(lang);
				await emojiIndexes.set({ ...store.s.additionalUnicodeEmojiIndexes, [lang]: index });
			} else {
				const { [lang]: _, ...rest } = store.s.additionalUnicodeEmojiIndexes;
				await emojiIndexes.set(rest);
			}
		},
		reset: () => self.set(false),
		initial: () => false,
		snapshot: () => emojiIndexes.snapshot(),
		prefKeys: [],
	};
	return self;
}

const EMOJI_INDEX_NAMES: Record<EmojiIndexLang, string> = { 'ja-JP': copy._dictionary.ja, 'ja-JP_hira': copy._dictionary.hira, 'en-US': copy._dictionary.en };

/** 追加辞書のパネルの中の項目。ページには並べない */
export const emojiIndexDefs: readonly SettingDef[] = EMOJI_INDEX_LANGS.map(lang => setting<boolean>({
	key: `emojiDict.${lang}`, page: 'reaction/picker', label: EMOJI_INDEX_NAMES[lang], kind: 'switch', resettable: false,
	store: emojiIndexStore(lang),
}));

const picker: SettingDef[] = [
	setting<EmojiPalette[]>({
		key: 'palettes', page: 'reaction/picker', label: names.palettes, kind: 'nav',
		// 初期値は作るたびに id が変わり、全部を置き換えるので、戻す操作は出さない
		store: palettesStore, resettable: false,
		aliases: words(aliases.palettes, i18n.ts.emojiPalette, i18n.ts._emojiPalette.palettes, 'emoji palette pinned'),
		panel: panel(() => import('@/pages/settings-hub/panels/EmojiPalettesPanel.vue')),
	}),
	setting<string | null>({
		key: 'paletteMain', page: 'reaction/picker', label: names.paletteMain, kind: 'select',
		store: pref('emojiPaletteForMain'),
		get options() { return paletteOptions(); },
		aliases: words(aliases.paletteMain, i18n.ts._emojiPalette.paletteForMain, 'emoji palette main post'),
	}),
	setting<string | null>({
		key: 'paletteReact', page: 'reaction/picker', label: i18n.ts._emojiPalette.paletteForReaction, kind: 'select',
		store: pref('emojiPaletteForReaction'),
		get options() { return paletteOptions(); },
		aliases: words(aliases.paletteReact, 'emoji palette reaction'),
	}),
	setting<boolean>({
		key: 'paletteSync', page: 'reaction/picker', label: names.paletteSync, kind: 'switch', resettable: false,
		...paletteSync,
		aliases: words(aliases.paletteSync, i18n.ts._emojiPalette.enableSyncBetweenDevicesForPalettes, i18n.ts.syncBetweenDevices, 'sync devices palette'),
	}),
	setting({
		key: 'emojiDict', page: 'reaction/picker', label: i18n.ts.additionalEmojiDictionary, kind: 'nav',
		store: emojiIndexes,
		aliases: words(aliases.emojiDict, 'emoji dictionary search index'),
		panel: panel(() => import('@/pages/settings-hub/panels/EmojiDictionaryPanel.vue')),
	}),
	setting({
		key: 'pickerSize', page: 'reaction/picker', label: names.pickerSize, kind: 'segment',
		store: pref('emojiPickerScale'),
		options: [
			{ value: 1, label: i18n.ts.small },
			{ value: 2, label: i18n.ts.medium },
			{ value: 3, label: i18n.ts.large },
			{ value: 4, label: `${i18n.ts.large}+` },
			{ value: 5, label: `${i18n.ts.large}++` },
		],
		aliases: words(aliases.picker, i18n.ts.emojiPickerDisplay, i18n.ts.size, 'emoji picker scale size'),
	}),
	setting({
		key: 'pickerCols', page: 'reaction/picker', label: names.pickerCols, kind: 'segment',
		store: pref('emojiPickerWidth'),
		options: [1, 2, 3, 4, 5].map(value => ({ value, label: String(value + 4) })),
		aliases: words(aliases.picker, i18n.ts.emojiPickerDisplay, i18n.ts.numberOfColumn, 'emoji picker width column'),
	}),
	setting({
		key: 'pickerHeight', page: 'reaction/picker', label: names.pickerHeight, kind: 'segment',
		store: pref('emojiPickerHeight'),
		options: [
			{ value: 1, label: i18n.ts.small },
			{ value: 2, label: i18n.ts.medium },
			{ value: 3, label: i18n.ts.large },
			{ value: 4, label: `${i18n.ts.large}+` },
		],
		aliases: words(aliases.picker, i18n.ts.emojiPickerDisplay, i18n.ts.height, 'emoji picker height'),
	}),
	setting({
		// 開くたびに読むので、再読み込みは要らない（以前の画面の説明とは違う）
		key: 'pickerStyle', page: 'reaction/picker', label: names.pickerStyle, kind: 'segment',
		store: pref('emojiPickerStyle'),
		options: [
			{ value: 'auto', label: i18n.ts.auto },
			{ value: 'popup', label: i18n.ts.popup },
			{ value: 'drawer', label: i18n.ts.drawer },
		],
		aliases: words(aliases.picker, i18n.ts.emojiPickerDisplay, i18n.ts.style, 'emoji picker style popup drawer'),
	}),
	setting({
		key: 'pickerPreview', page: 'reaction/picker', label: names.pickerPreview, kind: 'action', store: null,
		// 押したボタンから、投稿のときと同じピッカーを開く。選んでも何もせず、最近使った絵文字も、閉じたら前のまま
		run: async ({ anchor } = {}) => {
			if (anchor == null) return;
			const { emojiPicker } = await import('@/utility/emoji-picker.js');
			const recent = store.s.recentlyUsedEmojis;
			emojiPicker.show(anchor, undefined, () => {
				if (store.s.recentlyUsedEmojis !== recent) void store.set('recentlyUsedEmojis', recent);
			});
		},
		aliases: words(aliases.picker, i18n.ts.emojiPickerDisplay, i18n.ts.preview, 'emoji picker preview open'),
	}),
];
// #endregion

export const reactionDefs: readonly SettingDef[] = [...display, ...picker];
