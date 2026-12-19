/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineAsyncComponent, ref } from 'vue';
import { currentUiId, uiName } from '../current-ui.js';
import { prefSync } from '../pref-sync.js';
import { isSame } from '../same.js';
import { local, pizzax } from '../server-stores.js';
import { pref } from '../stores.js';
import { uiC, vInvisible, vPref, vQuality, vRings, vSavedQuality, vTimeHour, vTimeMode } from '../v-store.js';
import { once, panel, setting, words } from './define.js';
import { postDefs } from './post.js';
import type { Ref } from 'vue';
import type { VRings } from '../v-store.js';
import type { SettingDef, UiId } from '../types.js';
import type { VPrefs, VSavedQuality } from '@/ui/virtual/world-types.js';
import { HK3_COMPOSER_SHORTCUT_NONE, HK3_COMPOSER_SHORTCUT_OPTIONS, hk3ComposerToolLabel } from '@/components/hataskey3/hk3-composer-tools.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { liveV } from '@/ui/virtual/data/live.js';
import { selectFile } from '@/utility/drive.js';
import { deckIgnoreWidth, hataskeyUiSDisplaySize, hk3DeckMode, hk3Live, setDeckIgnoreWidth, setHataskeyUiSDisplaySize, setHk3DeckMode, setHk3Live, setTabSwipeEnabled, tabSwipeEnabled } from '@/utility/hatasaba-device-prefs.js';

// 「UI ごとの設定」の項目。ページの中の並びと絵は pages/ui.ts。
// どれも「設定する UI」で選んだときに出す（SettingGroup の ui）ので、uis は付けない

const page = 'ui/each';
const copy = i18n.ts._hata._settingsHub._ui;
const names = copy._items;
const times = copy._options;
const aliases = copy._aliases;
const general = i18n.ts._hata._customSettings._general;
const simpleUi = i18n.ts._hata._hatasabaUi._simple;
const menuV = i18n.ts._hata._uiV.menu;

export function percent(value: number): string {
	return `${Math.round(value * 100)}%`;
}

/** 21.5 → 21:30 */
function hhmm(hour: number): string {
	const minutes = Math.round(hour * 60) % (24 * 60);
	return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** その UI の項目を、まとめて初期値に戻す。確認に出す件数は、実際に変わる数 */
function resetOf(key: string, ui: UiId, defs: readonly SettingDef[]): SettingDef {
	const changed = () => defs.filter(({ store, resettable }) => store != null && resettable !== false && !isSame(store.get(), store.initial()));
	return setting({
		key, page, label: i18n.tsx._hata._settingsHub._ui._items.resetUi({ ui: uiName(ui) }), kind: 'action', origin: 'hataskey', resettable: false,
		store: null,
		enabled: () => changed().length > 0,
		run: once(async ({ changer }) => {
			const targets = changed();
			if (targets.length === 0) return;
			const { canceled } = await os.confirm({
				type: 'warning',
				text: i18n.tsx._hata._settingsHub._ui._reset.confirm({ n: String(targets.length) }),
				okText: i18n.ts.resetToDefaultValue,
			});
			if (!canceled) await changer?.resetAll(targets);
		}),
		aliases: words(aliases.reset, 'reset default'),
	});
}

// #region Hataskey UI
/** 窓の幅。初めて読まれてから、変わるのを追う（ui/simple.vue と同じく resize で） */
let windowWidth: Ref<number> | null = null;

export function widthOfWindow(): number {
	if (windowWidth == null) {
		const width = ref(window.innerWidth);
		window.addEventListener('resize', () => { width.value = window.innerWidth; }, { passive: true });
		windowWidth = width;
	}
	return windowWidth.value;
}

/** チュートリアルは、出ているデッキの上を指して進む。デッキを出す幅は ui/simple.vue の DESKTOP_THRESHOLD */
function isDeckShown(): boolean {
	return currentUiId() === 'simple' && prefer.r['simpleUi.deckMode'].value && (deckIgnoreWidth.value || widthOfWindow() >= 1100);
}

const simple: SettingDef[] = [
	setting({
		key: 'deckForce', page, label: names.deckForce, kind: 'switch', origin: 'hataskey',
		store: local({ read: () => deckIgnoreWidth.value, write: setDeckIgnoreWidth, initial: false }),
		aliases: words(aliases.deckForce, 'deck width'),
	}),
	setting({
		key: 'deckSimple', page, label: names.deckSimple, kind: 'switch', origin: 'hataskey',
		store: pref('simpleUi.disableBubbleInHatasabaDeck'),
		aliases: words(aliases.deckSimple, 'deck note bubble'),
	}),
	setting({
		key: 'hdLock', page, label: names.hdLock, kind: 'switch', origin: 'hataskey',
		store: pref('simpleUi.deckLocked'),
		aliases: words(aliases.hdLock, 'deck column lock'),
	}),
	setting({
		key: 'hdBar', page, label: names.hdBar, kind: 'segment', origin: 'hataskey',
		store: pref('simpleUi.deckToolbarPos'),
		options: [
			{ value: 'top', label: i18n.ts.top },
			{ value: 'right', label: i18n.ts.right },
			{ value: 'bottom', label: i18n.ts.bottom },
		],
		aliases: ['deck toolbar position'],
	}),
	setting({
		key: 'topMenu', page, label: names.topMenu, kind: 'switch', origin: 'hataskey',
		store: pref('simpleUi.topNavMode'),
		aliases: words(aliases.topMenu, 'top menu'),
	}),
	setting({
		key: 'tabSwipe', page, label: names.tabSwipe, kind: 'switch', origin: 'hataskey',
		store: local({ read: () => tabSwipeEnabled.value, write: setTabSwipeEnabled, initial: true }),
		aliases: ['swipe tab'],
	}),
	setting({
		key: 'pageHeader', page, label: names.pageHeader, kind: 'switch', origin: 'hataskey',
		store: pref('simpleUi.showPageHeader'),
		aliases: ['page header'],
	}),
	setting({
		key: 'deckTutorial', page, label: names.deckTutorial, kind: 'action', origin: 'hataskey', resettable: false,
		store: null,
		enabled: isDeckShown,
		run: async () => {
			const { dispose } = os.popup(defineAsyncComponent(() => import('@/ui/_common_/HatasabaDeckTutorial.vue')), {}, { closed: () => dispose() });
		},
		aliases: ['deck tutorial guide'],
	}),
];
// #endregion

// #region Hataskey UI S
const shortcuts = [pref('hataskeyUi3ComposerShortcut1'), pref('hataskeyUi3ComposerShortcut2')] as const;

/** ショートカットの 2 つに、同じ機能は置けない（同じなら、2 つ目が空きになる） */
function shortcut(index: 0 | 1): SettingDef {
	const other = shortcuts[1 - index];
	return setting<string>({
		key: `sShort${index + 1}`, page, label: i18n.tsx._hata._settingsHub._ui._items.sShort({ n: String(index + 1) }), kind: 'select', origin: 'hataskey',
		store: shortcuts[index],
		options: HK3_COMPOSER_SHORTCUT_OPTIONS.map(value => ({ value, label: value === HK3_COMPOSER_SHORTCUT_NONE ? general.ui3ComposerShortcutNone : hk3ComposerToolLabel(value) })),
		locked: value => value !== HK3_COMPOSER_SHORTCUT_NONE && value === other.get() ? i18n.ts.inUse : null,
		aliases: ['composer shortcut'],
	});
}

const s: SettingDef[] = [
	setting({
		key: 'sSize', page, label: i18n.ts._hata._hataskeyUi3._displaySize.title, kind: 'segment', origin: 'hataskey',
		store: local({ read: () => hataskeyUiSDisplaySize.value, write: setHataskeyUiSDisplaySize, initial: 'standard' }),
		options: [
			{ value: 'standard', label: copy._options.standard },
			{ value: 'small', label: i18n.ts._hata._hataskeyUi3._displaySize.small },
		],
		aliases: ['display size compact'],
	}),
	setting({
		key: 'sMode', page, label: names.sMode, kind: 'segment', origin: 'hataskey',
		store: local({ read: () => hk3DeckMode.value, write: setHk3DeckMode, initial: false }),
		options: [{ value: false, label: simpleUi.standardView }, { value: true, label: simpleUi.deckView }],
		aliases: ['deck mode view'],
	}),
	setting({
		key: 'sLive', page, label: names.sLive, kind: 'switch', origin: 'hataskey',
		store: local({ read: () => hk3Live.value, write: setHk3Live, initial: false }),
		aliases: words(aliases.sLive, 'live realtime'),
	}),
	setting({
		key: 'sEmojiPos', page, label: names.sEmojiPos, kind: 'segment', origin: 'hataskey',
		store: pref('hataskeyUi3ComposerEmojiPosition'),
		options: [
			{ value: 'afterShortcuts', label: general.ui3ComposerEmojiAfterShortcuts },
			{ value: 'beforeVisibility', label: general.ui3ComposerEmojiBeforeVisibility },
		],
		aliases: ['composer emoji button'],
	}),
	shortcut(0),
	shortcut(1),
];
// #endregion

// #region Hataskey UI C
const c: SettingDef[] = [
	setting({
		key: 'cProgress', page, label: names.cProgress, kind: 'switch', origin: 'hataskey',
		store: uiC('showProgress'),
		aliases: ['progress loading'],
	}),
	setting({
		key: 'cExample', page, label: i18n.ts._hata._uiC.showExamples, kind: 'switch', origin: 'hataskey',
		store: uiC('showExamples'),
		aliases: ['example prompt'],
	}),
	setting({
		// 画面全体のアニメーション（system の animation）がオフなら、これがオンでも動かない
		key: 'cMotion', page, label: i18n.ts._hata._uiC.motion, kind: 'switch', origin: 'hataskey',
		store: uiC('motion'),
		aliases: ['animation motion'],
	}),
];
// #endregion

// #region Hataskey UI V
const timelines = i18n.ts._hata._uiV.fire.timelines;

const v: SettingDef[] = [
	setting<VPrefs['time']['mode']>({
		key: 'vTime', page, label: names.vTime, kind: 'segment', origin: 'hataskey',
		store: vTimeMode,
		options: [
			{ value: 'clock', label: times.timeNow },
			{ value: 'cycle', label: times.timeCycle },
			{ value: 'fixed', label: times.timeFixed },
		],
		aliases: words(aliases.scenery, 'time of day'),
	}),
	setting<number>({
		key: 'vHour', page, label: names.vHour, kind: 'range', origin: 'hataskey',
		store: vTimeHour,
		range: { min: 0, max: 23.75, step: 0.25, format: hhmm },
		aliases: ['fixed time hour'],
	}),
	setting<VPrefs['weather']>({
		key: 'vWeather', page, label: menuV.weather, kind: 'segment', origin: 'hataskey',
		store: vPref('weather'),
		options: [
			{ value: null, label: i18n.ts.auto },
			{ value: 'clear', label: menuV.weatherClear },
			{ value: 'rainLight', label: menuV.weatherRain },
			{ value: 'snow', label: menuV.weatherSnow },
			{ value: 'sakura', label: menuV.weatherSakura },
			{ value: 'leaves', label: menuV.weatherLeaves },
		],
		aliases: words(aliases.scenery, 'weather'),
	}),
	setting<VPrefs['olive']>({
		key: 'vOlive', page, label: menuV.olive, kind: 'segment', origin: 'hataskey',
		store: vPref('olive'),
		options: [{ value: 'auto', label: i18n.ts.auto }, { value: 'off', label: i18n.ts.none }],
		aliases: words(aliases.scenery, 'olive tree ornament'),
	}),
	setting<VPrefs['capsuleTimeline']>({
		key: 'vSource', page, label: names.vSource, kind: 'segment', origin: 'hataskey',
		store: vPref('capsuleTimeline'),
		options: (['home', 'local', 'social', 'global'] as const).map(value => ({ value, label: timelines[value] })),
		aliases: ['bonfire timeline capsule'],
	}),
	setting({
		key: 'vMascot', page, label: names.vMascot, kind: 'switch', origin: 'hataskey',
		store: vPref('hatakyu'),
		aliases: ['hatakyu mascot'],
	}),
	setting({
		key: 'vFloat', page, label: names.vFloat, kind: 'switch', origin: 'hataskey',
		store: vPref('floating'),
		aliases: ['floating notification'],
	}),
	setting({
		key: 'vInvisible', page, label: names.vInvisible, kind: 'switch', origin: 'hataskey', resettable: false,
		store: vInvisible,
		when: () => liveV.value != null,
		aliases: words(aliases.invisible, 'hidden presence'),
	}),
	setting({
		key: 'vSound', page, label: names.vSound, kind: 'switch', origin: 'hataskey',
		store: vPref('sound'),
		aliases: words(aliases.sound, 'ambient sound'),
	}),
	setting({
		key: 'vVol', page, label: names.vVol, kind: 'range', origin: 'hataskey',
		store: vPref('volume'),
		range: { min: 0, max: 1, step: 0.05, format: percent },
		aliases: words(aliases.sound, 'ambient volume'),
	}),
	setting({
		key: 'vQuality', page, label: menuV.quality, kind: 'segment', origin: 'hataskey',
		store: vQuality,
		options: [
			{ value: 'auto', label: menuV.tierAuto },
			{ value: 'low', label: menuV.tierLow },
			{ value: 'medium', label: menuV.tierMedium },
			{ value: 'high', label: menuV.tierHigh },
		],
		aliases: words(aliases.quality, 'quality graphics performance'),
	}),
	setting<VSavedQuality | null>({
		key: 'vDetail', page, label: names.vDetail, kind: 'nav', origin: 'hataskey',
		store: vSavedQuality,
		aliases: words(aliases.quality, menuV.resolution, menuV.fpsCap, 'quality detail fps resolution'),
		panel: panel(() => import('@/pages/settings-hub/panels/VQualityPanel.vue')),
	}),
	setting<VRings>({
		key: 'vRing', page, label: names.vRing, kind: 'nav', origin: 'hataskey',
		store: vRings,
		aliases: words(aliases.ring, 'ring page order'),
		panel: panel(() => import('@/pages/settings-hub/panels/VRingPanel.vue')),
	}),
];
// #endregion

// #region Misskey UI
const wallpaper = pref('deck.wallpaper');
const profilesSync = prefSync('deck.profiles');

const wallpaperDef: SettingDef = setting({
	key: 'dkWall', page, label: names.dkWall, kind: 'action', after: ['reload'],
	store: wallpaper,
	run: async ({ anchor, changer } = {}) => {
		const choose = async () => {
			const file = await selectFile({ anchorElement: anchor ?? null, multiple: false });
			await changer?.change(wallpaperDef, file.url);
		};
		if (wallpaper.get() == null) {
			await choose();
			return;
		}
		await os.popupMenu([
			{ icon: 'ti ti-photo', text: i18n.ts.setWallpaper, action: () => { void choose(); } },
			{ icon: 'ti ti-trash', text: i18n.ts.removeWallpaper, danger: true, action: () => { void changer?.change(wallpaperDef, null); } },
		], anchor);
	},
	aliases: words(aliases.deckLook, i18n.ts.wallpaper, 'deck wallpaper background'),
});

const misskey: SettingDef[] = [
	setting({
		key: 'menuDisplay', page, label: names.menuDisplay, kind: 'segment',
		store: pizzax('menuDisplay'),
		options: [{ value: 'sideFull', label: i18n.ts._menuDisplay.sideFull }, { value: 'sideIcon', label: i18n.ts._menuDisplay.sideIcon }],
		aliases: [i18n.ts.navbar, 'side menu display icon'],
	}),
	setting({
		key: 'navbarSub', page, label: i18n.ts._settings.showNavbarSubButtons, kind: 'switch',
		store: pref('showNavbarSubButtons'),
		aliases: ['navbar sub buttons'],
	}),
	setting({
		key: 'titlebar', page, label: i18n.ts.showTitlebar, kind: 'switch',
		store: pref('showTitlebar'),
		aliases: ['title bar'],
	}),
	setting({
		key: 'statusbar', page, label: i18n.ts.statusbar, kind: 'nav',
		store: pref('statusbars'),
		aliases: ['RSS', i18n.ts.federation, 'status bar'],
		panel: panel(() => import('@/pages/settings-hub/panels/StatusbarPanel.vue')),
	}),
	wallpaperDef,
	setting({
		key: 'dkAlign', page, label: i18n.ts._deck.columnAlign, kind: 'segment',
		store: pref('deck.columnAlign'),
		options: [{ value: 'left', label: i18n.ts.left }, { value: 'center', label: i18n.ts.center }],
		aliases: words(aliases.deckLook, 'deck column align'),
	}),
	setting({
		key: 'dkNav', page, label: i18n.ts._deck.navbarPosition, kind: 'segment',
		store: pref('deck.navbarPosition'),
		options: [
			{ value: 'left', label: i18n.ts.left },
			{ value: 'top', label: i18n.ts.top },
			{ value: 'bottom', label: i18n.ts.bottom },
		],
		aliases: ['deck navbar position'],
	}),
	setting({
		key: 'dkMenu', page, label: i18n.ts._deck.deckMenuPosition, kind: 'segment',
		store: pref('deck.menuPosition'),
		options: [{ value: 'right', label: i18n.ts.right }, { value: 'bottom', label: i18n.ts.bottom }],
		aliases: ['deck menu position'],
	}),
	setting({
		key: 'dkGap', page, label: i18n.ts._deck.columnGap, kind: 'range',
		store: pref('deck.columnGap'),
		range: { min: 3, max: 100, step: 1, format: value => `${value}px` },
		aliases: words(aliases.deckLook, 'deck column gap'),
	}),
	setting({
		// メインカラムは、開くときの値で並べる
		key: 'dkMain', page, label: i18n.ts._deck.alwaysShowMainColumn, kind: 'switch', after: ['reload'],
		store: pref('deck.alwaysShowMainColumn'),
		aliases: ['deck main column'],
	}),
	setting({
		key: 'dkWindow', page, label: names.dkWindow, kind: 'switch',
		store: pref('deck.navWindow'),
		aliases: [i18n.ts.defaultNavigationBehaviour, i18n.ts.openInWindow, 'deck window link'],
	}),
	setting({
		key: 'dkSimple', page, label: i18n.ts._deck.useSimpleUiForNonRootPages, kind: 'switch', after: ['reload'],
		store: pref('deck.useSimpleUiForNonRootPages'),
		aliases: ['deck simple ui zen'],
	}),
	setting<boolean>({
		key: 'dkSync', page, label: names.dkSync, kind: 'switch', resettable: false,
		...profilesSync,
		aliases: [i18n.ts._deck.enableSyncBetweenDevicesForProfiles, 'deck profile sync devices'],
	}),
];
// #endregion

export const uiEachDefs: readonly SettingDef[] = [
	...simple, resetOf('hReset', 'simple', simple),
	// 投稿フォームの位置（sFormPos）は「投稿」にも添えるので defs/post.ts にあるが、UI S の項目として一緒に戻す
	// スワイプでタブを切り替える（tabSwipe）は Hataskey UI と共通の、この端末の値。UI S の組にも出す
	...s, resetOf('sReset', 's', [...s, simple.find(d => d.key === 'tabSwipe')!, postDefs.find(d => d.key === 'sFormPos')!]),
	...c, ...v, ...misskey,
];
