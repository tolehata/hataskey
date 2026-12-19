/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { prefObject } from '../object-store.js';
import { local, pizzax } from '../server-stores.js';
import { pref, prefPair } from '../stores.js';
import { withCaution } from '../caution.js';
import { once, panel, setting, words } from './define.js';
import type { SettingDef, SettingRunContext, SettingStore } from '../types.js';
import { lang, langs } from '@@/js/config.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { miLocalStorage } from '@/local-storage.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';

// 「動作とアクセシビリティ」の項目。ページの中の並びと絵は pages/system.ts

const copy = i18n.ts._hata._settingsHub._system;
const names = copy._items;
const aliases = copy._aliases;
const reason = copy._reason;

type AnimImages = 'always' | 'interaction' | 'inactive' | 'never';

/** 再生しないは、disable だけを書く（見せ方の選択は残す） */
const animImagesStore: SettingStore<AnimImages> = prefPair(
	['disableShowingAnimatedImages', 'showingAnimatedImages'],
	v => v.disableShowingAnimatedImages ? 'never' : v.showingAnimatedImages,
	(value): { disableShowingAnimatedImages: boolean; showingAnimatedImages?: Exclude<AnimImages, 'never'> } => value === 'never'
		? { disableShowingAnimatedImages: true }
		: { disableShowingAnimatedImages: false, showingAnimatedImages: value },
);

/** 動く画像の注意。ページの注意書きの枠と、確認の両方に出す */
export const animImagesCaution = [i18n.ts.photosensitiveSeizuresWarning, i18n.ts.disableShowingAnimatedImages_caption];

// #region 動き
const motion: SettingDef[] = [
	setting({
		key: 'animation', page: 'system/motion', label: names.animation, kind: 'switch',
		store: pref('animation'), after: ['reload'],
		aliases: words(aliases.animation, 'animation motion reduce transition'),
		invertedAliases: words(copy._inverted.animation),
	}),
	setting({
		key: 'animMfm', page: 'system/motion', label: i18n.ts.enableAnimatedMfm, kind: 'switch',
		store: pref('animatedMfm'), after: ['reload'],
		// 動きは、高度な MFC を表示しているときだけ描く
		enabled: () => prefer.r.advancedMfm.value === true,
		reason: () => prefer.r.advancedMfm.value === true ? null : reason.advancedMfmOff,
		aliases: words(aliases.animMfm, 'animated mfm mfc'),
	}),
	setting<AnimImages>({
		key: 'animImages', page: 'system/motion', label: names.animImages, kind: 'segment', origin: 'cherrypick',
		store: animImagesStore, after: ['reload'],
		// 以前の設定画面の注意（光敏感性発作）。再生しない設定から、再生する設定に変えるときに出す
		...withCaution<AnimImages>(names.animImages, animImagesCaution, value => value !== 'never' && animImagesStore.get() === 'never'),
		prefNames: { disableShowingAnimatedImages: i18n.ts.disableShowingAnimatedImages, showingAnimatedImages: names.animImages },
		options: [
			{ value: 'always', label: copy._animImages.always },
			{ value: 'interaction', label: copy._animImages.interaction },
			{ value: 'inactive', label: copy._animImages.inactive },
			{ value: 'never', label: copy._animImages.never },
		],
		aliases: words(aliases.animImages, 'animated image gif play'),
	}),
];
// #endregion

// #region 操作
const control: SettingDef[] = [
	setting({
		// Hataskey UI と UI S は、この端末だけの値（ui-each の tabSwipe）。ほかの UI の値は、共通の設定
		key: 'swipe', page: 'system/control', label: i18n.ts.enableHorizontalSwipe, kind: 'switch',
		store: pref('enableHorizontalSwipe'), after: ['reload'], uis: ['c', 'v', 'misskey'],
		aliases: words(aliases.swipe, 'swipe horizontal tab'),
	}),
	setting({
		key: 'pull', page: 'system/control', label: i18n.ts._settings.enablePullToRefresh, kind: 'switch',
		store: pref('enablePullToRefresh'), after: ['reload'],
		aliases: words(aliases.pull, 'pull refresh'),
	}),
	setting({
		key: 'keepOn', page: 'system/control', label: i18n.ts.keepScreenOn, kind: 'switch',
		store: pref('keepScreenOn'), after: ['reload'],
		// 画面を保つ機能が無いブラウザ（安全でない接続など）では、何も起きない
		enabled: () => 'wakeLock' in navigator,
		reason: () => 'wakeLock' in navigator ? null : reason.noWakeLock,
		aliases: words(aliases.keepOn, 'keep screen on wake lock'),
	}),
	setting({
		key: 'haptic', page: 'system/control', label: names.haptic, kind: 'switch',
		store: pref('experimental.enableHapticFeedback'),
		aliases: words(aliases.haptic, 'haptic feedback vibration'),
	}),
	setting({
		key: 'selectable', page: 'system/control', label: i18n.ts._settings.makeEveryTextElementsSelectable, kind: 'switch',
		store: pref('makeEveryTextElementsSelectable'), after: ['reload'],
		aliases: words(aliases.selectable, 'select text'),
	}),
	setting({
		key: 'followConfirm', page: 'system/control', label: i18n.ts.alwaysConfirmFollow, kind: 'switch',
		store: pref('alwaysConfirmFollow'),
		aliases: words(aliases.follow, 'follow confirm'),
	}),
	setting({
		key: 'followReplies', page: 'system/control', label: i18n.ts.withRepliesByDefaultForNewlyFollowed, kind: 'switch',
		store: pref('defaultFollowWithReplies'),
		aliases: words(aliases.follow, 'follow replies default'),
	}),
	setting({
		key: 'contextMenu', page: 'system/control', label: names.contextMenu, kind: 'select',
		store: pref('contextMenu'),
		options: [
			{ value: 'app', label: i18n.ts._contextMenu.app },
			{ value: 'appWithShift', label: i18n.ts._contextMenu.appWithShift },
			{ value: 'native', label: i18n.ts._contextMenu.native },
		],
		aliases: words(aliases.contextMenu, 'context menu right click'),
	}),
	setting({
		key: 'menuStyle', page: 'system/control', label: i18n.ts.menuStyle, kind: 'select',
		store: pref('menuStyle'),
		options: [
			{ value: 'auto', label: i18n.ts.auto },
			{ value: 'popup', label: i18n.ts.popup },
			{ value: 'drawer', label: i18n.ts.drawer },
		],
		aliases: words(aliases.menuStyle, 'menu style drawer popup'),
	}),
];
// #endregion

// #region 通信と動作の軽さ
const dataSaver = prefObject('dataSaver');
const savers = i18n.ts._dataSaver;
const perf = 'system/perf';

/** データの節約の 1 つ。オンで、その物を読み込まない。dataSaver の鍵は、メニューのために dsMedia だけが持つ */
function saver(field: 'media' | 'avatar' | 'urlPreviewThumbnail' | 'disableUrlPreview' | 'code', carriesKey: boolean): SettingStore<boolean> {
	const store = dataSaver.field(field, false);
	return carriesKey ? { ...store, prefKeys: ['dataSaver'] } : store;
}

const savingStores = {
	dsMedia: saver('media', true),
	dsAvatar: saver('avatar', false),
	dsUrl: saver('disableUrlPreview', false),
	dsThumb: saver('urlPreviewThumbnail', false),
	dsCode: saver('code', false),
};

/** URL プレビューが使えるサーバーのときだけ出る。使えないサーバーでは、読み込まない設定の意味が無い */
const urlPreviewSupported = (): boolean => instance.enableUrlPreview === true;

/** 5 つの節約を、まとめて切り替える。「元に戻す」で、押す前に戻る */
async function chooseAll({ anchor, changer }: SettingRunContext = {}): Promise<void> {
	if (changer == null) return;
	const apply = async (value: boolean) => {
		const entries = Object.keys(savingStores).map(key => [settingOf(key), value] as const);
		await changer.changeAll(entries, { label: names.dsAll, message: value ? copy._dsAll.doneOn : copy._dsAll.doneOff });
	};
	await os.popupMenu([
		{ icon: 'ti ti-antenna-bars-3', text: copy._dsAll.on, action: () => { void apply(true); } },
		{ icon: 'ti ti-antenna-bars-5', text: copy._dsAll.off, action: () => { void apply(false); } },
	], anchor);
}

const perfDefs: SettingDef[] = [
	setting({
		key: 'realtime', page: perf, label: i18n.ts.realtimeMode, kind: 'switch',
		store: pizzax('realtimeMode'), after: ['reload'],
		aliases: words(aliases.realtime, 'realtime mode streaming'),
	}),
	setting<number>({
		key: 'poll', page: perf, label: i18n.ts._settings.contentsUpdateFrequency, kind: 'range',
		store: pref('pollingInterval'), after: ['reload'],
		range: { min: 1, max: 3, step: 1, format: value => value === 1 ? i18n.ts.low : value === 2 ? i18n.ts.middle : i18n.ts.high },
		aliases: words(aliases.realtime, 'polling interval frequency'),
	}),
	setting({
		key: 'dsMedia', page: perf, label: savers._media.title, kind: 'switch',
		store: savingStores.dsMedia, after: ['reload'],
		aliases: words(aliases.dataSaver, 'data saver media image video'),
	}),
	setting({
		key: 'dsAvatar', page: perf, label: savers._avatar.title, kind: 'switch',
		store: savingStores.dsAvatar, after: ['reload'],
		aliases: words(aliases.dataSaver, 'data saver avatar animation'),
	}),
	setting({
		key: 'dsUrl', page: perf, label: savers._disableUrlPreview.title, kind: 'switch',
		store: savingStores.dsUrl, after: ['reload'], when: urlPreviewSupported,
		aliases: words(aliases.dataSaver, 'data saver url preview link'),
	}),
	setting({
		key: 'dsThumb', page: perf, label: savers._urlPreviewThumbnail.title, kind: 'switch',
		store: savingStores.dsThumb, after: ['reload'], when: urlPreviewSupported,
		// リンクを読み込まないなら、サムネイルも読み込まない
		enabled: () => !savingStores.dsUrl.get(),
		reason: () => savingStores.dsUrl.get() ? reason.urlPreviewOff : null,
		aliases: words(aliases.dataSaver, 'data saver url preview thumbnail'),
	}),
	setting({
		key: 'dsCode', page: perf, label: savers._code.title, kind: 'switch',
		store: savingStores.dsCode, after: ['reload'],
		aliases: words(aliases.dataSaver, 'data saver code highlight'),
	}),
	setting({
		key: 'dsAll', page: perf, label: names.dsAll, kind: 'action', store: null, resettable: false,
		aliases: words(aliases.dataSaver, 'data saver all toggle'),
		run: once(chooseAll),
	}),
	setting({
		key: 'hqPlaceholder', page: perf, label: i18n.ts._settings.enableHighQualityImagePlaceholders, kind: 'switch',
		store: pref('enableHighQualityImagePlaceholders'), after: ['reload'],
		aliases: words(aliases.hqPlaceholder, 'high quality image placeholder'),
	}),
	setting({
		key: 'stickyIcons', page: perf, label: i18n.ts._settings.useStickyIcons, kind: 'switch',
		store: pref('useStickyIcons'), after: ['reload'],
		aliases: words(aliases.stickyIcons, 'sticky icons scroll'),
	}),
	setting<number>({
		key: 'pageCache', page: perf, label: i18n.ts.numberOfPageCache, kind: 'range',
		store: pref('numberOfPageCache'),
		range: { min: 1, max: 10, step: 1 },
		aliases: words(aliases.pageCache, 'page cache'),
	}),
];
// #endregion

// #region 言語と地域
/** 選んだことがなければ、ブラウザの言語から決まった今の言語 */
const langStore: SettingStore<string> = (() => {
	const store = local<string>({
		read: () => miLocalStorage.getItem('lang') ?? lang,
		write: value => miLocalStorage.setItem('lang', value),
		initial: '',
	});
	return { ...store, initial: () => lang, reset: () => store.set(lang) };
})();

/** Hataskey が直接そろえている 4 言語を先に並べ、ほかは見出しの下に並べる */
const PINNED_LANGS = ['ja-JP', 'en-US', 'zh-CN', 'zh-TW'];

function langOptions(): { value: string; label: string; group?: string }[] {
	// 試しで config を代役にしたとき、langs が無い場合は空にする
	let all: readonly (readonly string[])[] = [];
	try {
		all = langs;
	} catch {
		all = [];
	}
	const pinned = PINNED_LANGS.flatMap(code => all.filter(([value]) => value === code));
	const others = all.filter(([code]) => !PINNED_LANGS.includes(code));
	return [
		...pinned.map(([value, label]) => ({ value, label })),
		...others.map(([value, label]) => ({ value, label, group: copy._lang.others })),
	];
}

const langDefs: SettingDef[] = [
	setting<string>({
		key: 'lang', page: 'system/lang', label: names.lang, kind: 'select',
		store: langStore, after: ['reload'],
		// 29 言語の名前は、読み込まれてから作る
		get options() { return langOptions(); },
		aliases: words(aliases.lang, 'language locale'),
	}),
	setting({
		key: 'region', page: 'system/lang', label: i18n.ts.hemisphere, kind: 'segment',
		store: pref('hemisphere'), after: ['reload'],
		options: [{ value: 'N', label: i18n.ts._hemisphere.N }, { value: 'S', label: i18n.ts._hemisphere.S }],
		aliases: words(aliases.region, 'hemisphere region season'),
	}),
	setting({
		key: 'ads', page: 'system/lang', label: i18n.ts.forceShowAds, kind: 'switch',
		store: pref('forceShowAds'),
		// 広告を隠せるロールの人にだけ、効く
		when: () => $i?.policies.canHideAds === true,
		aliases: words(aliases.ads, 'ads advertisement'),
	}),
];
// #endregion

// #region CherryPick
const cp = 'system/cp';

/** 空の欄は、null でなく空の字で保存する */
function textStore(store: SettingStore<string>): SettingStore<string> {
	return { ...store, set: value => store.set(value ?? '') };
}

const SEARCH_ENGINES = [
	{ value: 'google', label: 'Google' },
	{ value: 'bing', label: 'Bing' },
	{ value: 'yahoo', label: 'Yahoo' },
	{ value: 'baidu', label: 'Baidu' },
	{ value: 'naver', label: 'NAVER' },
	{ value: 'daum', label: 'Daum' },
	{ value: 'duckduckgo', label: 'DuckDuckGo' },
];

const cpDefs: SettingDef[] = [
	setting({
		key: 'extWarn', page: cp, label: i18n.ts._externalNavigationWarning.enableExternalNavigationWarning, kind: 'switch', origin: 'cherrypick',
		store: pref('externalNavigationWarning'),
		aliases: words(aliases.extWarn, 'external link warning'),
	}),
	setting<string[]>({
		key: 'trusted', page: cp, label: i18n.ts._externalNavigationWarning.trustedDomainList, kind: 'nav', origin: 'cherrypick',
		store: pref('trustedDomains'),
		panel: panel(() => import('@/pages/settings-hub/panels/TrustedDomainsPanel.vue')),
		aliases: words(aliases.trusted, 'trusted domain whitelist'),
	}),
	setting({
		key: 'disconnected', page: cp, label: i18n.ts.whenServerDisconnected, kind: 'select', origin: 'cherrypick',
		store: pref('serverDisconnectedBehavior'),
		options: [
			{ value: 'reload', label: i18n.ts._serverDisconnectedBehavior.reload },
			{ value: 'dialog', label: i18n.ts._serverDisconnectedBehavior.dialog },
			{ value: 'quiet', label: i18n.ts._serverDisconnectedBehavior.quiet },
			{ value: 'none', label: i18n.ts._serverDisconnectedBehavior.none },
		],
		aliases: words(aliases.disconnected, 'disconnected connection lost'),
	}),
	setting<string>({
		key: 'searchEngine', page: cp, label: i18n.ts._searchSite.title, kind: 'select', origin: 'cherrypick',
		store: pizzax('searchEngine'),
		options: [...SEARCH_ENGINES, { value: 'other', label: i18n.ts.other }],
		aliases: words(aliases.searchEngine, 'search engine'),
	}),
	setting<string>({
		key: 'searchUrl', page: cp, label: i18n.ts._searchSite.otherSearchEngine, kind: 'text', origin: 'cherrypick',
		store: textStore(pizzax('searchEngineUrl')),
		aliases: words(aliases.searchEngine, 'search engine url'),
	}),
	setting<string>({
		key: 'searchQuery', page: cp, label: i18n.ts._searchSite.query, kind: 'text', origin: 'cherrypick',
		store: textStore(pizzax('searchEngineUrlQuery')),
		aliases: words(aliases.searchEngine, 'search engine query parameter'),
	}),
];
// #endregion

export const systemDefs: readonly SettingDef[] = [...motion, ...control, ...perfDefs, ...langDefs, ...cpDefs];

const systemByKey = new Map(systemDefs.map(def => [def.key, def]));

function settingOf(key: string): SettingDef {
	return systemByKey.get(key)!;
}
