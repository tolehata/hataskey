/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { lookDefs } from '../defs/look.js';
import type { SettingArt, SettingCategory, SettingPage } from '../catalog.js';
import { char2fluentEmojiFilePath, char2twemojiFilePath } from '@@/js/emoji-base.js';
import { resetThemeSource } from '../theme-source.js';
import SetAvatarShape from '@/components/settings-hub/SetAvatarShape.vue';
import SetThemeList from '@/components/settings-hub/SetThemeList.vue';
import SetThemeMoveCard from '@/components/settings-hub/SetThemeMoveCard.vue';
import SetThemeSource from '@/components/settings-hub/SetThemeSource.vue';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { SYSTEM_HATA_FONT_STACK } from '@/scripts/hata-font-manager.js';
import { listedThemes } from '@/theme/theme-entry.js';

// 「外観」のページの並び。項目の中身は defs/look.ts

const copy = i18n.ts._hata._settingsHub._look;
const names = copy._pages;
const groups = copy._groups;
const short = copy._short;
const custom = i18n.ts._hata._customSettings;

function fontName(): string {
	return (lookDefs.find(def => def.key === 'fontUpload')!.store!.get() as { name: string }).name;
}

const EMOJI = '\u{1F600}';

const themeCopy = i18n.ts._hata._settingsHub._theme;

const theme: SettingPage = {
	path: 'look/theme', label: themeCopy.page, icon: 'ti ti-palette', scene: 'timeline',
	// 開くたびに、今のテーマの種類のタブから見せる
	onShown: async () => { resetThemeSource(); },
	groups: [{
		rows: [{ as: 'custom', key: 'themeMove', component: SetThemeMoveCard, icon: 'ti ti-arrow-right' }],
	}, {
		rows: [{
			as: 'pictures', key: 'darkMode', art: { light: { icon: 'ti ti-sun' }, dark: { icon: 'ti ti-moon' }, auto: { icon: 'ti ti-wand' } },
		}],
	}, {
		rows: [{
			as: 'pictures', key: 'glassTheme', hint: i18n.ts._bambuGlass.hint,
			art: { off: { icon: 'ti ti-circle-off' }, morning: { icon: 'ti ti-sun' }, dusk: { icon: 'ti ti-sunset' }, night: { icon: 'ti ti-moon' } },
		}],
	}, {
		rows: [{
			as: 'custom', key: 'themeSource', component: SetThemeSource, icon: 'ti ti-palette',
		}, {
			as: 'two', rows: [
				{ as: 'custom', key: 'themeLight', component: SetThemeList, icon: 'ti ti-sun', label: i18n.ts.light },
				{ as: 'custom', key: 'themeDark', component: SetThemeList, icon: 'ti ti-moon', label: i18n.ts.dark },
			],
		}, {
			as: 'tiles', items: [{ key: 'themeFix', icon: 'ti ti-contrast' }],
		}],
	}, {
		rows: [{
			as: 'links', items: [
				{ key: 'themeMake', icon: 'ti ti-brush' },
				{ key: 'themeInstall', icon: 'ti ti-file-import' },
				{ key: 'themeManage', icon: 'ti ti-folder', value: () => i18n.tsx._hata._settingsHub._search.count({ n: String(listedThemes(prefer.r.themes.value).length) }) },
				{ key: 'themeExplore', icon: 'ti ti-compass' },
			],
		}, {
			as: 'tiles', items: [{ key: 'themeSync', icon: 'ti ti-refresh' }],
		}],
	}],
};

const text: SettingPage = {
	path: 'look/text', label: names.text, icon: 'ti ti-typography', scene: 'text',
	groups: [{
		rows: [{
			as: 'range', key: 'fontSize', low: { icon: 'ti ti-text-decrease' }, high: { icon: 'ti ti-text-increase' },
		}, {
			// ほかの書体で名前を見せるには、選ぶ前から Google に通信することになる
			as: 'pictures', key: 'font', label: short.font, fonts: { 'line-seed-jp': '\'LINE Seed JP\', sans-serif', system: SYSTEM_HATA_FONT_STACK },
		}, {
			as: 'two', rows: [
				{ as: 'tiles', items: [{ key: 'boldFont', icon: 'ti ti-bold', label: short.boldFont }] },
				{ as: 'links', items: [{ key: 'fontUpload', icon: 'ti ti-upload', label: short.fontUpload, value: fontName }] },
			],
		}],
	}, {
		rows: [{
			as: 'pictures', key: 'emojiStyle', label: i18n.ts.emojis, art: {
				twemoji: { image: char2twemojiFilePath(EMOJI) },
				fluentEmoji: { image: char2fluentEmojiFilePath(EMOJI) },
				native: { text: EMOJI },
			},
		}, {
			as: 'tiles', items: [
				{ key: 'squareAvatars', icon: 'ti ti-square-rounded', label: short.squareAvatars },
				{ key: 'avatarDeco', icon: 'ti ti-flower' },
			],
		}],
	}, {
		rows: [{
			as: 'links', items: [{ key: 'customCss', icon: 'ti ti-code' }],
		}],
	}],
};

const effect: SettingPage = {
	path: 'look/effect', label: names.effect, icon: 'ti ti-blur', scene: 'glass',
	groups: [{
		title: groups.glass,
		rows: [{
			as: 'tiles', items: [{ key: 'glass', icon: 'ti ti-droplet' }],
		}, {
			// ノートの札にも効くので、すりガラス効果がオフでも変えられる
			as: 'range', key: 'glassOpacity', label: short.glassOpacity, low: { icon: 'ti ti-circle-dashed' }, high: { icon: 'ti ti-square' },
		}, {
			as: 'pictures', key: 'sGlass', label: short.sGlass, art: { light: { icon: 'ti ti-droplet' }, dense: { icon: 'ti ti-droplet-filled' } },
		}],
	}, {
		title: groups.blur,
		rows: [{
			as: 'tiles', items: [
				{ key: 'blur', icon: 'ti ti-blur', label: short.blur },
				{ key: 'blurModal', icon: 'ti ti-square', label: short.blurModal },
			],
		}, {
			as: 'note', items: [
				{ key: 'blur', text: i18n.ts.turnOffToImprovePerformance },
				{ key: 'blurModal', text: i18n.ts.turnOffToImprovePerformance },
			],
		}],
	}, {
		title: groups.effect,
		rows: [{ as: 'tiles', items: [{ key: 'seasonal', icon: 'ti ti-flower', label: short.seasonal }] }],
	}],
};

const hata: SettingPage = {
	path: 'look/hata', label: 'Hataskey', app: 'hataskey', icon: 'ti ti-flag', origin: 'hataskey', scene: 'glass',
	groups: [{
		rows: [{
			as: 'chips', key: 'bgAt', icon: 'ti ti-photo', label: short.bgAt, icons: {
				tl: 'ti ti-home',
				deck: 'ti ti-columns-3',
				side: 'ti ti-layout-sidebar',
				right: 'ti ti-layout-sidebar-right',
				profile: 'ti ti-user',
			},
		}],
	}, {
		title: groups.effect,
		rows: [{
			as: 'tiles', items: [{ key: 'weatherFx', icon: 'ti ti-cloud-rain', label: short.weatherFx }],
		}, {
			// 以前の設定画面の注意。説明はいつも、単語・あいさつ・安全の注意はオンの間に出す（以前と同じ）
			as: 'caution', lines: [custom._other.weatherEffectsCaption],
		}, {
			as: 'reveal', when: 'weatherFx', rows: [
				{ as: 'pictures', key: 'weatherFxLen', label: short.weatherFxLen },
				{ as: 'caution', lines: [custom._other.weatherWordNote, custom._other.greetingNote, custom._other.safetyNote] },
			],
		}],
	}, {
		rows: [{
			as: 'tiles', items: [
				{ key: 'hatakyuIcon', icon: 'ti ti-ghost', label: short.hatakyuIcon },
				{ key: 'widgetBorder', icon: 'ti ti-border-all', label: short.widgetBorder },
			],
		}],
	}],
};

type Rect = Extract<SettingArt, { rects: unknown }>['rects'][number];

/** スクロールしている間のスマホの画面。隠れる物は破線にする */
function scrollArt(header: boolean, button: boolean, bar: boolean): SettingArt {
	const tone = (hidden: boolean) => hidden ? 'dashed' : 'accent';
	const bars: Rect[] = bar ? [[6, 35, 60, 6, 'dashed']] : [];
	return { rects: [
		[1, 1, 70, 44, 'panel', 6],
		[6, 5, 60, 7, tone(header)],
		[56, bar ? 22 : 30, 9, 9, tone(button), 5],
		...bars,
	] };
}

const cp: SettingPage = {
	path: 'look/cp', label: 'CherryPick', icon: 'ti ti-cherry', origin: 'cherrypick', scene: 'scroll',
	groups: [{
		rows: [{
			as: 'pictures', key: 'scrollHeader', label: short.scrollHeader, art: {
				all: scrollArt(false, false, false),
				hideHeaderOnly: scrollArt(true, false, false),
				hideHeaderFloatBtn: scrollArt(true, true, false),
				hideFloatBtnOnly: scrollArt(false, true, false),
				hideFloatBtnNavBar: scrollArt(false, true, true),
				hide: scrollArt(true, true, true),
			},
		}],
	}, {
		rows: [{
			as: 'tiles', items: [
				{ key: 'modalDim', icon: 'ti ti-shadow', label: short.modalDim },
				{ key: 'mobileHeader', icon: 'ti ti-device-mobile', label: short.mobileHeader },
			],
		}, {
			as: 'select', key: 'bannerDisplay', icon: 'ti ti-photo', label: short.bannerDisplay,
		}, {
			as: 'custom', key: 'avatarShapeFederation', component: SetAvatarShape, icon: 'ti ti-square-rounded',
		}],
	}],
};

export const lookCategory: SettingCategory = {
	id: 'look', label: copy.title, icon: 'ti ti-palette', hue: 345,
	pages: [theme, text, effect, hata, cp],
};
