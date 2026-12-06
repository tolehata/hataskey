<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<section ref="settingsEl" :class="$style.settings">
	<!-- 旗鯖fork(統合 2026-11-18): Hatask の設定（旧ポップアップ）もこの画面の「Hatask」の節にまとめた。 -->
	<header :class="$style.header"><h1>{{ settingsCopy.title }}</h1></header>
	<p v-if="!ready" :class="$style.status">{{ settingsCopy.loadingSettings }}</p>
	<p v-if="error" :class="$style.error" role="alert">{{ settingsCopy.couldNotLoadSave }}<button type="button" @click="emit('retry')">{{ settingsCopy.retry }}</button></p>
	<section v-if="matches(...HATAGOES_HOME_THEME_SEARCH_TERMS)" :class="[$style.panel, $style.themePanel]" :aria-label="settingsCopy.theme">
		<!-- 旗鯖fork: 新デザインの20テーマ（registry の look）。旧「ホーム専用テーマ」と Hatask の旧テーマはこれに置き換えた（旧テーマのコードは段階7で撤去） -->
		<div :class="$style.panelHeader"><div><h2>{{ settingsCopy.theme }}</h2></div><i class="ti ti-palette" aria-hidden="true"></i></div>
		<!-- 旗鯖fork(2026-11-19 利用者の指示): テーマは20種あって縦に長いので、設定の画面には今のテーマの1行だけ。押すと選ぶための窓が開く -->
		<button type="button" :class="$style.themeRow" aria-haspopup="dialog" :aria-expanded="themeModalOpen" :disabled="!lookReady" data-theme-open @click="themeModalOpen = true">
			<span :class="$style.themeSwatch" :style="themeSwatchStyle" aria-hidden="true"></span>
			<span :class="$style.themeName"><b>{{ hataLookLocalName(look) }}</b><small v-if="hataLookShowsLocalName(look)">{{ HATA_LOOK_NAMES[look].en }}</small></span>
			<span :class="$style.themeChange">{{ settingsCopy.change }}<i class="ti ti-chevron-right" aria-hidden="true"></i></span>
		</button>
		<!-- 旗鯖fork(2026-11-20 利用者の指摘): スマホも下からのシートにせず、真ん中の窓にする（シートだと下のナビと重なって見づらく、下寄りに見えた） -->
		<HatagoesDialog :open="themeModalOpen" preferType="dialog" @close="themeModalOpen = false">
			<section :class="$style.themeModal" class="hg-new-home" :style="themeModalStyle" :aria-label="settingsCopy.chooseTheme" data-theme-modal>
				<header :class="$style.themeModalHead"><h2>{{ settingsCopy.chooseTheme }}</h2><button type="button" :aria-label="settingsCopy.close" @click="themeModalOpen = false"><i class="ti ti-x" aria-hidden="true"></i></button></header>
				<HataLookPicker :class="$style.lookPicker" :modelValue="look" compact :label="settingsCopy.newDesignTheme" :disabled="!lookReady || lookSaving" @update:modelValue="emit('saveLook', $event)"/>
			</section>
		</HatagoesDialog>
	</section>
	<div :class="$style.searchBox"><i class="ti ti-search" aria-hidden="true"></i><label for="hatagoes-settings-search">{{ settingsCopy.searchSettings }}</label><input id="hatagoes-settings-search" v-model="search" type="search" :placeholder="settingsCopy.searchSettingAppName"/></div>
	<section v-if="searchHits.length" :aria-label="settingsCopy.settingsSearchResults" :class="$style.panel"><h2>{{ settingsCopy.settingsEachApp }}</h2><div :class="$style.rows"><button v-for="hit in searchHits" :key="`${hit.app}:${hit.section}`" type="button" :class="$style.navRow" @click="openAppSetting(hit.app, hit.section)"><span><HataAppLogo :app="hit.app" :size="16" :monochrome="monochrome"/> <HataAppWordmark :app="hit.app" :onDark="monochrome"/> › {{ hit.label }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></button></div></section>
	<p v-if="!hasResults" :class="$style.status">{{ settingsCopy.noMatchingSettings }}</p>
	<TransitionGroup name="hg-setting" tag="div" :class="$style.sections">
		<section v-if="appPins && matches('Appピン', 'アプリピン', 'お気に入り', 'hatask app', 'hataskey app', '＋メニュー')" key="app-pins" :class="$style.panel"><div :class="$style.panelHeader"><div><h2>{{ settingsCopy.plusMenuTitle }}</h2><p>{{ settingsCopy.plusMenuDescription }}</p></div><i class="ti ti-apps" aria-hidden="true"></i></div><div :class="$style.rows"><button type="button" :class="$style.navRow" :disabled="!ready || saving" @click="emit('editAppPins')"><span>{{ settingsCopy.editPlusMenu }}<small>{{ settingsCopyX.appPinsCount({ appPinsCount: appPins.length }) }}</small></span><i class="ti ti-chevron-right" aria-hidden="true"></i></button></div></section>
		<!-- 旗鯖fork: 段階⑥。統合ホームの配置（キャンバス MergedPC の「Home」の設定）。保存はシェル（homeV4） -->
		<section v-if="matches(...HOME_SETTING_TERMS)" key="home" :class="$style.panel" :aria-label="settingsCopy.home" data-hatagoes-setting="home">
			<div :class="$style.panelHeader"><div><h2>{{ settingsCopy.home }}</h2><p>{{ settingsCopy.homeDescription }}</p></div><i class="ti ti-layout-dashboard" aria-hidden="true"></i></div>
			<button v-if="canEditHomeInPlace" type="button" :class="$style.primaryButton" :disabled="!readyToEdit" @click="emit('editHomeLayout')"><i class="ti ti-arrows-move" aria-hidden="true"></i>{{ settingsCopy.rearrangeScreen }}</button>
			<h3 :class="$style.groupTitle">{{ settingsCopy.columnsShow }}</h3>
			<div :class="$style.rows">
				<label v-for="card in HATASK_HOME_CARDS" :key="card.id" :class="$style.settingRow"><span><b>{{ card.label }}</b></span><input type="checkbox" role="switch" :class="$style.switchInput" :checked="isHataskHomeCardShown(layout, card.id)" :disabled="!readyToEdit" :aria-label="settingsCopyX.show({ label: card.label })" @change="saveLayout(toggleHataskHomeCard(layout, card.id))"><span :class="$style.switch" aria-hidden="true"></span></label>
			</div>
			<h3 :class="$style.groupTitle">{{ settingsCopyX.widgetsTitle({ HATASK_HOME_WIDGET_LIMIT }) }}</h3>
			<div :class="$style.widgetChoices" role="group" :aria-label="settingsCopy.widgets">
				<button v-for="widget in HATASK_HOME_WIDGETS" :key="widget.id" type="button" :aria-pressed="layout.widgets.includes(widget.id)" :disabled="!readyToEdit || !layout.widgets.includes(widget.id) && layout.widgets.length >= HATASK_HOME_WIDGET_LIMIT" @click="saveLayout(toggleHataskHomeWidget(layout, widget.id))">{{ widget.label }}</button>
			</div>
			<div :class="$style.rows">
				<label :class="$style.settingRow"><span><b>{{ settingsCopy.darkSyncTitle }}</b><small>{{ settingsCopy.darkSyncDescription }}</small></span><input type="checkbox" role="switch" :class="$style.switchInput" :checked="layout.darkSync" :disabled="!readyToEdit" :aria-label="settingsCopy.darkSyncLabel" @change="saveLayout({ ...layout, darkSync: !layout.darkSync })"><span :class="$style.switch" aria-hidden="true"></span></label>
			</div>
		</section>
		<!-- 旗鯖fork(統合): Hatask の設定はポップアップを開かず、この画面の中に並べる（pages/HataskSettings.vue を inline で） -->
		<section v-if="hataskShown" key="hatask" :class="$style.panel" :aria-label="settingsCopy.hataskItems" data-hatagoes-setting="hatask" data-hatask-settings-section>
			<div :class="$style.panelHeader"><div><h2><HataAppWordmark app="hatask" :onDark="monochrome"/> {{ settingsCopy.itemsSuffix }}</h2><p>{{ settingsCopy.hataskItemsDescription }}</p></div><i class="ti ti-adjustments" aria-hidden="true"></i></div>
			<div :class="$style.hataskBody"><HataskSettings inline :inlineMode="isLightHataLook(look) ? 'light' : 'dark'" :initialSection="hataskSection" :revealNonce="hataskRevealNonce" @changed="emit('hataskChanged', $event)" @reopenTutorial="emit('hataskTutorial', $event)"/></div>
		</section>
		<section v-if="visibleSettingsApps.length" key="app-settings" :class="$style.panel"><h2>{{ settingsCopy.appSettingsTitle }}</h2><div :class="$style.rows"><button v-for="app in visibleSettingsApps" :key="app" type="button" :class="$style.navRow" @click="emit('appSettings', app)"><span :class="$style.appWordmark"><HataAppLogo :app="app" :size="16" :monochrome="monochrome"/><HataAppWordmark :app="app" :onDark="monochrome"/></span><i class="ti ti-chevron-right" aria-hidden="true"></i></button></div></section>
		<section v-if="matches(settingsCopy.account, 'プロフィール', 'account', 'profile')" key="account" :class="$style.panel"><h2>{{ settingsCopy.account }}</h2><div :class="$style.rows"><button type="button" :class="$style.navRow" @click="emit('navigate', '/settings/profile')"><span>{{ settingsCopy.openProfileAccountSettings }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></button></div></section>
		<section v-if="matches(settingsCopy.notificationSettings, '通知配信', 'プッシュ通知', 'notification')" key="notifications" :class="$style.panel"><h2>{{ settingsCopy.notificationSettings }}</h2><div :class="$style.rows"><button v-if="allowedApps.includes('hatask')" type="button" :class="$style.navRow" @click="openAppSetting('hatask', 'moodReminder')"><span><HataAppWordmark app="hatask" :onDark="monochrome"/> {{ settingsCopy.moodReminderTimes }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></button><button v-if="allowedApps.includes('hatask')" type="button" :class="$style.navRow" @click="openAppSetting('hatask', 'notifications')"><span><HataAppWordmark app="hatask" :onDark="monochrome"/> {{ settingsCopy.achievementTestNotifications }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></button><button type="button" :class="$style.navRow" @click="emit('navigate', '/settings/notifications')"><span>{{ settingsCopy.openAccountNotifications }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></button></div><p :class="$style.note"><HataAppWordmark app="hatady" :onDark="monochrome"/>・<HataAppWordmark app="hatafeed" :onDark="monochrome"/> {{ settingsCopy.notificationsInEachApp }}</p></section>
	</TransitionGroup>
	<p :class="$style.footerNote">{{ settingsCopy.changesSavedAutomatically }}</p>
</section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue';
import type { HatagoesApp, HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { HATASK_HOME_CARDS, HATASK_HOME_WIDGET_LIMIT, HATASK_HOME_WIDGETS, isHataskHomeCardShown, normalizeHataskHomeLayout, toggleHataskHomeCard, toggleHataskHomeWidget } from '@/utility/hatask-home-layout.js';
import type { HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import { HATAGOES_HOME_THEME_SEARCH_TERMS, searchHatagoesSettings } from '@/utility/hatagoes-settings-search.js';
import HataLookPicker from '@/components/hatagoes/HataLookPicker.vue';
import HatagoesDialog from '@/components/hatagoes/HatagoesDialog.vue';
import { HATA_LOOK_NAMES, HATA_LOOK_TOKENS, hataLookLocalName, hataLookShowsLocalName, hataLookVars, isLightHataLook } from '@/utility/hata-look.js';
import HataAppLogo from '@/components/HataAppLogo.vue';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import { revealHatagoesSetting } from '@/utility/hatagoes-setting-section.js';
import { i18n } from '@/i18n.js';
const settingsCopy = i18n.ts._hata._hatask._goesSettings;
const settingsCopyX = i18n.tsx._hata._hatask._goesSettings;

// 旗鯖fork(統合): Hatask の設定の中身は大きい（記録の書き出し等）ので、この画面を開いたときに読み込む。
const HataskSettings = defineAsyncComponent(() => import('@/pages/HataskSettings.vue'));

const props = defineProps<{ pins: string[]; appPins?: string[]; availableApps?: readonly HatagoesApp[]; look: HataLookTheme; lookReady?: boolean; lookSaving?: boolean; ready: boolean; saving: boolean; error: boolean; screens: readonly HatagoesCatalogEntry[]; monochrome?: boolean; hataskReveal?: { section?: string; nonce: number } | null; homeLayout?: HataskHomeLayout; canEditHomeInPlace?: boolean }>();
// 旗鯖fork(2026-11-19): テーマを選ぶ窓
const themeModalOpen = ref(false);
// 1行の見本は、そのテーマの地とアクセントを斜めに分けた丸
const themeSwatchStyle = computed(() => ({ background: `linear-gradient(135deg, ${HATA_LOOK_TOKENS[props.look].bg} 0 50%, ${HATA_LOOK_TOKENS[props.look].accent} 50% 100%)` }));
// 窓は body に出るので、今のテーマの色を窓の中に置く
const themeModalStyle = computed(() => hataLookVars(props.look));

const emit = defineEmits<{ saveLook: [theme: HataLookTheme]; retry: []; appSettings: [app: HatagoesApp, section?: string]; editAppPins: []; navigate: [path: string]; hataskChanged: [settings: Record<string, unknown>]; hataskTutorial: [kind?: 'initial' | 'update']; saveHomeLayout: [layout: HataskHomeLayout]; editHomeLayout: [] }>();
const appNames = { hatask: 'Hatask', hatady: 'Hatady', hatafeed: 'HataFeed' };
const settingsEl = ref<HTMLElement | null>(null);
// 段階⑥：ホームの配置。読み込み前・壊れた値は既定（全部表示・時計とメモ・ダーク連動オン）
const layout = computed(() => normalizeHataskHomeLayout(props.homeLayout));
const readyToEdit = computed(() => props.ready && !props.saving);
const HOME_SETTING_TERMS = [settingsCopy.home, 'カラム', 'カード', '並べ替え', '非表示', '表示', settingsCopy.widgets, 'ダーク', 'Hatady', 'HataFeed', ...HATASK_HOME_CARDS.map(card => card.label), ...HATASK_HOME_WIDGETS.map(widget => widget.label)];

function saveLayout(next: HataskHomeLayout): void {
	if (readyToEdit.value && next !== layout.value) emit('saveHomeLayout', next);
}

const search = ref('');
const allowedApps = computed(() => (['hatask', 'hatady', 'hatafeed'] as const).filter(app =>
	props.availableApps ? props.availableApps.includes(app) : props.screens.some(screen => screen.app === app)));
// Hatask は同じ画面の「Hatask の項目」に並べるので、別の窓を開く行には出さない。
const visibleSettingsApps = computed(() => allowedApps.value.filter(app => app !== 'hatask' && matches(appNames[app], `${app} 設定`, 'アプリ設定')));
const searchHits = computed(() => searchHatagoesSettings(search.value, allowedApps.value));
const HATASK_SECTION_TERMS = ['Hatask', 'アニメーション', 'カレンダー', '週の始まり', 'きもち', 'リマインダー', '通知', '同期', 'バックアップ', '復元', '書き出し', '読み込み', '引き継ぎ', '記録', '利用制限', 'チュートリアル', 'ヘルプ'];
const hataskShown = computed(() => allowedApps.value.includes('hatask') && matches(...HATASK_SECTION_TERMS));
const hataskSection = ref<string | undefined>(undefined);
const hataskRevealNonce = ref(0);

/** Hatask の項目は同じ画面の中で見せ、ほかのアプリは今までどおり各アプリの設定を開く。 */
function openAppSetting(app: HatagoesApp, section?: string): void {
	if (app !== 'hatask' || !allowedApps.value.includes('hatask')) { emit('appSettings', app, section); return; }
	revealHatask(section);
}

function revealHatask(section?: string): void {
	// 検索で節が隠れていると移れないので、検索を外してから移る。
	search.value = '';
	if (section === 'theme') { void nextTick(() => revealTop()); return; }
	// 旗鯖fork(2026-11-26 利用者の指示): HataFeed の設定の「テーマ」からは、テーマを選ぶ窓まで一度に開く
	if (section === 'themePicker') { void nextTick(() => { revealTop(); openThemeModalWhenReady(); }); return; }
	if (section) {
		// 中身（HataskSettings）が読み込み終わってから、その項目まで動かす。
		hataskSection.value = section;
		hataskRevealNonce.value++;
		return;
	}
	void nextTick(() => revealHatagoesSetting(settingsEl.value ?? undefined, 'hatask'));
}

/** テーマを選ぶ窓を開く。テーマを読み終えるまでは選べないので、読み終えたら開く */
function openThemeModalWhenReady(): void {
	if (props.lookReady) { themeModalOpen.value = true; return; }
	const stop = watch(() => props.lookReady, ready => {
		if (!ready) return;
		stop();
		themeModalOpen.value = true;
	});
}

/** 旗鯖fork(2026-11-25 利用者の指摘): テーマはこの画面の先頭にあるので、いちばん上から見せる（前に見ていた位置や「Hatask の項目」の節だと、途中から始まって見える）。 */
function revealTop(attempt = 0): void {
	const root = settingsEl.value;
	if (!root) return;
	// 画面が切り替わる前は、隠れていて動かせない
	if (root.offsetParent === null && attempt < 30) { window.requestAnimationFrame(() => revealTop(attempt + 1)); return; }
	for (let container = root.parentElement; container; container = container.parentElement) {
		if (!['auto', 'scroll'].includes(window.getComputedStyle(container).overflowY)) continue;
		container.scrollTop = 0;
		break;
	}
	root.querySelector<HTMLElement>('[data-theme-open]')?.focus({ preventScroll: true });
}

watch(() => props.hataskReveal?.nonce, nonce => { if (nonce != null) revealHatask(props.hataskReveal?.section); }, { immediate: true });
const hasResults = computed(() => (!!props.appPins && matches('Appピン', 'アプリピン', 'お気に入り', 'hatask app', 'hataskey app', '＋メニュー'))
	|| matches(...HOME_SETTING_TERMS)
	|| matches(...HATAGOES_HOME_THEME_SEARCH_TERMS)
	|| matches(settingsCopy.account, 'プロフィール', 'account', 'profile')
	|| matches(settingsCopy.notificationSettings, '通知配信', 'プッシュ通知', 'notification')
	|| hataskShown.value || visibleSettingsApps.value.length > 0 || searchHits.value.length > 0);

function matches(...terms: string[]) {
	const query = search.value.trim().toLocaleLowerCase();
	return !query || terms.some(term => term.toLocaleLowerCase().includes(query));
}
</script>

<style module>
.settings { --s-bg: var(--bg, var(--MI_THEME-bg)); --s-surface: var(--surface, var(--MI_THEME-panel)); --s-fg: var(--fg, var(--MI_THEME-fg)); --s-muted: var(--fg-2, var(--MI_THEME-fgTransparentWeak, var(--MI_THEME-fg))); --s-accent: var(--accent, var(--MI_THEME-accent)); --s-rule: var(--rule, var(--MI_THEME-divider)); container-type: inline-size; display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; width: 100%; max-width: 650px; margin: auto; padding: 20px 14px 28px; color: var(--s-fg); font-size: 13px; }
.settings button, .settings input, .settings select { font: inherit; }
.appWordmark { display: inline-flex; align-items: center; gap: 6px; font-family: 'Righteous', system-ui, sans-serif; font-weight: 400; font-synthesis: none; }
.settings button { color: inherit; cursor: pointer; }
.settings button:disabled, .settings select:disabled { opacity: .4; cursor: default; }
.settings :is(button, select, input):focus-visible { outline: 2px solid var(--s-accent); outline-offset: 2px; }
.header { padding: 2px 4px 4px; }
.header h1 { margin: 0; font-size: 20px; line-height: 1.35; }
.panelHeader p { margin: 4px 0 0; color: var(--s-muted); font-size: 12px; line-height: 1.6; }
.panel { box-sizing: border-box; min-width: 0; padding: 16px; border: 1px solid var(--s-rule); border-radius: 20px; background: var(--s-surface); box-shadow: 0 3px 12px rgb(0 0 0 / 4%); }
.panel h2 { margin: 0; font-size: 16px; line-height: 1.5; }
.panelHeader { display: flex; align-items: start; gap: 12px; }
.panelHeader > div { flex: 1; }
.panelHeader > i { font-size: 19px; color: var(--s-accent); }
.lookPicker { margin-top: 12px; }
.themeRow { display: flex; align-items: center; gap: 12px; width: 100%; margin-top: 12px; padding: 10px 14px; border: 1px solid var(--hl-line); border-radius: 16px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }
.themeRow:hover { border-color: var(--hl-accent); }
.themeRow:disabled { opacity: 0.6; cursor: default; }
.themeSwatch { flex: none; width: 36px; height: 36px; border: 1px solid var(--hl-line2); border-radius: 999px; }
.themeName { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.themeName b { font-size: 15px; }
.themeName small { color: var(--hl-muted); font-size: 12px; }
.themeChange { display: inline-flex; align-items: center; gap: 2px; color: var(--hl-accent); font-size: 13px; font-weight: 700; }
.themeModal { box-sizing: border-box; width: min(760px, calc(100vw - 32px)); max-height: min(80dvh, 820px); overflow-y: auto; padding: 0 20px 22px; border-radius: 24px; background: var(--hl-panel); color: var(--hl-text); }
/* 旗鯖fork(2026-11-20 利用者の指摘): スマホ（600px 以下）は、上の見出しと下のナビの両方を避けた高さに収め（中はスクロール）、画面の真ん中に出す */
@media (max-width: 600px) {
	.themeModal { width: calc(100vw - 32px); max-height: calc(100dvh - 200px); margin-bottom: 20px; padding: 0 14px 18px; }
}
/* 旗鯖fork(2026-11-21 利用者の指摘): スクロールしても見出しと ✕ が窓の上に残るように貼り付ける */
.themeModalHead { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 -20px; padding: 18px 20px 10px; background: var(--hl-panel); }
.themeModalHead h2 { margin: 0; font-size: 18px; }
.themeModalHead button { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font-size: 20px; cursor: pointer; }
.themeModalHead button:hover { background: var(--hl-accent-soft); color: var(--hl-text); }
@media (max-width: 600px) {
	.themeModalHead { margin: 0 -14px; padding: 16px 14px 10px; }
}
.hataskBody { margin-top: 12px; }
/* 段階⑥：ホームの節 */
.primaryButton { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 44px; margin-top: 14px; border: 0; border-radius: 12px; background: var(--hl-accent-fill, var(--s-accent)); color: var(--hl-on-accent, #fff) !important; font-weight: 700; }
.groupTitle { margin: 16px 0 4px; color: var(--s-muted); font-size: 12px; font-weight: 600; }
.widgetChoices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 6px; }
.widgetChoices button { min-height: 40px; padding: 4px 6px; border: 1px solid var(--s-rule); border-radius: 10px; background: transparent; font-size: 12px; }
.widgetChoices button[aria-pressed='true'] { border-color: var(--s-accent); background: color-mix(in srgb, var(--s-accent) 14%, transparent); color: var(--s-accent) !important; font-weight: 700; }
.panel[data-hatask-settings-section] { scroll-margin-top: 12px; }
.rows { display: flex; flex-direction: column; }
.settingRow, .navRow { position: relative; display: flex; align-items: center; gap: 12px; box-sizing: border-box; min-height: 52px; padding: 9px 2px; border: 0; border-top: 1px solid var(--s-rule); background: transparent; text-align: left; }
.settingRow > span:first-child, .navRow > span { flex: 1; min-width: 0; }
.settingRow b { font-size: 13px; }
.settingRow small, .navRow small, .addRow small { display: block; margin-top: 3px; color: var(--s-muted); font-size: 11px; font-weight: 400; }
.switchInput { position: absolute; width: 44px; height: 26px; margin-left: auto; opacity: 0; }
.switchInput:focus-visible + .switch { outline: 2px solid var(--s-accent); outline-offset: 2px; }
.switch { flex: none; width: 44px; height: 26px; border-radius: 99px; background: var(--s-rule); position: relative; }
.switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: white; box-shadow: 0 1px 3px rgb(0 0 0 / 20%); transition: transform .2s; }
.switchInput:checked + .switch { background: var(--s-accent); }
.switchInput:checked + .switch::after { transform: translateX(18px); }
.navRow { width: 100%; font-weight: 600; }
.navRow > i { color: var(--s-muted); }
.navRow:hover:not(:disabled) { color: var(--s-accent); }
.searchBox { display: flex; align-items: center; gap: 9px; min-height: 46px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--s-rule); border-radius: 14px; background: var(--s-surface); }
.searchBox:focus-within { border-color: var(--s-accent); box-shadow: 0 0 0 2px var(--s-accent); }
.searchBox > i { color: var(--s-muted); font-size: 18px; }
.searchBox label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.searchBox input { flex: 1; min-width: 0; height: 44px; border: 0; outline: 0; background: transparent; color: var(--s-fg); }
.settings .searchBox input:focus-visible { outline: none; }
.sections { display: flex; flex-direction: column; gap: 12px; }
.addRow { display: flex; align-items: center; gap: 12px; justify-content: space-between; margin-top: 12px; }
.addRow > span { font-weight: 600; }
.addRow select { min-width: 0; max-width: 60%; min-height: 38px; padding: 0 10px; border: 1px solid var(--s-rule); border-radius: 10px; background: var(--s-surface); color: var(--s-fg); }
.footerNote, .status { color: var(--s-muted); font-size: 12px; line-height: 1.6; }
.footerNote { margin: 4px 0 0; text-align: center; }
.error { padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, #c23b3b 10%, var(--s-surface)); color: #c23b3b; }
.error button { margin-left: 8px; border: 0; background: transparent; text-decoration: underline; }
:global(.hg-setting-move), :global(.hg-setting-enter-active), :global(.hg-setting-leave-active) { transition: opacity 180ms ease, transform 180ms ease; }
:global(.hg-setting-enter-from), :global(.hg-setting-leave-to) { opacity: 0; transform: translateY(6px); }
@media (max-width: 380px) { .settings { padding-inline: 10px; } .panel { padding: 14px; } }
@container (max-width: 380px) { .panel { padding: 14px; } .addRow { align-items: stretch; flex-direction: column; } .addRow select { max-width: 100%; } }
</style>
