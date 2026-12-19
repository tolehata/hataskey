/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { local } from '../server-stores.js';
import { pref, prefPair } from '../stores.js';
import { helpOf, setting, words } from './define.js';
import type { SettingDef } from '../types.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { emojiWordSuggestTouchEnabled, setEmojiWordSuggestTouchEnabled } from '@/utility/hatasaba-device-prefs.js';
import { postSendDelayChoice, setPostSendDelayChoice } from '@/utility/post-send-delay.js';
import type { PostSendDelayChoice } from '@/utility/post-send-delay.js';

// 「投稿」の項目。ページの中の並びと絵は pages/post.ts。
// 効かない UI でも、標準の投稿フォーム（MkPostForm）が開く場面があるので、uis は値を読まないと確かめた物にだけ付ける

const copy = i18n.ts._hata._settingsHub._post;
const names = copy._items;
const options = copy._options;
const aliases = copy._aliases;
const custom = i18n.ts._hata._customSettings;
const suggest = i18n.ts._hata._emojiWordSuggest;

// #region 公開範囲
/** 「前回と同じ」（rememberNoteVisibility）も、既定の公開範囲の選択肢の 1 つにする */
export type NoteVisibilityChoice = 'public' | 'home' | 'followers' | 'specified' | 'last';

const visibility: SettingDef[] = [
	setting<NoteVisibilityChoice>({
		key: 'defaultNoteVisibility', page: 'post/visibility', label: names.defaultNoteVisibility, kind: 'segment',
		// 「前回と同じ」を選んでも、既定の公開範囲は残す。ほかを選ぶと、2 つとも書く
		store: prefPair(
			['defaultNoteVisibility', 'rememberNoteVisibility'],
			v => v.rememberNoteVisibility ? 'last' : v.defaultNoteVisibility,
			choice => choice === 'last' ? { rememberNoteVisibility: true } : { defaultNoteVisibility: choice, rememberNoteVisibility: false },
		),
		options: [
			{ value: 'public', label: i18n.ts._visibility.public },
			{ value: 'home', label: i18n.ts._visibility.home },
			{ value: 'followers', label: i18n.ts._visibility.followers },
			{ value: 'specified', label: i18n.ts._visibility.specified },
			{ value: 'last', label: options.last },
		],
		prefNames: { defaultNoteVisibility: i18n.ts.defaultNoteVisibility, rememberNoteVisibility: i18n.ts.rememberNoteVisibility },
		aliases: words(aliases.defaultNoteVisibility, i18n.ts.defaultNoteVisibility, i18n.ts.rememberNoteVisibility, 'default note visibility remember'),
	}),
	setting({
		key: 'localOnly', page: 'post/visibility', label: names.localOnly, kind: 'switch',
		help: helpOf('localOnly'),
		store: pref('defaultNoteLocalOnly'),
		// 「前回と同じ」の間は、前回の値を使うので読まれない
		enabled: () => !prefer.r.rememberNoteVisibility.value,
		aliases: words(aliases.localOnly, i18n.ts._visibility.disableFederation, 'local only federation'),
	}),
	setting({
		key: 'renoteVis', page: 'post/visibility', label: names.renoteVis, kind: 'segment', origin: 'cherrypick',
		store: pref('forceRenoteVisibilitySelection'),
		options: [
			{ value: 'none', label: i18n.ts.auto },
			{ value: 'public', label: i18n.ts._visibility.public },
			{ value: 'home', label: i18n.ts._visibility.home },
			{ value: 'followers', label: i18n.ts._visibility.followers },
		],
		// リノートのたびに公開範囲を選ぶ間は、選んだ物を使う（utility/get-note-menu.ts）
		enabled: () => !prefer.r.renoteVisibilitySelection.value,
		aliases: words(aliases.renoteVis, i18n.ts.forceRenoteVisibilitySelector, 'renote visibility'),
	}),
];
// #endregion

// #region 投稿フォーム
function canChat(): boolean {
	return $i?.policies.chatAvailability !== 'unavailable';
}

const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

const form: SettingDef[] = [
	setting<boolean>({
		key: 'formPos', page: 'post/form', label: names.formPos, kind: 'segment', uis: ['simple', 'misskey'],
		store: pref('showFixedPostForm'),
		options: [
			{ value: true, label: custom._general.ui3ComposerPositionTop },
			{ value: false, label: options.hidden },
		],
		aliases: words(aliases.formPos, i18n.ts.showFixedPostForm, 'post form timeline top'),
	}),
	// UI S の投稿フォームの位置。持ち主は「UI ごとの設定」で、使用中の UI が S のときは、このページにも添える
	setting({
		key: 'sFormPos', page: 'ui/each', label: custom._general.ui3ComposerPosition, kind: 'segment', origin: 'hataskey', uis: ['s'],
		store: pref('hataskeyUi3ComposerPosition'),
		options: [
			{ value: 'top', label: custom._general.ui3ComposerPositionTop },
			{ value: 'bottom', label: custom._general.ui3ComposerPositionBottom },
		],
		aliases: words(aliases.formPos, 'post form composer position'),
	}),
	setting({
		key: 'formCh', page: 'post/form', label: names.formCh, kind: 'switch',
		store: pref('showFixedPostFormInChannel'),
		aliases: words(aliases.formCh, i18n.ts.showFixedPostFormInChannel, 'channel post form'),
	}),
	setting<boolean>({
		key: 'sendKey', page: 'post/form', label: names.sendKey, kind: 'segment', origin: 'cherrypick',
		store: pref('useEnterToSend'),
		options: [
			{ value: false, label: `${isApple ? '⌘' : 'Ctrl'} + Enter` },
			{ value: true, label: 'Enter' },
		],
		aliases: words(aliases.sendKey, i18n.ts._cherrypick.useEnterToSend, 'enter key send'),
	}),
	setting<PostSendDelayChoice>({
		key: 'postDelay', page: 'post/form', label: custom.countdownTitle, kind: 'segment', origin: 'hataskey',
		help: helpOf('postDelay', [custom.countdownOff, custom.countdown5]),
		// この端末だけの値。「しない」にしても、秒数は残る
		store: local({ read: () => postSendDelayChoice.value, write: setPostSendDelayChoice, initial: 0 }),
		options: [
			{ value: 0, label: custom.countdownOff },
			{ value: 3, label: custom.countdown3 },
			{ value: 5, label: custom.countdown5 },
			{ value: 10, label: custom.countdown10 },
		],
		aliases: words(aliases.postDelay, custom.countdownLabel, 'countdown delay undo send'),
	}),
	setting({
		key: 'chatEnter', page: 'post/form', label: names.chatEnter, kind: 'switch',
		store: pref('chat.sendOnEnter'), when: canChat,
		aliases: words(aliases.chatEnter, i18n.ts._settings._chat.sendOnEnter, 'dm chat enter send'),
	}),
	setting({
		key: 'keepCw', page: 'post/form', label: names.keepCw, kind: 'switch',
		store: pref('keepCw'),
		aliases: words(aliases.keepCw, i18n.ts.keepCw, 'cw content warning reply'),
	}),
	setting({
		key: 'bodyPreview', page: 'post/form', label: names.bodyPreview, kind: 'switch', origin: 'cherrypick',
		store: pref('showPreview'),
		aliases: words(aliases.bodyPreview, i18n.ts.previewNoteText, 'preview'),
	}),
	setting({
		key: 'profilePop', page: 'post/form', label: names.profilePop, kind: 'switch', origin: 'cherrypick',
		store: pref('showProfilePreview'),
		aliases: words(aliases.bodyPreview, i18n.ts.previewNoteProfile, 'preview profile'),
	}),
	setting({
		key: 'showHashtag', page: 'post/form', label: custom._general.showHashtagButton, kind: 'switch', origin: 'hataskey',
		store: pref('showHashtagButtonInPostForm'),
		aliases: ['hashtag button'],
	}),
	setting({
		key: 'advMfm', page: 'post/form', label: i18n.ts.enableQuickAddMfmFunction, kind: 'switch',
		store: pref('enableQuickAddMfmFunction'),
		aliases: words(aliases.advMfm, 'mfm mfc function picker'),
	}),
	setting({
		key: 'emojiSuggest', page: 'post/form', label: suggest.enabled, kind: 'switch', origin: 'hataskey',
		help: helpOf('emojiSuggest'),
		store: pref('emojiWordSuggest.enabled'),
		aliases: words(aliases.emojiSuggest, suggest.title, 'emoji suggest word'),
	}),
	setting<boolean>({
		key: 'emojiSuggestMobile', page: 'post/form', label: names.emojiSuggestMobile, kind: 'switch', origin: 'hataskey',
		// この端末だけの値
		store: local({ read: () => emojiWordSuggestTouchEnabled.value, write: setEmojiWordSuggestTouchEnabled, initial: true }),
		aliases: words(aliases.emojiSuggest, suggest.touch, 'emoji suggest mobile touch'),
	}),
	setting({
		key: 'emojiSuggestNg', page: 'post/form', label: suggest.mutedWords, kind: 'custom', origin: 'hataskey',
		store: pref('emojiWordSuggest.mutedWords'),
		aliases: words(aliases.emojiSuggest, 'emoji suggest muted words'),
	}),
];
// #endregion

// #region Hataskey
const BORDER_COLOR_KEYS = [
	'postFormVisibilityBorder.color.public',
	'postFormVisibilityBorder.color.home',
	'postFormVisibilityBorder.color.followers',
	'postFormVisibilityBorder.color.specified',
] as const;

const hata: SettingDef[] = [
	setting({
		key: 'postLabel', page: 'post/hata', label: i18n.ts._hata._postButtonLabel.setting, kind: 'switch', origin: 'hataskey',
		store: pref('hataPostButtonLabel'),
		aliases: words(aliases.postLabel, 'post button label text'),
	}),
	setting({
		key: 'legacyCh', page: 'post/hata', label: custom._visual.showLegacyChannelPostButton, kind: 'switch', origin: 'hataskey', uis: ['simple', 's'],
		store: pref('simpleUi.showLegacyChannelPostButton'),
		aliases: words(aliases.legacyCh, 'legacy channel post button deck'),
	}),
	setting({
		key: 'borderEnabled', page: 'post/hata', label: custom._general.colorByVisibility, kind: 'switch', origin: 'hataskey',
		store: pref('postFormVisibilityBorder.enabled'),
		aliases: words(aliases.border, custom._general.postFormBorder, 'post form border color visibility'),
	}),
	setting<string[]>({
		key: 'borderColors', page: 'post/hata', label: names.borderColors, kind: 'color', origin: 'hataskey',
		store: prefPair(
			BORDER_COLOR_KEYS,
			v => BORDER_COLOR_KEYS.map(key => v[key]),
			colors => Object.fromEntries(BORDER_COLOR_KEYS.map((key, i) => [key, colors[i]])),
		),
		prefNames: Object.fromEntries(BORDER_COLOR_KEYS.map((key, i) => [key, `${names.borderColors}: ${[i18n.ts._visibility.public, i18n.ts._visibility.home, i18n.ts._visibility.followers, i18n.ts._visibility.specified][i]}`])),
		aliases: words(aliases.border, custom._general.postFormBorder, 'post form border color visibility'),
	}),
	setting({
		key: 'borderWidth', page: 'post/hata', label: names.borderWidth, kind: 'range', origin: 'hataskey',
		store: pref('postFormVisibilityBorder.width'), range: { min: 1, max: 12, step: 1, format: width => `${width}px` },
		aliases: words(aliases.border, custom._general.borderWidth, 'post form border width'),
	}),
	setting({
		key: 'autoRenote', page: 'post/hata', label: i18n.ts._autoRenote.manage, kind: 'action', origin: 'hataskey', store: null,
		run: async ({ router } = {}) => {
			(router ?? (await import('@/router.js')).mainRouter).pushByPath('/my/auto-renote');
		},
		aliases: words(aliases.autoRenote, i18n.ts._autoRenote.title, 'auto renote schedule'),
	}),
];
// #endregion

// #region CherryPick
const cp: SettingDef[] = [
	setting({
		key: 'visHotkey', page: 'post/cp', label: i18n.ts._cherrypick.postFormVisibilityHotkey, kind: 'switch', origin: 'cherrypick',
		store: pref('postFormVisibilityHotkey'),
		aliases: words(aliases.visHotkey, 'visibility shortcut hotkey keyboard'),
	}),
	setting({
		key: 'formReply', page: 'post/cp', label: i18n.ts.showFixedPostFormInReplies, kind: 'switch', origin: 'cherrypick',
		store: pref('showFixedPostFormInReplies'), after: ['reload'],
		aliases: words(aliases.formReply, 'reply post form'),
	}),
	setting<boolean>({
		key: 'nya', page: 'post/cp', label: names.nya, kind: 'switch', origin: 'cherrypick',
		// プロフィールの「ネコ」が、手で決めていない間だけ書き換える（defs/account.ts）。ここで変えたら、手で決めた印も付ける
		store: prefPair(
			['renameTheButtonInPostFormToNya', 'renameTheButtonInPostFormToNyaManualSet'],
			v => v.renameTheButtonInPostFormToNya,
			on => ({ renameTheButtonInPostFormToNya: on, renameTheButtonInPostFormToNyaManualSet: true }),
		),
		after: ['reload'],
		prefNames: { renameTheButtonInPostFormToNya: i18n.ts._cherrypick.renameTheButtonInPostFormToNya, renameTheButtonInPostFormToNyaManualSet: names.nyaManualSet },
		aliases: words(aliases.nya, i18n.ts._cherrypick.renameTheButtonInPostFormToNya, 'nya cat post button'),
	}),
];
// #endregion

export const postDefs: readonly SettingDef[] = [...visibility, ...form, ...hata, ...cp];
