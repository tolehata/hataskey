/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { miLocalStorage } from '@/local-storage.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { glassUiBubbleLocal, setGlassUiBubbleLocal } from '@/utility/hatasaba-device-prefs.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { pref, prefNot, prefPair, tlFilter } from '../stores.js';
import { helpOf, setting } from './define.js';
import type { SettingAfter, SettingDef, SettingStore, UiId } from '../types.js';

// 「タイムラインとノート」の項目。ページの中の並びと絵は pages/timeline.ts

const copy = i18n.ts._hata._settingsHub._timeline;
const names = copy._items;
const choice = copy._options;

/** 以前の画面での、ノートのボタンの名前 */
function buttonName(name: string): string {
	return i18n.tsx._hata._settingsHub._timeline.showButton({ name });
}

// 表示中のタイムラインと通知の一覧を作り直す
const NOTES: readonly SettingAfter[] = ['timeline', 'notification'];

// pages/timeline.vue と UI V のタイムラインだけが読む値。Hataskey UI・UI S・UI C の本体のタイムラインは読まない
const TIMELINE_PAGE_UIS: readonly UiId[] = ['v', 'misskey'];

// 吹き出しデザインは、この端末だけの設定（prefer には無い）。
// setGlassUiBubbleLocal は、端末に保存できないと投げる。async にして reject にする
const bubbleStore: SettingStore<boolean> = {
	get: () => glassUiBubbleLocal.value,
	set: async value => setGlassUiBubbleLocal(value),
	reset: () => bubbleStore.set(bubbleStore.initial()),
	initial: () => false,
	snapshot: () => {
		const before = glassUiBubbleLocal.value;
		return () => bubbleStore.set(before);
	},
	prefKeys: [],
};

async function choosePinnedList(): Promise<void> {
	const lists = await misskeyApi('users/lists/list');
	const pinnedId = prefer.s.pinnedUserLists.at(0)?.id;
	const { canceled, result } = await os.select<string | null, string | null>({
		title: i18n.ts.selectList,
		items: [
			{ value: null, label: i18n.ts.none },
			...lists.map(list => ({ value: list.id, label: list.name })),
		],
		default: lists.find(list => list.id === pinnedId)?.id ?? null,
	});
	if (canceled) return;
	const selected = lists.find(list => list.id === result);
	await pref('pinnedUserLists').set(selected ? [selected] : []);
}

const timeline: SettingDef[] = [
	setting({
		key: 'pinnedList', page: 'timeline/timeline', label: names.pinnedList, kind: 'action',
		store: null, uis: TIMELINE_PAGE_UIS,
		aliases: [i18n.ts.pinnedList],
		run: choosePinnedList,
	}),
	setting({
		key: 'infinite', page: 'timeline/timeline', label: names.infinite, kind: 'switch',
		store: pref('enableInfiniteScroll'), after: ['timeline'],
		aliases: [i18n.ts.enableInfiniteScroll],
	}),
	setting({
		key: 'newNoteNotice', page: 'timeline/timeline', label: names.newNoteNotice, kind: 'select',
		store: pref('newNoteReceivedNotificationBehavior'), origin: 'cherrypick',
		options: [
			{ value: 'default', label: choice.standard },
			{ value: 'count', label: choice.count },
			{ value: 'none', label: choice.hide },
		],
		aliases: [i18n.ts.newNoteReceivedNotification],
	}),
	setting({
		key: 'collapseRenote', page: 'timeline/timeline', label: names.collapseRenote, kind: 'segment',
		store: prefPair<'none' | 'smart' | 'all', 'forceCollapseAllRenotes' | 'collapseRenotes'>(
			['forceCollapseAllRenotes', 'collapseRenotes'],
			v => v.forceCollapseAllRenotes ? 'all' : v.collapseRenotes ? 'smart' : 'none',
			value => value === 'all'
				? { forceCollapseAllRenotes: true }
				: { forceCollapseAllRenotes: false, collapseRenotes: value === 'smart' },
		),
		after: ['timeline'],
		options: [
			{ value: 'none', label: choice.collapseNone },
			// 自分のノートと自分のリノートも折りたたむ（MkNote の renoteCollapsed）
			{ value: 'smart', label: choice.collapseReacted },
			{ value: 'all', label: choice.collapseAll },
		],
		aliases: [i18n.ts.collapseRenotes, i18n.ts.forceCollapseAllRenotes],
		prefNames: { forceCollapseAllRenotes: i18n.ts.forceCollapseAllRenotes, collapseRenotes: i18n.ts.collapseRenotes },
	}),
	setting({
		key: 'fRenote', page: 'timeline/timeline', label: names.fRenote, kind: 'switch',
		store: tlFilter('withRenotes'),
	}),
	setting({
		key: 'fReply', page: 'timeline/timeline', label: names.fReply, kind: 'switch',
		store: tlFilter('withReplies'), uis: TIMELINE_PAGE_UIS,
		aliases: [i18n.ts.showRepliesToOthersInTimeline],
	}),
	setting({
		key: 'fNsfw', page: 'timeline/timeline', label: names.fNsfw, kind: 'switch',
		store: tlFilter('withSensitive'),
	}),
	setting({
		key: 'fFiles', page: 'timeline/timeline', label: names.fFiles, kind: 'switch',
		store: tlFilter('onlyFiles'),
	}),
	setting({
		key: 'fCats', page: 'timeline/timeline', label: names.fCats, kind: 'switch',
		store: tlFilter('onlyCats'), uis: TIMELINE_PAGE_UIS,
	}),
];

const note: SettingDef[] = [
	setting({
		key: 'collapseLong', page: 'timeline/note', label: names.collapseLong, kind: 'switch',
		help: helpOf('collapseLong'),
		store: pref('collapseLongNoteContent'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.collapseLongNoteContent],
	}),
	setting({
		key: 'collapseMedia', page: 'timeline/note', label: names.collapseMedia, kind: 'switch',
		store: pref('allMediaNoteCollapse'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.allMediaNoteCollapse],
	}),
	setting({
		key: 'collapseMfm', page: 'timeline/note', label: names.collapseMfm, kind: 'switch',
		store: pref('collapseDefault'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.collapseDefault],
	}),
	setting({
		key: 'collapseReply', page: 'timeline/note', label: names.collapseReply, kind: 'switch',
		store: pref('collapseReplies'), after: ['timeline'], origin: 'cherrypick',
		aliases: [i18n.ts.collapseReplies],
	}),
	setting({
		key: 'gap', page: 'timeline/note', label: names.gap, kind: 'switch',
		store: pref('showGapBetweenNotesInTimeline'), after: ['reload'],
		aliases: [i18n.ts.showGapBetweenNotesInTimeline],
	}),
	setting({
		key: 'noteSpacing', page: 'timeline/note', label: names.noteSpacing, kind: 'segment',
		// 廃止した「狭い」（compact）は「標準」として見せる。選び直すまで、保存した値は変えない
		store: prefPair<'moderate' | 'wide', 'simpleUi.noteSpacing'>(
			['simpleUi.noteSpacing'],
			v => v['simpleUi.noteSpacing'] === 'wide' ? 'wide' : 'moderate',
			value => ({ 'simpleUi.noteSpacing': value }),
		),
		origin: 'hataskey',
		options: [
			{ value: 'moderate', label: choice.standard },
			{ value: 'wide', label: choice.wide },
		],
		// デッキでは間隔を選べない
		enabled: () => {
			const ui = miLocalStorage.getItem('ui');
			return ui !== 'deck' && !(ui === 'simple' && prefer.r['simpleUi.deckMode'].value);
		},
	}),
	setting({
		key: 'bubble', page: 'timeline/note', label: names.bubble, kind: 'switch',
		help: helpOf('bubble'),
		store: bubbleStore, origin: 'hataskey',
		aliases: [i18n.ts._hata._hatasabaUi._editWindow.showBubbleDesign],
	}),
	setting({
		key: 'absTimeMode', page: 'timeline/note', label: names.absTimeMode, kind: 'segment',
		store: prefPair<'rel' | 'date' | 'abs', 'enableAbsoluteTime' | 'enableMarkByDate'>(
			['enableAbsoluteTime', 'enableMarkByDate'],
			v => v.enableAbsoluteTime ? 'abs' : v.enableMarkByDate ? 'date' : 'rel',
			value => value === 'abs'
				? { enableAbsoluteTime: true }
				: { enableAbsoluteTime: false, enableMarkByDate: value === 'date' },
		),
		after: NOTES, origin: 'cherrypick',
		options: [
			{ value: 'rel', label: choice.relative },
			{ value: 'date', label: choice.relativeDays },
			{ value: 'abs', label: choice.dateAndTime },
		],
		aliases: [i18n.ts.enableAbsoluteTime, i18n.ts.enableMarkByDate],
		prefNames: { enableAbsoluteTime: i18n.ts.enableAbsoluteTime, enableMarkByDate: i18n.ts.enableMarkByDate },
	}),
	setting({
		key: 'ticker', page: 'timeline/note', label: names.ticker, kind: 'segment',
		store: pref('instanceTicker'), after: NOTES,
		options: [
			{ value: 'none', label: choice.tickerNone },
			{ value: 'remote', label: choice.tickerRemote },
			{ value: 'always', label: choice.tickerAlways },
		],
		aliases: [i18n.ts.instanceTicker],
		// 以前の画面と同じく、連合していないサーバーでは出さない
		when: () => instance.federation !== 'none',
	}),
	setting({
		key: 'showAvatar', page: 'timeline/note', label: names.showAvatar, kind: 'switch',
		store: prefNot('hideAvatarsInNote'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.hideAvatarsInNote],
	}),
	setting({
		key: 'nickname', page: 'timeline/note', label: names.nickname, kind: 'switch',
		help: helpOf('nickname'),
		store: pref('nicknameEnabled'), origin: 'cherrypick',
	}),
	setting({
		key: 'alwaysCw', page: 'timeline/note', label: names.alwaysCw, kind: 'switch',
		store: pref('alwaysShowCw'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.alwaysShowCw],
	}),
	setting({
		key: 'advancedMfm', page: 'timeline/note', label: names.advancedMfm, kind: 'switch',
		store: pref('advancedMfm'), after: ['reload'],
		aliases: [i18n.ts.enableAdvancedMfm],
	}),
	setting({
		key: 'urlExpand', page: 'timeline/note', label: names.urlExpand, kind: 'switch',
		store: pref('expandUrlPreviewAutomatically'),
		aliases: [i18n.ts._settings.expandUrlPreviewAutomatically],
	}),
	setting({
		key: 'urlAutoplay', page: 'timeline/note', label: names.urlAutoplay, kind: 'switch',
		store: pref('autoplayEmbededPlayerOfUrlPreview'),
		aliases: [i18n.ts._settings.autoplayEmbededPlayerOfUrlPreview],
	}),
];

// いいねのボタン（showLikeButtonInNoteFooter）は、起動のたびにオフへ戻される（boot/main-boot.ts）ので、ここに無い
const buttons: SettingDef[] = [
	setting({
		key: 'btnReply', page: 'timeline/buttons', label: names.btnReply, kind: 'switch',
		store: pref('showReplyButtonInNoteFooter'), after: NOTES, origin: 'cherrypick',
		aliases: [buttonName(i18n.ts.reply)],
	}),
	setting({
		key: 'btnRenote', page: 'timeline/buttons', label: names.btnRenote, kind: 'switch',
		store: pref('showRenoteButtonInNoteFooter'), after: NOTES, origin: 'cherrypick',
		aliases: [buttonName(i18n.ts.renote)],
	}),
	setting({
		key: 'btnQuote', page: 'timeline/buttons', label: names.btnQuote, kind: 'switch',
		store: pref('showQuoteButtonInNoteFooter'), after: NOTES, origin: 'cherrypick',
		aliases: [buttonName(i18n.ts.quote)],
		// 分けていない間、引用はリノートのボタンの中にある
		enabled: () => prefer.r.renoteQuoteButtonSeparation.value,
	}),
	setting({
		key: 'btnReact', page: 'timeline/buttons', label: names.btnReact, kind: 'switch',
		store: pref('showDoReactionButtonInNoteFooter'), after: NOTES, origin: 'cherrypick',
		aliases: [buttonName(i18n.ts.doReaction)],
	}),
	setting({
		key: 'btnClip', page: 'timeline/buttons', label: names.btnClip, kind: 'switch',
		store: pref('showClipButtonInNoteFooter'), after: NOTES,
		aliases: [i18n.ts.showClipButtonInNoteFooter],
	}),
	setting({
		key: 'btnCopyVis', page: 'timeline/buttons', label: names.btnCopyVis, kind: 'switch',
		store: pref('showCopyVisibilityButtonInNoteFooter'), after: NOTES, origin: 'hataskey',
		aliases: [buttonName(i18n.ts._hata._copyVisibility.title)],
	}),
	setting({
		key: 'btnMore', page: 'timeline/buttons', label: names.btnMore, kind: 'switch',
		store: pref('showMoreButtonInNoteFooter'), after: NOTES, origin: 'cherrypick',
		aliases: [buttonName(i18n.ts.more)],
	}),
	setting({
		key: 'btnDetail', page: 'timeline/buttons', label: names.btnDetail, kind: 'switch',
		help: helpOf('btnDetail'),
		store: pref('infoButtonForNoteActionsEnabled'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.infoButtonForNoteActions],
	}),
	setting({
		key: 'btnSub', page: 'timeline/buttons', label: names.btnSub, kind: 'switch',
		help: helpOf('btnSub'),
		store: pref('showSubNoteFooterButton'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.showSubNoteFooterButton],
	}),
	setting({
		key: 'hoverOnly', page: 'timeline/buttons', label: names.hoverOnly, kind: 'switch',
		help: helpOf('hoverOnly'),
		store: pref('showNoteActionsOnlyHover'), after: ['reload', ...NOTES],
		aliases: [i18n.ts.showNoteActionsOnlyHover],
	}),
	setting({
		key: 'separateQuote', page: 'timeline/buttons', label: names.separateQuote, kind: 'switch',
		help: helpOf('separateQuote'),
		store: pref('renoteQuoteButtonSeparation'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.renoteQuoteButtonSeparation],
	}),
	setting({
		key: 'renoteConfirm', page: 'timeline/buttons', label: names.renoteConfirm, kind: 'switch',
		store: pref('showRenoteConfirmPopup'), origin: 'cherrypick',
		aliases: [i18n.ts._cherrypick.showRenoteConfirmPopup],
	}),
	setting({
		key: 'renoteVisOpt', page: 'timeline/buttons', label: names.renoteVisOpt, kind: 'switch',
		help: helpOf('renoteVisOpt'),
		store: pref('renoteVisibilitySelection'), origin: 'cherrypick',
		aliases: [i18n.ts.showRenoteVisibilitySelector],
	}),
	setting({
		key: 'noteClick', page: 'timeline/buttons', label: names.noteClick, kind: 'segment',
		// 「なし」にしても、操作の種類（クリックかダブルクリックか）は残す
		store: prefPair<'off' | 'click' | 'double', 'expandOnNoteClick' | 'expandOnNoteClickBehavior'>(
			['expandOnNoteClick', 'expandOnNoteClickBehavior'],
			v => !v.expandOnNoteClick ? 'off' : v.expandOnNoteClickBehavior === 'doubleClick' ? 'double' : 'click',
			value => value === 'off'
				? { expandOnNoteClick: false }
				: { expandOnNoteClick: true, expandOnNoteClickBehavior: value === 'double' ? 'doubleClick' : 'click' },
		),
		after: ['reload'], origin: 'cherrypick',
		options: [
			{ value: 'off', label: choice.clickNone },
			{ value: 'click', label: choice.click },
			{ value: 'double', label: choice.doubleClick },
		],
		aliases: [i18n.ts._cherrypick.expandOnNoteClick, i18n.ts._cherrypick.expandOnNoteClickBehavior],
		prefNames: { expandOnNoteClick: i18n.ts._cherrypick.expandOnNoteClick, expandOnNoteClickBehavior: i18n.ts._cherrypick.expandOnNoteClickBehavior },
	}),
];

const media: SettingDef[] = [
	setting({
		key: 'nsfw', page: 'timeline/media', label: names.nsfw, kind: 'select',
		store: pref('nsfw'),
		options: [
			{ value: 'respect', label: choice.hideSensitive },
			{ value: 'force', label: choice.hideAll },
			{ value: 'ignore', label: choice.hideNone },
		],
		aliases: [i18n.ts.displayOfSensitiveMedia],
	}),
	setting({
		key: 'nsfwOpen', page: 'timeline/media', label: names.nsfwOpen, kind: 'segment',
		store: pref('nsfwOpenBehavior'), origin: 'cherrypick',
		options: [
			{ value: 'click', label: choice.click },
			{ value: 'doubleClick', label: choice.doubleClick },
		],
		aliases: [i18n.ts.nsfwOpenBehavior],
	}),
	setting({
		key: 'nsfwConfirm', page: 'timeline/media', label: names.nsfwConfirm, kind: 'switch',
		store: pref('confirmWhenRevealingSensitiveMedia'), after: ['reload'],
		aliases: [i18n.ts.confirmWhenRevealingSensitiveMedia],
	}),
	setting({
		key: 'nsfwMark', page: 'timeline/media', label: names.nsfwMark, kind: 'switch',
		store: pref('highlightSensitiveMedia'), after: NOTES,
		aliases: [i18n.ts.highlightSensitiveMedia],
	}),
	setting({
		key: 'oneImage', page: 'timeline/media', label: names.oneImage, kind: 'segment',
		store: pref('mediaListWithOneImageAppearance'), after: NOTES,
		options: [
			{ value: 'expand', label: choice.fullHeight },
			{ value: '16_9', label: '16:9' },
			{ value: '1_1', label: '1:1' },
			{ value: '2_3', label: '2:3' },
		],
		aliases: [i18n.ts.mediaListWithOneImageAppearance],
	}),
	setting({
		key: 'rawThumb', page: 'timeline/media', label: names.rawThumb, kind: 'switch',
		store: pref('loadRawImages'),
		aliases: [i18n.ts.loadRawImages],
	}),
	setting({
		key: 'imgNewTab', page: 'timeline/media', label: names.imgNewTab, kind: 'switch',
		store: pref('imageNewTab'),
		aliases: [i18n.ts.openImageInNewTab],
	}),
	setting({
		key: 'mediaGrid', page: 'timeline/media', label: names.mediaGrid, kind: 'switch',
		store: pref('filesGridLayoutInUserPage'), after: ['reload'], origin: 'cherrypick',
		aliases: [i18n.ts.filesGridLayoutInUserPage],
	}),
	setting({
		key: 'nativePlayer', page: 'timeline/media', label: names.nativePlayer, kind: 'switch',
		store: pref('useNativeUiForVideoAudioPlayer'),
		aliases: [i18n.ts.useNativeUIForVideoAudioPlayer],
	}),
];

const hata: SettingDef[] = [
	setting({
		key: 'latestText', page: 'timeline/hata', label: names.latestText, kind: 'switch',
		// 出るのは Hataskey UI のデッキ表示だけ（MkStreamingNotesTimeline の isHatasabaDeck）
		store: pref('simpleUi.deckLatestNoteText'), uis: ['simple'], origin: 'hataskey',
		aliases: [i18n.ts._hata._customSettings._visual.showLatestNoteText],
	}),
	setting({
		key: 'newNoteAnim', page: 'timeline/hata', label: names.newNoteAnim, kind: 'select',
		store: pref('timelineAnimationDirection'), origin: 'hataskey',
		options: [
			{ value: 'top', label: choice.fromTop },
			{ value: 'left', label: choice.fromLeft },
			{ value: 'right', label: choice.fromRight },
			{ value: 'random', label: choice.random },
		],
		aliases: [i18n.ts._hata._customSettings._general.animationDirection],
	}),
	setting({
		key: 'classicSpacing', page: 'timeline/hata', label: names.classicSpacing, kind: 'switch',
		store: pref('simpleUi.classicNoteSpacing'), origin: 'hataskey',
		aliases: [i18n.ts._hata._customSettings._visual.useClassicSpacing],
		// この 2 つの UI では常にオンで、変えられない（MkStreamingNotesTimeline の classicSpacingEnabled）
		when: () => !['simple', 'default'].includes(miLocalStorage.getItem('ui') ?? ''),
	}),
	setting({
		key: 'dateMobile', page: 'timeline/hata', label: names.dateMobile, kind: 'switch',
		store: pref('simpleUi.showTimelineDateOnMobile'), origin: 'hataskey',
		aliases: [i18n.ts._hata._customSettings._visual.showMobileDate],
	}),
];

const cp: SettingDef[] = [
	setting({
		key: 'bodyGap', page: 'timeline/cp', label: names.bodyGap, kind: 'switch',
		store: pref('showGapBodyOfTheNote'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.showGapBodyOfTheNote],
	}),
	setting({
		key: 'replyTarget', page: 'timeline/cp', label: names.replyTarget, kind: 'switch',
		store: pref('showReplyTargetNote'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.showReplyTargetNote],
	}),
	setting({
		key: 'replyHalf', page: 'timeline/cp', label: names.replyHalf, kind: 'switch',
		store: pref('showReplyTargetNoteInSemiTransparent'), after: NOTES, origin: 'cherrypick',
		aliases: [i18n.ts.showReplyTargetNoteInSemiTransparent],
	}),
	setting({
		key: 'nyaize', page: 'timeline/cp', label: names.nyaize, kind: 'switch',
		store: prefNot('disableNyaize'), after: ['timeline'], origin: 'cherrypick',
		aliases: [i18n.ts.noNyaization],
	}),
	setting({
		key: 'autoReplies', page: 'timeline/cp', label: names.autoReplies, kind: 'switch',
		store: pref('autoLoadMoreReplies'), origin: 'cherrypick',
		aliases: [i18n.ts.autoLoadMoreReplies],
	}),
	setting({
		key: 'autoConv', page: 'timeline/cp', label: names.autoConv, kind: 'switch',
		store: pref('autoLoadMoreConversation'), origin: 'cherrypick',
		aliases: [i18n.ts.autoLoadMoreConversation],
	}),
	setting({
		key: 'altNotice', page: 'timeline/cp', label: names.altNotice, kind: 'switch',
		store: pref('showNoAltTextWarning'), origin: 'cherrypick',
		aliases: [i18n.ts.showNoAltWarning],
	}),
];

export const timelineDefs: readonly SettingDef[] = [...timeline, ...note, ...buttons, ...media, ...hata, ...cp];
