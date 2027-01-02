/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'misskey-js';
import type { Keys } from '@/local-storage.js';
import type { store } from '@/store.js';
import type { PrefKey } from './types.js';

// prefer の値が、新しい設定画面から漏れていないかを coverage.test.ts で確かめるための一覧。
// 鍵を足したら、defs/ の項目・excludedPrefKeys・pendingPrefKeys のどれか 1 つに入れる

/** 設定画面に出さない値と、その理由（試しと開発者のための文で、画面には出ない） */
export const excludedPrefKeys: Readonly<Partial<Record<PrefKey, string>>> = {
	// 設定ではなく、データや、ほかの画面で変える値
	'accounts': 'List of signed-in accounts, not a setting',
	'pinnedUserLists': 'Written by the pinnedList action, which has no store',
	'setFederationAvatarShape': 'Written by the avatarShapeFederation item when the change is applied',
	'widgets': 'Widget layout, edited where the widgets are placed',
	'nicknameMap': 'Nicknames per user, edited from the user menu',
	'game.dropAndFusion': 'Game volume, changed in the game',
	'hataPinnedAnnouncementIds': 'Pinned announcements, changed on the announcements page',
	'simpleUi.sidebar': 'Edited in the side studio, which the sideStudio action opens',
	'simpleUi.sidebarCollapsed': 'Sidebar state, changed by its own button',
	'simpleUi.deckMode': 'Normal or deck view, changed by the sidebar button',
	'deck.profile': 'Selected deck profile, changed in the deck',
	'deck.profiles': 'Deck layout, edited in the deck',
	'simpleUi.deckProfilesV2': 'Deck layout, edited in the deck',
	'simpleUi.deckActiveProfileV2': 'Selected deck profile, changed in the deck',

	// 設定しても効かない、または変える手段が無い値
	'smoothTransitionAnimations': 'Reset to false on every boot (boot/main-boot.ts)',
	'showLikeButtonInNoteFooter': 'Reset to false on every boot (boot/main-boot.ts)',
	'selectReaction': 'Only read by the like button, which is reset to off on every boot (boot/main-boot.ts)',
	'showEventButtonInPostForm': 'No control in the product or the item list',
	'weatherEffect.scope': 'No control in the product or the item list',

	// 以前の形。今の形へ移すときだけ読む
	'hideMutedUserReactions': 'Only read to migrate to the per-device setting',
	'notificationExcludeBots': 'Only read to migrate to the notification view filter',
	'simpleUi.deckProfiles': 'Only read to migrate to deckProfilesV2',
	'simpleUi.deckColumns': 'Only read to migrate to deckProfilesV2',
	'simpleUi.deckLayout': 'Only read to migrate to deckProfilesV2, and written by the deck tutorial',

	// 読む処理が製品に無い値
	'experimental.enableWebTranslatorApi': 'Nothing reads it',
	'requireRefreshBehavior': 'Nothing emits the event it waits for',
	'reportError': 'Nothing reads it',
	'aiChanMode': 'Nothing reads it',
	'enableCondensedLine': 'Nothing reads it',
	'ltlEmojiVoteEnabled': 'Nothing reads it',
	'showDrawingButtonInPostForm': 'Nothing reads it',
	'useSimpleTL': 'Nothing reads it',
	'simpleTLLastListId': 'Nothing reads it',
	'enableLongPressOpenAccountMenu': 'Nothing reads it',
	'weatherEffect.intensity': 'Nothing reads it',
	'weatherEffect.respectReducedMotion': 'Nothing reads it',
	'hatafeed.leaves': 'Nothing reads it',
	'simpleUi.deckActiveProfile': 'Nothing reads it',
	'simpleUi.directProfile': 'Removed feature, nothing reads it',
	'simpleUi.disableBubbleInDeck': 'Removed switch, nothing reads it',
	'simpleUi.disableBubbleInDefault': 'Removed switch, nothing reads it',
	'simpleUi.disableBubbleInHatasabaNormal': 'Removed switch, nothing reads it',

	// 案内を見せたことなどの印
	'hataskeyUi3ShortcutGuideShown': 'Marks that a guide was shown',
	'simpleUi.utageBadgeTipShown': 'Marks that a guide was shown',
	'simpleUi.deckTutorialDone': 'Marks that a guide was shown',
	'weatherEffect.firstTipShown.rain': 'Marks that a guide was shown',
	'weatherEffect.firstTipShown.heavyRain': 'Marks that a guide was shown',
	'weatherEffect.firstTipShown.snow': 'Marks that a guide was shown',
	'weatherEffect.firstTipShown.sunny': 'Marks that a guide was shown',
	'weatherEffect.firstTipShown.windy': 'Marks that a guide was shown',
	'weatherEffect.firstTipShown.shootingStar': 'Marks that a guide was shown',

	// つないだときや、同意したときに保存する値
	'external.host': 'Chosen when an external account is connected (the extHost panel)',
	'external.token': 'Saved when an external account is connected',
	'external.userId': 'Saved when an external account is connected',
	'external.username': 'Saved when an external account is connected',
	'external.avatarUrl': 'Saved when an external account is connected',
	'hataConsent.externalTl': 'Consent record',
	'hataConsent.externalTlDate': 'Consent record',
	'hataConsent.customFont': 'Consent record',
	'hataConsent.customFontDate': 'Consent record',
	'hataFont.customFontConsent': 'Consent record',
};

/** まだ新しい形に移していない値と、移す段階 */
export const pendingPrefKeys: Readonly<Partial<Record<PrefKey, 2 | 3 | 4>>> = {
};

/** by は変える項目の key、excluded は設定画面に出さない理由、pending は移す段階 */
export type AccountKeyOwner = { by: string } | { excluded: string } | { pending: 2 };

/** i/update の引数を、どの項目で変えるか。API に引数が増えると、型の確認で分かる */
export const accountKeyOwners: Readonly<Record<keyof Misskey.Endpoints['i/update']['req'], AccountKeyOwner>> = {
	name: { by: 'name' },
	description: { by: 'bio' },
	followedMessage: { by: 'followedMessage' },
	location: { by: 'location' },
	birthday: { by: 'birthday' },
	lang: { by: 'profileLang' },
	noteCharm: { by: 'noteCharm' },
	avatarId: { by: 'avatar' },
	avatarDecorations: { by: 'avatarDecoration' },
	bannerId: { by: 'banner' },
	fields: { by: 'profileFields' },
	isLocked: { by: 'locked' },
	isExplorable: { by: 'explorable' },
	hideOnlineStatus: { by: 'online' },
	publicReactions: { by: 'publicReactions' },
	showUtageSuccessCount: { by: 'badgeUtageOk' },
	showUtageInterruptionCount: { by: 'badgeUtageNg' },
	showHataskFlowerCount: { by: 'badgeFlower' },
	hataskFlowerCount: { excluded: 'Counter written by Hatask' },
	carefulBot: { excluded: 'No control in the product' },
	autoAcceptFollowed: { by: 'autoAccept' },
	followApprovalLocalSeconds: { by: 'lockNew' },
	followApprovalRemoteSeconds: { by: 'lockNew' },
	noCrawle: { by: 'noCrawle' },
	preventAiLearning: { by: 'noAi' },
	requireSigninToViewContents: { by: 'requireSignin' },
	makeNotesFollowersOnlyBefore: { by: 'pastFollowers' },
	makeNotesHiddenBefore: { by: 'pastPrivate' },
	isBot: { by: 'isBot' },
	isCat: { by: 'isCat' },
	injectFeaturedNote: { excluded: 'Nothing reads it' },
	receiveAnnouncementEmail: { excluded: 'Announcement mail is not part of the digest, and stays on the old email page' },
	alwaysMarkNsfw: { by: 'alwaysSensitive' },
	autoSensitive: { by: 'autoSensitive' },
	followingVisibility: { by: 'followingVis' },
	followersVisibility: { by: 'followersVis' },
	chatScope: { by: 'chatScope' },
	pinnedPageId: { excluded: 'Changed on the page itself' },
	mutedWords: { by: 'muteWords' },
	hardMutedWords: { by: 'hardMuteWords' },
	mutedInstances: { by: 'muteInstances' },
	notificationRecieveConfig: { by: 'rcv_mention' },
	emailNotificationTypes: { by: 'mailMention' },
	alsoKnownAs: { by: 'migrateIn' },
	setFederationAvatarShape: { by: 'avatarShapeFederation' },
	isSquareAvatars: { by: 'avatarShapeFederation' },
};

/** 端末の保存の鍵のうち、`${string}` を含まない物。印・キャッシュ・画面の状態の鍵は excluded にする */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export type StaticLocalKey = { [K in Keys]: {} extends Record<K, 1> ? never : K }[Keys];

/** by は変える項目の key、excluded は設定画面に出さない理由、pending は移す段階 */
export type LocalKeyOwner = { by: string } | { excluded: string } | { pending: 2 | 3 | 4 };

/** 端末の保存の鍵を、どの項目で変えるか。local-storage.ts の Keys に鍵を足すと、型の確認で分かる */
export const localKeyOwners: Readonly<Record<StaticLocalKey, LocalKeyOwner>> = {
	// 端末の設定で、新しい画面の項目が変える物
	'ui': { by: 'ui' },
	'fontSize': { by: 'fontSize' },
	'useSystemFont': { by: 'font' },
	'useBoldFont': { by: 'boldFont' },
	'hataFoldableLayout': { by: 'foldable' },
	'hataHideMutedReactions': { by: 'hideMutedReactions' },
	'hataPostDelayEnabled': { by: 'postDelay' },
	'hataPostDelaySeconds': { by: 'postDelay' },
	'hataEmojiWordSuggestTouch': { by: 'emojiSuggestMobile' },
	'hatasabaDeckIgnoreWidth': { by: 'deckForce' },
	'hatasabaTabSwipeEnabled': { by: 'tabSwipe' },
	'hataEarthquakePref': { by: 'eqPref' },
	'hataEarthquakePollSec': { by: 'eqPoll' },
	'hataskeyUiSDisplaySize': { by: 'sSize' },
	'hataskeyUi3DeckMode': { by: 'sMode' },
	'hataskeyUi3Live': { by: 'sLive' },
	'hataskeyUi3MobileOrder': { by: 'topNav' },
	'hataGlassUiBubble': { by: 'bubble' },
	'lang': { by: 'lang' },

	'customCss': { by: 'customCss' },
	'noteCharmDisplay': { by: 'noteCharm' },
	'hataNotificationView': { excluded: 'Filter of the notification page itself, not a setting' },
	// テーマを当てたときの控え。テーマの項目が書き、起動の最初（boot.js）が読む
	'colorScheme': { excluded: 'Cache written by applying a theme' },
	// Hatady の表示は Hatady の中で選び、サーバーの値（registry の hatady）が元。端末の値は最初の描画のちらつきを防ぐ控え
	'hatadyTheme': { excluded: 'Cache of the Hatady display chosen in Hatady (registry)' },
	'hatadyLang': { excluded: 'Old Hatady language kept only so it is not lost' },

	// 設定画面に出さない物
	'v': { excluded: 'Version and cache of the app' },
	'basedMisskeyVersion': { excluded: 'Version and cache of the app' },
	'lastVersion': { excluded: 'Version and cache of the app' },
	'lastBasedMisskeyVersion': { excluded: 'Version and cache of the app' },
	'instance': { excluded: 'Version and cache of the app' },
	'instanceCachedAt': { excluded: 'Version and cache of the app' },
	'bootloaderLocales': { excluded: 'Version and cache of the app' },
	'themeId': { excluded: 'Version and cache of the app' },
	'themeCachedVersion': { excluded: 'Version and cache of the app' },
	'theme': { excluded: 'Version and cache of the app' },
	// 旗鯖fork(2026-12-19): テーマの引き継ぎの印の写しと、起動の最初に書く Hataskey の配色（どちらも写し。もとはアカウントの registry とテーマ）
	'themeMoved': { excluded: 'Version and cache of the app' },
	'hataLookVars': { excluded: 'Version and cache of the app' },
	// 旗鯖fork(2026-12-19): テーマの引き継ぎのウィザードの途中で選んだ内容。続きから再開するための下書き
	'themeMoveDraft': { excluded: 'Draft of the theme move wizard, not a setting' },
	'themeMakeDraft': { excluded: 'Draft of the theme customize panel, not a setting' },
	'lastEmojisFetchedAt': { excluded: 'Version and cache of the app' },
	'emojis': { excluded: 'Version and cache of the app' },
	'preferences': { excluded: 'Version and cache of the app' },
	'latestPreferencesUpdate': { excluded: 'Version and cache of the app' },
	'account': { excluded: 'Signed-in account, not a setting' },
	'latestDonationInfoShownAt': { excluded: 'Marks that a guide or notice was shown' },
	'neverShowDonationInfo': { excluded: 'Marks that a guide or notice was shown' },
	'neverShowLocalOnlyInfo': { excluded: 'Marks that a guide or notice was shown' },
	'modifiedVersionMustProminentlyOfferInAgplV3Section13Read': { excluded: 'Marks that a guide or notice was shown' },
	'hidePreferencesRestoreSuggestion': { excluded: 'Marks that a guide or notice was shown' },
	'hataPostLongPressTipSeen': { excluded: 'Marks that a guide or notice was shown' },
	'hataSideStudioTutorialDone': { excluded: 'Marks that a guide or notice was shown' },
	'hatask-recap-guide-v1': { excluded: 'Marks that a guide or notice was shown' },
	'neverShowNoteEditInfo': { excluded: 'Marks that a guide or notice was shown' },
	'showPushNotificationDialog': { excluded: 'Marks that a guide or notice was shown' },
	'hataWhatsNewShownVersion': { excluded: 'Marks that a guide or notice was shown' },
	'hataNewYearGreeted': { excluded: 'Marks that a guide or notice was shown' },
	'bootTimelineRequest': { excluded: 'Remembers the first timeline request to send early on the next boot' },
	'hataUpdateCelebrate': { excluded: 'Marks that a guide or notice was shown' },
	// 旗鯖fork(2026-12-19): 設定のホームのテーマの統合の案内を小さくしたか
	'themeMoveNoticeFolded': { excluded: 'Marks that a guide or notice was shown' },
	'loginBonusLastShown': { excluded: 'Marks that a guide or notice was shown' },
	'hata_ui_migrated': { excluded: 'Marks that a migration ran' },
	'hata_gap_body_migrated': { excluded: 'Marks that a migration ran' },
	'hata_classic_spacing_migrated': { excluded: 'Marks that a migration ran' },
	'hata_misskeyui_wide_spacing_migrated': { excluded: 'Marks that a migration ran' },
	'hata_weather_default_off_migrated': { excluded: 'Marks that a migration ran' },
	'hata_sidebar_v2_migrated': { excluded: 'Marks that a migration ran' },
	'hata_sidebar_v3_migrated': { excluded: 'Marks that a migration ran' },
	'hata_sidebar_v4_migrated': { excluded: 'Marks that a migration ran' },
	'hata_sidebar_v5_migrated': { excluded: 'Marks that a migration ran' },
	'hata_sidebar_v6_migrated': { excluded: 'Marks that a migration ran' },
	'hata_sidebar_v7_migrated': { excluded: 'Marks that a migration ran' },
	'hata_docs_cleanup_migrated': { excluded: 'Marks that a migration ran' },
	'hata_support_cleanup_migrated': { excluded: 'Marks that a migration ran' },
	'hata_muted_reactions_local_migrated': { excluded: 'Marks that a migration ran' },
	'hata_hask_tiles_v1_migrated': { excluded: 'Marks that a migration ran' },
	'drafts': { excluded: 'Drafts and scratch data' },
	'chatMessageDrafts': { excluded: 'Drafts and scratch data' },
	'scratchpad': { excluded: 'Drafts and scratch data' },
	'hashtags': { excluded: 'Drafts and scratch data' },
	'lastUsed': { excluded: 'Screen state, changed by the screen itself' },
	'hatasabaUiLastTab': { excluded: 'Screen state, changed by the screen itself' },
	'hatasabaLastListId': { excluded: 'Screen state, changed by the screen itself' },
	'hatasabaLastAntennaId': { excluded: 'Screen state, changed by the screen itself' },
	'hataRightWidgetsCollapsed': { excluded: 'Screen state, changed by the screen itself' },
	'hataskeyUi3Tab': { excluded: 'Screen state, changed by the screen itself' },
	'hataskeyUi3PaneTab': { excluded: 'Screen state, changed by the screen itself' },
	'ui_temp': { excluded: 'Screen state, changed by the screen itself' },
	'hataTowerSound': { excluded: 'Changed on the game page itself' }, // 旗鯖fork: つみつみハタキュ
	'hataSpongeRoom': { excluded: 'Changed on the sponge studio page itself' }, // 旗鯖fork: スポンジ工房の背景
	'ui_setup_completed': { excluded: 'Screen state, changed by the screen itself' },
	'hataSideStudio': { excluded: 'Edited in the side studio, which the sideStudio action opens' },
	'hataSideStudioUiS': { excluded: 'Edited in the side studio, which the sideStudio action opens' },
	'debug': { excluded: 'Developer and safe mode flags' },
	'isSafeMode': { excluded: 'Developer and safe mode flags' },
	'hataGlassUi': { excluded: 'Forced on, no control (utility/hatasaba-device-prefs.ts)' },
};

/** 以前からの保存先（store.ts）の、この端末だけの鍵 */
export type DeviceStoreKey = { [K in keyof typeof store.def]: (typeof store.def)[K]['where'] extends 'device' ? K : never }[keyof typeof store.def];

/** by は変える項目の key、excluded は設定画面に出さない理由、pending は移す段階 */
export type StoreKeyOwner = { by: string } | { excluded: string } | { pending: 3 | 4 };

/** store.ts の端末の鍵を、どの項目で変えるか。store.ts に鍵を足すと、型の確認と試しで分かる */
export const storeKeyOwners: Readonly<Record<DeviceStoreKey, StoreKeyOwner>> = {
	// 新しい画面の項目が変える物（③の各作業で足す項目の key）
	'realtimeMode': { by: 'realtime' },
	'searchEngine': { by: 'searchEngine' },
	'searchEngineUrl': { by: 'searchUrl' },
	'searchEngineUrlQuery': { by: 'searchQuery' },
	'enablePreferencesAutoCloudBackup': { by: 'autoBackup' },
	'tips': { by: 'tips' },
	'menuDisplay': { by: 'menuDisplay' },
	'additionalUnicodeEmojiIndexes': { by: 'emojiDict' },

	'darkMode': { by: 'darkMode' },

	// 設定画面に出さない物
	'showPreferencesAutoCloudBackupSuggestion': { excluded: 'Marks that a guide or notice was shown' },
	'recentlyUsedEmojis': { excluded: 'History, not a setting' },
	'recentlyUsedUsers': { excluded: 'History, not a setting' },
	'postFormWithHashtags': { excluded: 'Post form state, changed in the post form' },
	'postFormHashtags': { excluded: 'Post form state, changed in the post form' },
	'accountTokens': { excluded: 'Signed-in accounts, not a setting' },
	'accountInfos': { excluded: 'Signed-in accounts, not a setting' },
	'showMenuButtonInNavbar': { excluded: 'No control in the product (read by the old mobile footer)' },
	'showHomeButtonInNavbar': { excluded: 'No control in the product (read by the old mobile footer)' },
	'showExploreButtonInNavbar': { excluded: 'No control in the product (read by the old mobile footer)' },
	'showSearchButtonInNavbar': { excluded: 'No control in the product (read by the old mobile footer)' },
	'showNotificationButtonInNavbar': { excluded: 'No control in the product (read by the old mobile footer)' },
	'showChatButtonInNavbar': { excluded: 'No control in the product (read by the old mobile footer)' },
	'showWidgetButtonInNavbar': { excluded: 'Nothing reads it' },
	'showPostButtonInNavbar': { excluded: 'Nothing reads it' },

	// 以前の形。同じ名前の値が prefer にあり、こちらは読まれない
	'fontSize': { excluded: 'Moved to preferences, nothing reads it' },
	'filesGridLayoutInUserPage': { excluded: 'Moved to preferences, nothing reads it' },
	'allMediaNoteCollapse': { excluded: 'Moved to preferences, nothing reads it' },
	'showSubNoteFooterButton': { excluded: 'Moved to preferences, nothing reads it' },
	'showGapBodyOfTheNote': { excluded: 'Moved to preferences, nothing reads it' },
	'showReplyButtonInNoteFooter': { excluded: 'Moved to preferences, nothing reads it' },
	'showRenoteButtonInNoteFooter': { excluded: 'Moved to preferences, nothing reads it' },
	'showLikeButtonInNoteFooter': { excluded: 'Moved to preferences, nothing reads it' },
	'showDoReactionButtonInNoteFooter': { excluded: 'Moved to preferences, nothing reads it' },
	'showQuoteButtonInNoteFooter': { excluded: 'Moved to preferences, nothing reads it' },
	'showMoreButtonInNoteFooter': { excluded: 'Moved to preferences, nothing reads it' },
	'selectReaction': { excluded: 'Moved to preferences, nothing reads it' },
	'showReplyInNotification': { excluded: 'Moved to preferences, nothing reads it' },
	'renoteQuoteButtonSeparation': { excluded: 'Moved to preferences, nothing reads it' },
	'renoteVisibilitySelection': { excluded: 'Moved to preferences, nothing reads it' },
	'forceRenoteVisibilitySelection': { excluded: 'Moved to preferences, nothing reads it' },
	'showFixedPostFormInReplies': { excluded: 'Moved to preferences, nothing reads it' },
	'showNoAltTextWarning': { excluded: 'Moved to preferences, nothing reads it' },
	'alwaysShowCw': { excluded: 'Moved to preferences, nothing reads it' },
	'hideAvatarsInNote': { excluded: 'Moved to preferences, nothing reads it' },
	'enableAbsoluteTime': { excluded: 'Moved to preferences, nothing reads it' },
	'enableMarkByDate': { excluded: 'Moved to preferences, nothing reads it' },
	'showReplyTargetNote': { excluded: 'Moved to preferences, nothing reads it' },
	'showReplyTargetNoteInSemiTransparent': { excluded: 'Moved to preferences, nothing reads it' },
	'nsfwOpenBehavior': { excluded: 'Moved to preferences, nothing reads it' },
	'showPreview': { excluded: 'Moved to preferences, nothing reads it' },
	'showProfilePreview': { excluded: 'Moved to preferences, nothing reads it' },
	'externalNavigationWarning': { excluded: 'Moved to preferences, nothing reads it' },
	'trustedDomains': { excluded: 'Moved to preferences, nothing reads it' },
	'showingAnimatedImages': { excluded: 'Moved to preferences, nothing reads it' },
	'removeModalBgColorForBlur': { excluded: 'Moved to preferences, nothing reads it' },
	'smoothTransitionAnimations': { excluded: 'Moved to preferences, nothing reads it' },
	'autoLoadMoreReplies': { excluded: 'Moved to preferences, nothing reads it' },
	'autoLoadMoreConversation': { excluded: 'Moved to preferences, nothing reads it' },
	'welcomeBackToast': { excluded: 'Moved to preferences, nothing reads it' },
	'disableNyaize': { excluded: 'Moved to preferences, nothing reads it' },
	'requireRefreshBehavior': { excluded: 'Moved to preferences, nothing reads it' },
	'newNoteReceivedNotificationBehavior': { excluded: 'Moved to preferences, nothing reads it' },
	'bannerDisplay': { excluded: 'Moved to preferences, nothing reads it' },
	'enableHomeTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'enableLocalTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'enableSocialTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'enableGlobalTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'enableMediaTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'enableBubbleTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'enableListTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'enableAntennaTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'enableChannelTimeline': { excluded: 'Moved to preferences, nothing reads it' },
	'useEnterToSend': { excluded: 'Moved to preferences, nothing reads it' },
	'postFormVisibilityHotkey': { excluded: 'Moved to preferences, nothing reads it' },
	'showRenoteConfirmPopup': { excluded: 'Moved to preferences, nothing reads it' },
	'expandOnNoteClick': { excluded: 'Moved to preferences, nothing reads it' },
	'expandOnNoteClickBehavior': { excluded: 'Moved to preferences, nothing reads it' },
	'displayHeaderNavBarWhenScroll': { excluded: 'Moved to preferences, nothing reads it' },
	'mobileHeaderChange': { excluded: 'Moved to preferences, nothing reads it' },
	'enableWidgetsArea': { excluded: 'Moved to preferences, nothing reads it' },
	'enableLongPressOpenAccountMenu': { excluded: 'Moved to preferences, nothing reads it' },
};
