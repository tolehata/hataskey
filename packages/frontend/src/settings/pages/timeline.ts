/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import type { SettingCategory, SettingPage } from '../catalog.js';

// 「タイムラインとノート」のページの並び。項目の中身は defs/timeline.ts

const copy = i18n.ts._hata._settingsHub._timeline;
const groups = copy._groups;
const short = copy._short;

const timeline: SettingPage = {
	path: 'timeline/timeline', label: copy._pages.timeline, icon: 'ti ti-home', scene: 'timeline',
	groups: [{
		rows: [{ as: 'links', items: [{ key: 'pinnedList', icon: 'ti ti-pin' }] }],
	}, {
		title: groups.shownNotes,
		rows: [{
			as: 'tiles', items: [
				{ key: 'fRenote', icon: 'ti ti-repeat', label: short.fRenote },
				{ key: 'fReply', icon: 'ti ti-arrow-back-up', label: short.fReply },
				{ key: 'fNsfw', icon: 'ti ti-eye-off', label: short.fNsfw },
			],
		}],
	}, {
		title: groups.filter,
		rows: [{
			as: 'tiles', items: [
				{ key: 'fFiles', icon: 'ti ti-photo' },
				{ key: 'fCats', icon: 'ti ti-cat', label: short.fCats },
			],
		}],
	}, {
		title: groups.update,
		rows: [{ as: 'tiles', items: [{ key: 'infinite', icon: 'ti ti-infinity', label: short.infinite }] }],
	}, {
		rows: [{
			as: 'pictures', key: 'collapseRenote', label: short.collapseRenote, art: {
				none: { rects: [[8, 4, 56, 38, 'panel', 5], [14, 10, 44, 5], [14, 19, 44, 5], [14, 28, 30, 5]] },
				smart: { rects: [[8, 4, 56, 38, 'panel', 5], [14, 10, 44, 5], [14, 19, 44, 14, 'dashed']] },
				all: { rects: [[8, 15, 56, 14, 'panel', 5], [14, 20, 30, 4]] },
			},
		}, {
			as: 'pictures', key: 'newNoteNotice', art: {
				default: { rects: [[12, 15, 48, 16, 'accent', 8]] },
				count: { text: '3' },
				none: { rects: [[12, 15, 48, 16, 'dashed', 8]] },
			},
		}],
	}],
};

const note: SettingPage = {
	path: 'timeline/note', label: copy._pages.note, icon: 'ti ti-note', scene: 'note',
	groups: [{
		rows: [{
			as: 'two', rows: [{
				as: 'pictures', key: 'absTimeMode', label: short.absTimeMode, art: {
					rel: { text: i18n.tsx._ago.weeksAgo({ n: '3' }) },
					date: { text: i18n.tsx._ago.daysAgo({ n: '21' }) },
					abs: { text: '12:30' },
				},
			}, {
				as: 'pictures', key: 'noteSpacing', label: short.noteSpacing, art: {
					moderate: { rects: [[8, 5, 56, 14, 'accent', 4], [8, 26, 56, 14, undefined, 4]] },
					wide: { rects: [[8, 2, 56, 14, 'accent', 4], [8, 30, 56, 14, undefined, 4]] },
				},
			}],
		}],
	}, {
		title: groups.appearance,
		rows: [{
			as: 'tiles', items: [
				{ key: 'bubble', icon: 'ti ti-message-circle', label: short.bubble },
				{ key: 'gap', icon: 'ti ti-layout-list', label: short.gap },
				{ key: 'advancedMfm', icon: 'ti ti-palette', label: short.advancedMfm },
			],
		}],
	}, {
		title: groups.author,
		rows: [{
			as: 'tiles', items: [
				{ key: 'showAvatar', icon: 'ti ti-user-circle', label: short.showAvatar },
				// 「文字とアイコン」の項目を、ここにも出す
				{ key: 'squareAvatars', icon: 'ti ti-square-rounded', label: i18n.ts._hata._settingsHub._look._short.squareAvatars },
				{ key: 'nickname', icon: 'ti ti-id', label: short.nickname },
			],
		}, {
			as: 'pictures', key: 'ticker', art: {
				none: { rects: [[6, 12, 14, 14, undefined, 7], [25, 12, 36, 5], [25, 30, 28, 4]] },
				remote: { rects: [[6, 12, 14, 14, undefined, 7], [25, 12, 36, 5], [25, 20, 24, 6, 'accent'], [25, 30, 28, 4]] },
				always: { rects: [[6, 12, 14, 14, undefined, 7], [25, 12, 36, 5], [25, 20, 40, 6, 'accent'], [25, 30, 28, 4]] },
			},
		}],
	}, {
		title: groups.collapse,
		rows: [{
			as: 'tiles', items: [
				{ key: 'collapseLong', icon: 'ti ti-file-text' },
				{ key: 'collapseMedia', icon: 'ti ti-photo', label: short.collapseMedia },
				{ key: 'collapseMfm', icon: 'ti ti-palette', label: short.collapseMfm },
				{ key: 'collapseReply', icon: 'ti ti-arrow-back-up', label: short.collapseReply },
			],
		}, {
			as: 'tiles', items: [{ key: 'alwaysCw', icon: 'ti ti-eye', label: short.alwaysCw }],
		}],
	}, {
		title: groups.link,
		rows: [{
			as: 'tiles', items: [
				{ key: 'urlExpand', icon: 'ti ti-app-window', label: short.urlExpand },
				{ key: 'urlAutoplay', icon: 'ti ti-player-play', label: short.urlAutoplay },
			],
		}],
	}],
};

const buttons: SettingPage = {
	path: 'timeline/buttons', label: copy._pages.buttons, icon: 'ti ti-hand-click', scene: 'buttons',
	groups: [{
		title: groups.shownButtons,
		rows: [{
			as: 'tiles', small: true, items: [
				{ key: 'btnReply', icon: 'ti ti-arrow-back-up' },
				{ key: 'btnRenote', icon: 'ti ti-repeat' },
				{ key: 'btnReact', icon: 'ti ti-mood-plus' },
				{ key: 'btnQuote', icon: 'ti ti-quote' },
				{ key: 'btnClip', icon: 'ti ti-paperclip' },
				{ key: 'btnMore', icon: 'ti ti-dots' },
				{ key: 'btnCopyVis', icon: 'ti ti-copy' },
			],
		}, {
			as: 'tiles', items: [
				{ key: 'btnSub', icon: 'ti ti-messages', label: short.btnSub },
				{ key: 'hoverOnly', icon: 'ti ti-pointer', label: short.hoverOnly },
			],
		}, {
			// 詳細表示のボタンは、重ねたときだけ表示する間しか出ない
			as: 'reveal', when: 'hoverOnly',
			rows: [{ as: 'tiles', items: [{ key: 'btnDetail', icon: 'ti ti-arrows-maximize', label: short.btnDetail }] }],
		}],
	}, {
		title: groups.renote,
		rows: [{
			as: 'tiles', items: [
				{ key: 'separateQuote', icon: 'ti ti-quote', label: short.separateQuote },
				{ key: 'renoteVisOpt', icon: 'ti ti-world', label: short.renoteVisOpt },
			],
		}, {
			as: 'reveal', when: 'separateQuote',
			rows: [{ as: 'tiles', items: [{ key: 'renoteConfirm', icon: 'ti ti-help-circle' }] }],
		}],
	}, {
		rows: [{
			as: 'pictures', key: 'noteClick', art: {
				off: { icon: 'ti ti-minus' },
				click: { icon: 'ti ti-hand-click' },
				double: { icon: 'ti ti-hand-click', twice: true },
			},
		}],
	}],
};

const media: SettingPage = {
	path: 'timeline/media', label: copy._pages.media, icon: 'ti ti-photo', scene: 'media',
	groups: [{
		rows: [{
			as: 'pictures', key: 'nsfw', label: short.nsfw, art: {
				respect: { rects: [[6, 6, 28, 34, 'accent', 4], [38, 6, 28, 34, 'hatch', 4]] },
				force: { rects: [[6, 6, 28, 34, 'hatch', 4], [38, 6, 28, 34, 'hatch', 4]] },
				ignore: { rects: [[6, 6, 28, 34, 'accent', 4], [38, 6, 28, 34, 'accent', 4]] },
			},
		}, {
			as: 'pictures', key: 'nsfwOpen', label: short.nsfwOpen, art: {
				click: { icon: 'ti ti-hand-click' },
				doubleClick: { icon: 'ti ti-hand-click', twice: true },
			},
		}, {
			as: 'tiles', items: [
				{ key: 'nsfwConfirm', icon: 'ti ti-help-circle' },
				{ key: 'nsfwMark', icon: 'ti ti-alert-triangle', label: short.nsfwMark },
			],
		}],
	}, {
		rows: [{
			as: 'pictures', key: 'oneImage', label: short.oneImage, art: {
				expand: { rects: [[6, 3, 60, 40, 'accent', 4]] },
				'16_9': { rects: [[8, 7, 56, 32, 'accent', 4]] },
				'1_1': { rects: [[17, 4, 38, 38, 'accent', 4]] },
				'2_3': { rects: [[23, 3, 27, 40, 'accent', 4]] },
			},
		}, {
			as: 'tiles', items: [{ key: 'mediaGrid', icon: 'ti ti-layout-grid' }],
		}],
	}, {
		rows: [{
			as: 'tiles', items: [
				{ key: 'rawThumb', icon: 'ti ti-photo', label: short.rawThumb },
				{ key: 'imgNewTab', icon: 'ti ti-external-link' },
				{ key: 'nativePlayer', icon: 'ti ti-player-play', label: short.nativePlayer },
			],
		}],
	}],
};

const hata: SettingPage = {
	path: 'timeline/hata', label: 'Hataskey', app: 'hataskey', icon: 'ti ti-flag', origin: 'hataskey', scene: 'arrival',
	groups: [{
		rows: [{
			as: 'pictures', key: 'newNoteAnim', label: short.newNoteAnim, art: {
				top: { icon: 'ti ti-arrow-down' },
				left: { icon: 'ti ti-arrow-right' },
				right: { icon: 'ti ti-arrow-left' },
				random: { icon: 'ti ti-arrows-sort' },
			},
		}],
	}, {
		rows: [{
			as: 'tiles', items: [
				{ key: 'classicSpacing', icon: 'ti ti-menu-2', label: short.classicSpacing },
				{ key: 'dateMobile', icon: 'ti ti-calendar', label: short.dateMobile },
				{ key: 'latestText', icon: 'ti ti-flag', label: short.latestText },
			],
		}],
	}],
};

const cp: SettingPage = {
	path: 'timeline/cp', label: 'CherryPick', icon: 'ti ti-cherry', origin: 'cherrypick', scene: 'reply',
	groups: [{
		title: groups.reply,
		rows: [{
			as: 'tiles', items: [
				{ key: 'replyTarget', icon: 'ti ti-arrow-back-up', label: short.replyTarget },
				{ key: 'autoReplies', icon: 'ti ti-messages' },
				{ key: 'autoConv', icon: 'ti ti-message-2' },
			],
		}, {
			as: 'reveal', when: 'replyTarget',
			rows: [{ as: 'tiles', items: [{ key: 'replyHalf', icon: 'ti ti-droplet-half-2', label: short.replyHalf }] }],
		}],
	}, {
		title: groups.body,
		rows: [{
			as: 'tiles', items: [
				{ key: 'bodyGap', icon: 'ti ti-spacing-vertical', label: short.bodyGap },
				{ key: 'nyaize', icon: 'ti ti-cat', label: short.nyaize },
				{ key: 'altNotice', icon: 'ti ti-file-text', label: short.altNotice },
			],
		}],
	}],
};

export const timelineCategory: SettingCategory = {
	id: 'timeline', label: copy.title, icon: 'ti ti-layout-list', hue: 235,
	pages: [timeline, note, buttons, media, hata, cp],
};
