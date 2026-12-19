/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Component } from 'vue';
import type { PreferenceValues } from './with-preference-override.js';

/**
 * 「？」の見本の描き方。鍵は SettingHelp の sample。
 * - load：見本の部品。開いたときに読み込む。部品は on（オンの側か）を受け取る
 * - props：部品に渡すほかの値
 * - prefs：描く間だけ差し替える設定の値（with-preference-override.ts）。本物の部品が読む値で、オフとオンを描き分ける
 */
export type HelpSampleSource = {
	load: () => Promise<{ default: Component }>;
	props?: (on: boolean) => Record<string, unknown>;
	prefs?: (on: boolean) => PreferenceValues;
};

const loadNote = () => import('./NoteSample.vue');

export const helpSamples: Readonly<Record<string, HelpSampleSource>> = {
	// 本物のノート（MkNote）。引用のボタンは、見本では出す設定にする（分けたときに現れるボタン）
	separateQuote: { load: loadNote, props: () => ({ note: 'lunch' }), prefs: on => ({ renoteQuoteButtonSeparation: on, showQuoteButtonInNoteFooter: true }) },
	// 詳細のボタンは、マウスを重ねたときだけボタンを出す形でだけ現れる。見本は重ねたところを見せる
	btnDetail: { load: loadNote, props: () => ({ note: 'lunch', hovered: true }), prefs: on => ({ infoButtonForNoteActionsEnabled: on, showNoteActionsOnlyHover: true }) },
	hoverOnly: { load: loadNote, props: on => ({ note: 'lunch', hovered: on }), prefs: on => ({ showNoteActionsOnlyHover: on }) },
	collapseLong: { load: loadNote, props: () => ({ note: 'long' }), prefs: on => ({ collapseLongNoteContent: on }) },
	bubble: { load: loadNote, props: on => ({ note: 'lunch', bubble: on }) },
	// 本物の返信の本文（MkSubNoteContent）。ボタンの有無は部品に直に渡す
	btnSub: { load: () => import('./NoteSubSample.vue') },
	// 本物のリノートのメニュー（getRenoteMenu と MkMenu）
	renoteVisOpt: { load: () => import('./RenoteMenuSample.vue'), prefs: on => ({ renoteVisibilitySelection: on }) },
	// 投稿のボタンの本物の見た目（MkHataPostSubmitVisual）。数える間は、フォームの中の状態なので外から替えられない
	postDelay: { load: () => import('./PostDelaySample.vue') },
	// 以下は、部品の中の状態や、ほかのサーバー・ほかの人の値で決まるので、小さな図で描く
	emojiSuggest: { load: () => import('./EmojiSuggestSample.vue') },
	nickname: { load: () => import('./NicknameSample.vue') },
	reactRemote: { load: () => import('./ReactRemoteSample.vue') },
	localOnly: { load: () => import('./FederationSample.vue') },
	glass: { load: () => import('./GlassSample.vue') },
	msReplaceToast: { load: () => import('./MascotToastSample.vue') },
};
