/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingArt, SettingCategory, SettingPage, SettingRow } from '../catalog.js';
import { i18n } from '@/i18n.js';

// 「投稿」のページの並び。項目の中身は defs/post.ts

const copy = i18n.ts._hata._settingsHub._post;
const groups = copy._groups;
const short = copy._short;

const VISIBILITY_ICONS = { public: 'ti ti-world', home: 'ti ti-home', followers: 'ti ti-lock', specified: 'ti ti-mail' } as const;

/** 新しいノートの公開範囲。「プライバシー」の「公開範囲」にも添える */
export const noteVisibilityRow: SettingRow = {
	as: 'pictures', key: 'defaultNoteVisibility', label: short.defaultNoteVisibility, art: {
		...Object.fromEntries(Object.entries(VISIBILITY_ICONS).map(([value, icon]) => [value, { icon }])),
		last: { icon: 'ti ti-history' },
	},
};

type Rect = Extract<SettingArt, { rects: unknown }>['rects'][number];

/** タイムラインの画面。投稿フォームの場所を塗る */
function screenArt(form: 'top' | 'bottom' | null): SettingArt {
	const notes: Rect = form === 'top' ? [8, 18, 56, 22] : form === 'bottom' ? [8, 5, 56, 22] : [8, 5, 56, 35];
	const forms: Rect[] = form == null ? [] : [[8, form === 'top' ? 5 : 31, 56, 9, 'accent']];
	return { rects: [[1, 1, 70, 44, 'panel', 6], notes, ...forms] };
}

/** UI S の投稿フォームの位置。「UI ごとの設定」の UI S の組にも出す */
export const composerPositionRow: SettingRow = {
	as: 'pictures', key: 'sFormPos', label: short.sFormPos, art: { top: screenArt('top'), bottom: screenArt('bottom') },
};

const visibility: SettingPage = {
	path: 'post/visibility', label: i18n.ts.visibility, icon: 'ti ti-world', scene: 'postForm',
	groups: [{
		rows: [noteVisibilityRow],
	}, {
		rows: [{
			as: 'pictures', key: 'renoteVis', label: short.renoteVis, art: {
				none: { icon: 'ti ti-repeat' },
				...Object.fromEntries(Object.entries(VISIBILITY_ICONS).map(([value, icon]) => [value, { icon }])),
			},
		}],
	}, {
		rows: [{ as: 'tiles', items: [{ key: 'localOnly', icon: 'ti ti-planet-off' }] }],
	}],
};

const form: SettingPage = {
	path: 'post/form', label: i18n.ts.postForm, icon: 'ti ti-forms', scene: 'postForm',
	groups: [{
		rows: [{
			as: 'pictures', key: 'formPos', art: { true: screenArt('top'), false: screenArt(null) },
		},
		composerPositionRow,
		{
			as: 'tiles', items: [{ key: 'formCh', icon: 'ti ti-device-tv', label: short.formCh }],
		}],
	}, {
		title: i18n.ts.send,
		rows: [{
			as: 'two', rows: [{
				as: 'pictures', key: 'sendKey', label: short.sendKey, art: { false: { icon: 'ti ti-command' }, true: { icon: 'ti ti-corner-down-left' } },
			}, {
				as: 'pictures', key: 'postDelay', art: { 0: { icon: 'ti ti-bolt' }, 3: { text: '3' }, 5: { text: '5' }, 10: { text: '10' } },
			}],
		}, {
			as: 'tiles', items: [
				{ key: 'chatEnter', icon: 'ti ti-messages', label: short.chatEnter },
				{ key: 'keepCw', icon: 'ti ti-eye-off' },
			],
		}],
	}, {
		title: groups.input,
		rows: [{
			as: 'tiles', items: [
				{ key: 'bodyPreview', icon: 'ti ti-eye', label: short.bodyPreview },
				{ key: 'showHashtag', icon: 'ti ti-hash', label: short.showHashtag },
				{ key: 'advMfm', icon: 'ti ti-palette', label: short.advMfm },
			],
		}, {
			as: 'reveal', when: 'bodyPreview', rows: [{ as: 'tiles', items: [{ key: 'profilePop', icon: 'ti ti-id', label: short.profilePop }] }],
		}],
	}, {
		title: i18n.ts.emoji,
		rows: [{
			as: 'tiles', items: [{ key: 'emojiSuggest', icon: 'ti ti-bulb', label: short.emojiSuggest }],
		}, {
			as: 'reveal', when: 'emojiSuggest', rows: [{
				as: 'tiles', items: [{ key: 'emojiSuggestMobile', icon: 'ti ti-device-mobile', label: short.emojiSuggestMobile }],
			}, {
				as: 'words', key: 'emojiSuggestNg', icon: 'ti ti-ban', placeholder: copy._placeholders.word, plain: true,
			}],
		}],
	}],
};

const hata: SettingPage = {
	path: 'post/hata', label: 'Hataskey', app: 'hataskey', icon: 'ti ti-flag', origin: 'hataskey', scene: 'postForm',
	groups: [{
		title: groups.buttons,
		rows: [{
			as: 'tiles', items: [
				{ key: 'postLabel', icon: 'ti ti-typography', label: short.postLabel },
				{ key: 'legacyCh', icon: 'ti ti-pencil', label: short.legacyCh },
			],
		}],
	}, {
		title: groups.border,
		rows: [{
			as: 'tiles', items: [{ key: 'borderEnabled', icon: 'ti ti-border-all', label: short.borderEnabled }],
		}, {
			as: 'reveal', when: 'borderEnabled', rows: [{
				as: 'colors', key: 'borderColors', icons: Object.values(VISIBILITY_ICONS),
				labels: [i18n.ts._visibility.public, i18n.ts._visibility.home, i18n.ts._visibility.followers, i18n.ts._visibility.specified],
			}, {
				as: 'range', key: 'borderWidth', low: { icon: 'ti ti-border-outer' }, high: { icon: 'ti ti-square-filled' },
			}],
		}],
	}, {
		rows: [{ as: 'links', items: [{ key: 'autoRenote', icon: 'ti ti-repeat' }] }],
	}],
};

const cp: SettingPage = {
	path: 'post/cp', label: 'CherryPick', icon: 'ti ti-cherry', origin: 'cherrypick', scene: 'postForm',
	groups: [{
		rows: [{
			as: 'tiles', items: [
				{ key: 'visHotkey', icon: 'ti ti-keyboard', label: short.visHotkey },
				{ key: 'formReply', icon: 'ti ti-messages', label: short.formReply },
				{ key: 'nya', icon: 'ti ti-cat', label: short.nya },
			],
		}],
	}],
};

export const postCategory: SettingCategory = {
	id: 'post', label: copy.title, icon: 'ti ti-pencil', hue: 155,
	pages: [visibility, form, hata, cp],
};
