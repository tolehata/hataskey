/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { currentUiId } from '../current-ui.js';
import { account, local, pizzax } from '../server-stores.js';
import { prefSync } from '../pref-sync.js';
import { themeMisskeyLocked, themeSource } from '../theme-source.js';
import type { ThemeSource } from '../theme-source.js';
import { staged } from '../staged.js';
import { pref, prefNot, prefPair } from '../stores.js';
import { applyTextLook, saveFontSize } from '../text-look.js';
import { withCaution } from '../caution.js';
import { helpOf, panel, setting, words } from './define.js';
import type { PrefKey, SettingDef, SettingStore } from '../types.js';
import type { DefaultValues } from '@/preferences/manager.js';
import type { HataFontId } from '@/scripts/hata-font-manager.js';
import type { Theme } from '@/theme.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { prefer } from '@/preferences.js';
import { DEFAULT_HATA_FONT_ID, resolveHataFontId } from '@/scripts/hata-font-manager.js';
import { activeBambuSky } from '@/theme/bambu-theme.js';
import { BAMBU_GLASS_THEMES } from '@/utility/bambu-glass.js';
import { federationAvatarShapeUpdate } from '@/utility/federation-avatar-shape.js';
import { isDeviceDarkmode } from '@/utility/is-device-darkmode.js';
import { commitSchemeTheme } from '@/theme/theme-entry.js';
import { themeMoved } from '@/theme/theme-moved.js';

// 「外観」の項目。ページの中の並びと絵は pages/look.ts

const copy = i18n.ts._hata._settingsHub._look;
const names = copy._items;
const options = copy._options;
const aliases = copy._aliases;
const custom = i18n.ts._hata._customSettings;

// #region テーマ
const themeCopy = i18n.ts._hata._settingsHub._theme;

export type DarkModeChoice = 'light' | 'dark' | 'auto';

const deviceSync = pref('syncDeviceDarkMode');
const darkModeOn = pizzax('darkMode');

/** 明るさ。「自動」は以前の「デバイスのダークモードと同期する」 */
const darkMode: SettingStore<DarkModeChoice> = {
	get: () => deviceSync.get() ? 'auto' : darkModeOn.get() ? 'dark' : 'light',
	set: async value => {
		await deviceSync.set(value === 'auto');
		await darkModeOn.set(value === 'auto' ? isDeviceDarkmode() : value === 'dark');
	},
	reset: () => darkMode.set(darkMode.initial()),
	initial: () => 'auto',
	snapshot: () => {
		const restores = [deviceSync.snapshot(), darkModeOn.snapshot()];
		return async () => {
			for (const restore of restores) await restore();
		};
	},
	prefKeys: deviceSync.prefKeys,
};

/** ライト・ダークで使うテーマ。選ぶのは、引き継いだかどうかで変換する入口（theme-entry.ts）を通す */
function schemeTheme(scheme: 'light' | 'dark'): SettingStore<Theme | null> {
	const key = scheme === 'light' ? 'lightTheme' : 'darkTheme';
	const self: SettingStore<Theme | null> = {
		get: () => prefer.r[key].value,
		set: async theme => { commitSchemeTheme(scheme, theme); },
		reset: () => self.set(null),
		initial: () => null,
		snapshot: () => {
			const before = prefer.s[key];
			return async () => { prefer.commit(key, before); };
		},
		prefKeys: [key],
	};
	return self;
}

const themeSourceStore = local<ThemeSource>({
	read: () => themeSource.value,
	write: value => { themeSource.value = value; },
	initial: 'hataskey',
});

const themeSync = prefSync('themes');

const theme: SettingDef[] = [
	setting({
		// 引き継いだら出さない。開いている間に引き継ぎ終わっても、完了の画面は閉じない（pages/settings-hub/index.vue）
		key: 'themeMove', page: 'look/theme', label: themeCopy._move.label, kind: 'nav', store: null, origin: 'hataskey',
		when: () => !themeMoved.value,
		aliases: words(themeCopy._move.aliases, 'theme move migrate convert'),
		panel: panel(() => import('@/pages/settings-hub/panels/ThemeMovePanel.vue')),
	}),
	setting<DarkModeChoice>({
		key: 'darkMode', page: 'look/theme', label: themeCopy.darkMode, kind: 'segment',
		store: darkMode,
		options: [{ value: 'light', label: i18n.ts.light }, { value: 'dark', label: i18n.ts.dark }, { value: 'auto', label: i18n.ts.auto }],
		// 簡易トグルでは、ダークとライトを切り替える
		quick: { on: 'dark', off: 'light' },
		aliases: words(themeCopy._aliases.darkMode, i18n.ts.syncDeviceDarkMode, 'dark mode light brightness'),
	}),
	setting({
		key: 'glassTheme', page: 'look/theme', label: i18n.ts._bambuGlass.name, kind: 'segment', origin: 'hataskey', uis: ['simple'],
		store: pref('simpleUi.glassTheme'),
		get options() {
			return BAMBU_GLASS_THEMES.map(value => ({ value, label: value === 'off' && activeBambuSky('off') ? i18n.ts.auto : i18n.ts._bambuGlass[value] }));
		},
		aliases: words(aliases.glass, i18n.ts._bambuGlass.hint, 'glass bamboo bambu'),
	}),
	setting<ThemeSource>({
		// どの一覧を見るかのタブ。保存しない
		key: 'themeSource', page: 'look/theme', label: themeCopy.source, kind: 'custom', origin: 'hataskey', resettable: false,
		store: themeSourceStore,
		aliases: words(themeCopy._aliases.source, 'theme type source'),
	}),
	setting<Theme | null>({
		key: 'themeLight', page: 'look/theme', label: themeCopy.lightList, kind: 'custom',
		store: schemeTheme('light'),
		when: () => !themeMisskeyLocked.value,
		aliases: words(themeCopy._aliases.light, i18n.ts.themeForLightMode, 'light theme'),
	}),
	setting<Theme | null>({
		key: 'themeDark', page: 'look/theme', label: themeCopy.darkList, kind: 'custom',
		store: schemeTheme('dark'),
		when: () => !themeMisskeyLocked.value,
		aliases: words(themeCopy._aliases.dark, i18n.ts.themeForDarkMode, 'dark theme'),
	}),
	setting<boolean>({
		// Hataskey のテーマは変換しないので、ほかのタブでだけ出す
		key: 'themeFix', page: 'look/theme', label: themeCopy.readableFix, kind: 'switch', origin: 'hataskey',
		store: pref('themeReadableFix'),
		when: () => themeSource.value !== 'hataskey' && !themeMisskeyLocked.value,
		aliases: words(themeCopy._aliases.readableFix, 'contrast readable'),
	}),
	setting({
		// 以前の作成ツール（/theme-editor）は道筋だけ残し、ここからは新しいカスタマイズを開く
		key: 'themeMake', page: 'look/theme', label: themeCopy.make, kind: 'nav', store: null, resettable: false,
		aliases: words(themeCopy._aliases.make, i18n.ts._theme.make, 'theme editor make customize'),
		panel: panel(() => import('@/pages/settings-hub/panels/ThemeMakePanel.vue')),
	}),
	setting({
		key: 'themeInstall', page: 'look/theme', label: themeCopy.install, kind: 'nav', store: null,
		aliases: words(themeCopy._aliases.install, i18n.ts._theme.install, 'theme install code'),
		panel: panel(() => import('@/pages/settings-hub/panels/ThemeInstallPanel.vue')),
	}),
	setting({
		// 消すのはパネルの中で 1 つずつ。初期値に戻す（すべて消す）は出さない
		key: 'themeManage', page: 'look/theme', label: themeCopy.manage, kind: 'nav', resettable: false,
		store: pref('themes'),
		aliases: words(themeCopy._aliases.manage, i18n.ts._theme.manage, 'theme manage'),
		panel: panel(() => import('@/pages/settings-hub/panels/ThemeManagePanel.vue')),
	}),
	setting({
		key: 'themeExplore', page: 'look/theme', label: themeCopy.explore, kind: 'action', store: null, resettable: false,
		aliases: words(themeCopy._aliases.explore, i18n.ts._theme.explore, 'theme explore find'),
		run: async () => { window.open('https://assets.misskey.io/theme/list', '_blank', 'noopener,noreferrer'); },
	}),
	setting<boolean>({
		key: 'themeSync', page: 'look/theme', label: themeCopy.sync, kind: 'switch', resettable: false,
		...themeSync,
		aliases: words(themeCopy._aliases.sync, i18n.ts.syncBetweenDevices, 'sync devices theme'),
	}),
];
// #endregion

// #region 文字とアイコン
/** フォントの「システム」は、端末だけの値（以前の「システムのデフォルトのフォントを使う」）と、フォントの選択の 2 か所にある */
const systemFont = local<boolean>({
	read: () => !!miLocalStorage.getItem('useSystemFont'),
	write: on => on ? miLocalStorage.setItem('useSystemFont', 't') : miLocalStorage.removeItem('useSystemFont'),
	initial: false,
});
const fontId = pref('hataFont.id');

export function hasCustomFont(): boolean {
	return prefer.r['hataFont.customUrl'].value !== '' && prefer.r['hataFont.customFontConsent'].value;
}

const font: SettingStore<HataFontId> = {
	get: () => {
		const id = resolveHataFontId(fontId.get());
		// 使えないアップロードしたフォントは、既定のフォントで表示される（hata-font-manager.ts）
		const shown = id === 'custom' && !hasCustomFont() ? DEFAULT_HATA_FONT_ID : id;
		return shown === DEFAULT_HATA_FONT_ID && systemFont.get() ? 'system' : shown;
	},
	set: async id => {
		await Promise.all([fontId.set(id), systemFont.set(id === 'system')]);
	},
	reset: () => font.set(font.initial()),
	initial: () => DEFAULT_HATA_FONT_ID,
	snapshot: () => {
		const restores = [fontId.snapshot(), systemFont.snapshot()];
		return async () => {
			await Promise.all(restores.map(restore => restore()));
		};
	},
	prefKeys: fontId.prefKeys,
};

export type AvatarShape = { on: boolean; square: boolean };

const shapeOn = account('setFederationAvatarShape', false);
const shapeSquare = account('isSquareAvatars', false);

const avatarShape: SettingStore<AvatarShape> = {
	get: () => ({ on: shapeOn.get() === true, square: shapeSquare.get() === true }),
	// 送るのは「反映」（staged.ts）だけ
	set: async () => { throw new Error('The avatar shape is sent only when the staged changes are applied'); },
	reset: async () => {},
	initial: () => avatarShape.get(),
	snapshot: () => async () => {},
	prefKeys: [],
};

function canFederateShape(): boolean {
	return $i?.policies?.canSetFederationAvatarShape === true;
}

const avatarShapeFederation = setting<AvatarShape>({
	key: 'avatarShapeFederation', page: 'look/cp', label: names.avatarShapeFederation, kind: 'custom', origin: 'cherrypick', resettable: false,
	store: avatarShape,
	when: canFederateShape,
	federated: {
		patch: ({ on, square }) => federationAvatarShapeUpdate({ allowed: canFederateShape(), enabled: on, square, current: $i ?? {} }) ?? {},
	},
	// 起動のとき（boot/main-boot.ts）は、この値がオンの間だけ、形の違いを送る
	applied: ({ on }) => {
		Promise.resolve(prefer.commit('setFederationAvatarShape', on)).catch(err => console.error(err));
	},
	aliases: words(aliases.avatarShapeFederation, i18n.ts.setFederationAvatarShape, 'avatar shape square federation'),
});

/** ほかのサーバーにも反映していれば、形の変更も一緒に「反映」を待つ。元の形に戻せば、待っている物から外れる */
function stageShape(square: boolean): void {
	if (canFederateShape() && (staged.valueOf(avatarShapeFederation) as AvatarShape).on) staged.stage(avatarShapeFederation, { on: true, square });
}

const text: SettingDef[] = [
	setting<number>({
		key: 'fontSize', page: 'look/text', label: names.fontSize, kind: 'range', origin: 'cherrypick',
		store: pref('fontSize'), range: { min: 1, max: 19, step: 1, format: size => `${size + 6}px` },
		applied: size => {
			saveFontSize(size);
			applyTextLook();
		},
		aliases: words(aliases.fontSize, i18n.ts.fontSize, 'font size'),
	}),
	setting<HataFontId>({
		key: 'font', page: 'look/text', label: names.font, kind: 'segment', origin: 'hataskey',
		store: font,
		options: [
			{ value: 'line-seed-jp', label: custom._font.presetLineSeedJp },
			{ value: 'zen-kaku-antique', label: custom._font.presetZenKaku },
			{ value: 'm-plus-1p', label: custom._font.presetMPlus },
			{ value: 'dotgothic16', label: custom._font.presetDotGothic },
			{ value: 'train-one', label: custom._font.presetTrainOne },
			{ value: 'ibm-plex-sans-jp', label: custom._font.presetIbmPlex },
			{ value: 'system', label: custom._font.systemFont },
			{ value: 'custom', label: custom._font.customFont },
		],
		locked: id => id === 'custom' && !hasCustomFont() ? copy._state.notAdded : null,
		applied: applyTextLook,
		aliases: words(aliases.font, custom._font.uiFontSelection, i18n.ts.useSystemFont, 'font typeface'),
	}),
	setting({
		key: 'fontUpload', page: 'look/text', label: names.fontUpload, kind: 'nav', origin: 'hataskey',
		store: prefPair(
			['hataFont.customUrl', 'hataFont.customName'],
			v => ({ url: v['hataFont.customUrl'], name: v['hataFont.customName'] }),
			({ url, name }) => ({ 'hataFont.customUrl': url, 'hataFont.customName': name }),
		),
		prefNames: { 'hataFont.customUrl': custom._font.customFont, 'hataFont.customName': i18n.ts.name },
		aliases: words(aliases.fontUpload, custom._font.uploadFont, 'custom font upload'),
		panel: panel(() => import('@/pages/settings-hub/panels/FontPanel.vue')),
	}),
	setting<boolean>({
		key: 'boldFont', page: 'look/text', label: i18n.ts.useBoldFont, kind: 'switch',
		store: local({
			read: () => !!miLocalStorage.getItem('useBoldFont'),
			write: on => on ? miLocalStorage.setItem('useBoldFont', 'true') : miLocalStorage.removeItem('useBoldFont'),
			initial: false,
		}),
		applied: applyTextLook,
		aliases: words(aliases.boldFont, 'bold font'),
	}),
	setting<boolean>({
		key: 'squareAvatars', page: 'look/text', label: i18n.ts.squareAvatars, kind: 'switch',
		store: pref('squareAvatars'), after: ['reload'], applied: stageShape,
		aliases: words(aliases.squareAvatars, 'square avatar icon'),
	}),
	setting({
		key: 'avatarDeco', page: 'look/text', label: names.avatarDeco, kind: 'switch',
		store: pref('showAvatarDecorations'), after: ['reload'],
		aliases: words(aliases.avatarDeco, i18n.ts.showAvatarDecorations, 'avatar decoration'),
	}),
	setting({
		key: 'emojiStyle', page: 'look/text', label: i18n.ts.emojiStyle, kind: 'segment',
		store: pref('emojiStyle'),
		options: [
			{ value: 'twemoji', label: 'Twemoji' },
			{ value: 'fluentEmoji', label: 'Fluent Emoji' },
			{ value: 'native', label: options.nativeEmoji },
		],
		aliases: words(aliases.emojiStyle, i18n.ts.native, 'emoji style'),
	}),
	setting<string>({
		// 以前の画面と同じ部品を板に入れる。注意とセーフモードの案内を出し、保存したら再読み込みを聞く（pages/settings/custom-css.vue）
		key: 'customCss', page: 'look/text', label: i18n.ts.customCss, kind: 'nav',
		store: local({ read: () => miLocalStorage.getItem('customCss') ?? '', write: css => miLocalStorage.setItem('customCss', css), initial: '' }),
		after: ['reload'],
		aliases: words(i18n.ts.customCss, 'custom css style stylesheet'),
		panel: panel(() => import('@/pages/settings-hub/panels/CustomCssPanel.vue')),
	}),
];
// #endregion

// #region ぼかしと演出
const effect: SettingDef[] = [
	setting({
		key: 'glass', page: 'look/effect', label: names.glass, kind: 'switch', origin: 'hataskey', uis: ['simple'],
		help: helpOf('glass'),
		store: pref('simpleUi.glassEffect'),
		aliases: words(aliases.glass, custom._visual.enableGlassEffect, 'glass'),
	}),
	setting({
		key: 'glassOpacity', page: 'look/effect', label: names.glassOpacity, kind: 'range', origin: 'hataskey',
		store: pref('simpleUi.glassUiCardOpacity'), range: { min: 0, max: 100, step: 1, format: value => `${value}%` },
		aliases: words(aliases.glass, custom._ui.glassOpacity, 'glass opacity'),
	}),
	setting({
		key: 'sGlass', page: 'look/effect', label: names.sGlass, kind: 'segment', origin: 'hataskey', uis: ['s'],
		store: pref('hataskeyUi3GlassDensity'),
		options: [{ value: 'light', label: options.light }, { value: 'dense', label: options.dense }],
		aliases: words(aliases.glass, custom._general.ui3GlassDensity, 'glass density'),
	}),
	setting({
		key: 'blur', page: 'look/effect', label: names.blur, kind: 'switch',
		store: pref('useBlurEffect'),
		aliases: words(aliases.blur, i18n.ts.useBlurEffect, 'blur effect'),
	}),
	setting({
		key: 'blurModal', page: 'look/effect', label: names.blurModal, kind: 'switch',
		store: pref('useBlurEffectForModal'),
		aliases: words(aliases.blur, i18n.ts.useBlurEffectForModal, 'blur modal dialog'),
	}),
	setting({
		key: 'seasonal', page: 'look/effect', label: i18n.ts.seasonalScreenEffect, kind: 'switch',
		store: pref('enableSeasonalScreenEffect'), after: ['reload'],
		aliases: words(aliases.seasonal, 'seasonal effect'),
	}),
];
// #endregion

// #region Hataskey
export type BackgroundPlace = 'tl' | 'deck' | 'side' | 'right' | 'profile';

const BACKGROUND_KEYS = [
	'simpleUi.normalNoBannerBg', 'hataskeyUi3TimelineBackground', 'simpleUi.deckNoBannerBg',
	'hataskeyUi3SideMenuBackground', 'hataskeyUi3RightPaneBackground', 'simpleUi.profileNoBannerBg',
] as const satisfies readonly PrefKey[];
type BackgroundValues = Pick<DefaultValues, typeof BACKGROUND_KEYS[number]>;

/** タイムラインは、UI ごとに別の値を持つ。今の UI の値を見せ、どちらでもない UI では、片方でも表示していればオンにする */
function readBackgrounds(v: BackgroundValues): BackgroundPlace[] {
	const ui = currentUiId();
	const simple = !v['simpleUi.normalNoBannerBg'];
	const s = v.hataskeyUi3TimelineBackground;
	const shown: Record<BackgroundPlace, boolean> = {
		tl: ui === 'simple' ? simple : ui === 's' ? s : simple || s,
		deck: !v['simpleUi.deckNoBannerBg'],
		side: v.hataskeyUi3SideMenuBackground,
		right: v.hataskeyUi3RightPaneBackground,
		profile: !v['simpleUi.profileNoBannerBg'],
	};
	return (Object.keys(shown) as BackgroundPlace[]).filter(place => shown[place]);
}

const backgroundValues: Record<BackgroundPlace, (on: boolean) => Partial<BackgroundValues>> = {
	tl: on => ({ 'simpleUi.normalNoBannerBg': !on, hataskeyUi3TimelineBackground: on }),
	deck: on => ({ 'simpleUi.deckNoBannerBg': !on }),
	side: on => ({ hataskeyUi3SideMenuBackground: on }),
	right: on => ({ hataskeyUi3RightPaneBackground: on }),
	profile: on => ({ 'simpleUi.profileNoBannerBg': !on }),
};

/** 変えた場所だけを書く */
function writeBackgrounds(next: BackgroundPlace[]): Partial<BackgroundValues> {
	const before = readBackgrounds(prefer.s);
	const changed = (Object.keys(backgroundValues) as BackgroundPlace[]).filter(place => before.includes(place) !== next.includes(place));
	return Object.assign({}, ...changed.map(place => backgroundValues[place](next.includes(place))));
}

const editWindow = i18n.ts._hata._hatasabaUi._editWindow;

const hata: SettingDef[] = [
	// 選択肢の値は場所 1 つで、項目の値はその配列
	setting<any>({
		key: 'bgAt', page: 'look/hata', label: names.bgAt, kind: 'chips', origin: 'hataskey',
		store: prefPair(BACKGROUND_KEYS, readBackgrounds, writeBackgrounds),
		options: [
			{ value: 'tl', label: i18n.ts.timeline },
			{ value: 'deck', label: i18n.ts.deck },
			{ value: 'side', label: i18n.ts.menu },
			{ value: 'right', label: i18n.ts.widgets },
			{ value: 'profile', label: i18n.ts.profile },
		] satisfies { value: BackgroundPlace; label: string }[],
		prefNames: {
			'simpleUi.normalNoBannerBg': `Hataskey UI: ${editWindow.disableTimelineHeaderBlur}`,
			hataskeyUi3TimelineBackground: `Hataskey UI S: ${custom._general.ui3TimelineBackground}`,
			'simpleUi.deckNoBannerBg': custom._visual.disableDeckBannerBlur,
			hataskeyUi3SideMenuBackground: `Hataskey UI S: ${custom._general.ui3SideMenuBackground}`,
			hataskeyUi3RightPaneBackground: `Hataskey UI S: ${custom._general.ui3RightPaneBackground}`,
			'simpleUi.profileNoBannerBg': editWindow.disableProfileHeaderBlur,
		},
		aliases: words(aliases.bgAt, editWindow.disableTimelineHeaderBlur, editWindow.disableProfileHeaderBlur, custom._visual.disableDeckBannerBlur, custom._general.ui3TimelineBackground, custom._general.ui3SideMenuBackground, custom._general.ui3RightPaneBackground, 'background banner wallpaper'),
	}),
	setting({
		key: 'weatherFx', page: 'look/hata', label: custom._other.weatherEffects, kind: 'switch', origin: 'hataskey',
		store: pref('weatherEffect.enabled'),
		// 光過敏への配慮。以前の設定画面の注意を削らず、オンにする前にも出す
		...withCaution(custom._other.enableWeatherEffects, [custom._other.weatherEffectsCaption, custom._other.safetyNote]),
		aliases: words(aliases.weatherFx, custom._other.enableWeatherEffects, 'weather effect'),
	}),
	setting({
		key: 'weatherFxLen', page: 'look/hata', label: names.weatherFxLen, kind: 'segment', origin: 'hataskey',
		store: pref('weatherEffect.duration'),
		options: [{ value: 'long', label: options.long }, { value: 'short', label: options.short }],
		aliases: words(aliases.weatherFx, custom._other.effectDuration, 'weather effect duration'),
	}),
	setting({
		key: 'hatakyuIcon', page: 'look/hata', label: names.hatakyuIcon, kind: 'switch', origin: 'hataskey',
		store: pref('hataBranding.useHatakyu'),
		aliases: words(aliases.hatakyuIcon, custom._ui.useHatakyu, 'hatakyu icon'),
	}),
	setting({
		key: 'widgetBorder', page: 'look/hata', label: names.widgetBorder, kind: 'switch', origin: 'hataskey', uis: ['simple', 'misskey'],
		store: pref('simpleUi.widgetBorder'),
		aliases: [custom._visual.widgetBorder, 'widget border'],
	}),
];
// #endregion

// #region CherryPick
const cp: SettingDef[] = [
	setting({
		key: 'scrollHeader', page: 'look/cp', label: names.scrollHeader, kind: 'segment', origin: 'cherrypick',
		store: pref('displayHeaderNavBarWhenScroll'),
		options: [
			{ value: 'all', label: i18n.ts.none },
			{ value: 'hideHeaderOnly', label: options.header },
			{ value: 'hideHeaderFloatBtn', label: options.headerAndButton },
			{ value: 'hideFloatBtnOnly', label: options.button },
			{ value: 'hideFloatBtnNavBar', label: options.buttonAndBar },
			{ value: 'hide', label: options.everything },
		],
		aliases: words(aliases.scrollHeader, i18n.ts._cherrypick.displayHeaderNavBarWhenScroll, 'scroll header navigation'),
	}),
	setting({
		key: 'modalDim', page: 'look/cp', label: names.modalDim, kind: 'switch', origin: 'cherrypick',
		store: prefNot('removeModalBgColorForBlur'),
		// 背景の色を付けないのは、ぼかしている間だけ（MkModal.vue）
		when: () => prefer.r.useBlurEffect.value && prefer.r.useBlurEffectForModal.value,
		aliases: [i18n.ts.removeModalBgColorForBlur, 'modal dialog background color'],
	}),
	setting({
		key: 'mobileHeader', page: 'look/cp', label: names.mobileHeader, kind: 'switch', origin: 'cherrypick',
		store: pref('mobileHeaderChange'), after: ['reload'],
		aliases: words(aliases.mobileHeader, i18n.ts._cherrypick.mobileHeaderChange, 'mobile header'),
	}),
	setting({
		key: 'bannerDisplay', page: 'look/cp', label: names.bannerDisplay, kind: 'select', origin: 'cherrypick', uis: ['misskey'],
		store: pref('bannerDisplay'),
		options: (['all', 'topBottom', 'top', 'bottom', 'bg', 'hide'] as const).map(value => ({ value, label: i18n.ts._bannerDisplay[value] })),
		aliases: words(aliases.bannerDisplay, 'banner'),
	}),
	avatarShapeFederation,
];
// #endregion

export const lookDefs: readonly SettingDef[] = [...theme, ...text, ...effect, ...hata, ...cp];
