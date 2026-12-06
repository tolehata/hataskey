<!--
SPDX-FileCopyrightText: hataskey-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-28): ログイン画面のアプリ紹介の見本の「シェル」（見出し・見出しの下の入れ物・下のナビ）。
本物は pages/hatagoes.vue に直に書かれているので、見本に要る分のマークアップとクラス・CSS をそこから写した（components/hatask/tutorial/HataskTutorialShell.vue と同じ写し方）。
本物と違い、アプリの切り替え（Hatask・Apps・Hatady・HataFeed）と設定は押せる。それ以外（検索・通知・作成・画面タブ）は見せるだけ。
本物の見出しを変えたら、ここも合わせること（.lookHeader / .lookCase / .lookTabs / .lookTab / .lookIcon / .feedNav / .feedApp / .feedTab / .feedProject / .lookNav）。
-->
<template>
<div :class="$style.shell" :data-layout="layout">
	<header :class="$style.lookHeader" :data-mode="mode" :data-narrow="String(mobile)">
		<div :class="$style.lookLeft">
			<button type="button" :class="[$style.lookIcon, mode === 'hatask' ? $style.lookEdge : !mobile && $style.lookRing]" :aria-label="L.close" :title="L.close" @click="emit('back')"><i class="ti ti-x" aria-hidden="true"></i></button>
			<span v-if="mode === 'hatafeed' && !mobile" :class="$style.feedProject"><HataFeedIcon :class="$style.feedProjectFlag" name="flag" :size="17" :stroke="2"/><b>Hataskey</b><HataFeedIcon :class="$style.feedProjectChevron" name="chevronDown" :size="14" :stroke="2"/></span>
		</div>
		<h1 v-if="mobile" :class="[$style.lookTitle, mobileBrand && $style.lookTitleBrand]">
			<template v-if="mobileBrand"><HataAppLogo :app="mobileBrand" :size="20" :monochrome="onDark"/><HataAppWordmark :class="$style.lookTitleWord" :app="mobileBrand" :onDark="onDark"/></template>
			<template v-else>Apps</template>
		</h1>
		<div v-else :class="$style.lookCenter">
			<div :class="$style.lookCase" :data-app="mode === 'hatask' ? undefined : mode">
				<nav v-if="mode === 'hatask'" :class="$style.lookTabs" :aria-label="L.apps">
					<button type="button" :class="$style.lookTab" aria-label="Hatask" title="Hatask" :aria-current="view === 'home' ? 'page' : undefined" @click="emit('go', 'home')"><HataAppMark app="hatask" :size="24" :cut="view === 'home' ? 'var(--hl-accent)' : 'var(--hl-panel)'"/><span :class="$style.lookWord">Hatask</span></button>
					<button type="button" :class="$style.lookTab" aria-label="Apps" title="Apps" :aria-current="view === 'apps' ? 'page' : undefined" @click="emit('go', 'apps')"><HataShellIcon name="apps" viewBox="2.4 2.4 19.2 19.2" :size="24" :stroke="1.9"/><span :class="$style.lookWord">Apps</span></button>
					<button type="button" :class="$style.lookTab" aria-label="Hatady" title="Hatady" @click="emit('go', 'hatady')"><HataAppMark app="hatady" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">Hatady</span></button>
					<button type="button" :class="$style.lookTab" aria-label="HataFeed" title="HataFeed" @click="emit('go', 'hatafeed')"><HataAppMark app="hatafeed" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">HataFeed</span></button>
				</nav>
				<!-- Hatady・HataFeed は融合型のナビ：ほかのアプリ｜そのアプリのロゴ｜画面タブ（選んでいるものだけ名前）。見本はホームだけなので、画面タブは見せるだけ -->
				<nav v-else :class="$style.feedNav" :aria-label="mode === 'hatady' ? 'Hatady' : 'HataFeed'">
					<button v-for="app in otherApps" :key="app.id" type="button" :class="$style.feedApp" :aria-label="app.label" :title="app.label" @click="emit('go', app.view)"><HataAppMark :app="app.id" :size="24" cut="var(--hl-panel)"/></button>
					<span :class="$style.feedDivider" aria-hidden="true"></span>
					<span role="img" :aria-label="mode === 'hatady' ? 'Hatady' : 'HataFeed'" :class="$style.feedLogo"><HataAppMark :app="mode" :size="24" cut="var(--hl-panel)"/></span>
					<template v-if="mode === 'hatady'">
						<span v-for="(tab, index) in DY_TABS" :key="tab.label" :class="$style.feedTab" :aria-current="index === 0 ? 'page' : undefined" :title="tab.label"><HatadyIcon :name="tab.icon" :size="21"/><HataTabLabel :on="index === 0">{{ tab.label }}</HataTabLabel></span>
					</template>
					<template v-else>
						<span v-for="(tab, index) in FEED_TABS" :key="tab.label" :class="$style.feedTab" :aria-current="index === 0 ? 'page' : undefined" :title="tab.label"><HataFeedIcon :name="tab.icon" :size="21" :stroke="1.9"/><HataTabLabel :on="index === 0">{{ tab.label }}</HataTabLabel></span>
					</template>
				</nav>
			</div>
		</div>
		<div :class="$style.lookRight">
			<span v-if="!mobile" :class="[$style.lookIcon, $style.lookPcCreate]" :title="L.create"><i class="ti ti-plus" aria-hidden="true"></i></span>
			<span :class="$style.lookIcon" :title="L.search"><i class="ti ti-search" aria-hidden="true"></i></span>
			<span :class="$style.lookIcon" :title="L.notifications"><i class="ti ti-bell" aria-hidden="true"></i><span v-if="unread" :class="$style.lookBadge">{{ unread }}</span></span>
			<button type="button" :class="$style.lookIcon" :aria-label="L.theme" :title="L.theme" :aria-expanded="settingsOpen" :aria-current="settingsOpen ? 'page' : undefined" @click="emit('settings')"><i class="ti ti-settings" aria-hidden="true"></i></button>
		</div>
	</header>
	<div v-if="mobile && (view === 'home' || view === 'apps')" :class="$style.lookCaseRow">
		<div :class="$style.lookMobileCase">
			<div :class="$style.lookDayTabs">
				<span :class="$style.lookDayPill" aria-hidden="true"></span>
				<span :class="$style.lookDayTab" data-on="true">{{ view === 'apps' ? 'Hatask App' : 'Today' }}</span>
				<span :class="$style.lookDayTab">{{ view === 'apps' ? 'Hataskey App' : 'Timeline' }}</span>
			</div>
		</div>
	</div>
	<slot name="top"/>
	<div :class="$style.body"><slot/></div>
	<div v-if="mobile" :class="$style.mobileDock">
		<nav :class="$style.lookNav" :aria-label="L.apps">
			<button type="button" aria-label="Today" :aria-current="view === 'home' ? 'page' : undefined" @click="emit('go', 'home')"><HataAppMark app="hatask" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">Today</span></button>
			<button type="button" aria-label="Apps" :aria-current="view === 'apps' ? 'page' : undefined" @click="emit('go', 'apps')"><HataShellIcon name="apps" :size="24" :stroke="1.9"/><span :class="$style.lookWord">Apps</span></button>
			<div :class="$style.lookCreateSlot"><span :class="$style.lookCreate" :title="L.create"><HataShellIcon name="plus" :size="22" :stroke="2.2"/></span></div>
			<button type="button" aria-label="Hatady" :aria-current="view === 'hatady' ? 'page' : undefined" @click="emit('go', 'hatady')"><HataAppMark app="hatady" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">Hatady</span></button>
			<button type="button" aria-label="HataFeed" :aria-current="view === 'hatafeed' ? 'page' : undefined" @click="emit('go', 'hatafeed')"><HataAppMark app="hatafeed" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">HataFeed</span></button>
		</nav>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataAppLogo from '@/components/HataAppLogo.vue';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import HataShellIcon from '@/components/hatagoes/HataShellIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const shellCopy = i18n.ts._hata._welcome._lookShell;

export type WelcomeLookView = 'home' | 'apps' | 'hatady' | 'hatafeed';

const props = withDefaults(defineProps<{
	layout: 'desktop' | 'mobile';
	view: WelcomeLookView;
	unread?: number;
	settingsOpen?: boolean;
	/** 暗いテーマのとき（スマホの見出しのロゴを白抜きにする） */
	onDark?: boolean;
	lang?: 'ja' | 'en';
}>(), { unread: 0, settingsOpen: false, onDark: false, lang: 'ja' });

const emit = defineEmits<{
	go: [view: WelcomeLookView];
	back: [];
	settings: [];
}>();

// 本物（pages/hatagoes.vue の DY_TAB_DEFS・FEED_TAB_DEFS）と同じ並び・名前・アイコン。管理（モデレーターだけ）は出さない
const DY_TABS: readonly { label: string; icon: HatadyIconName }[] = [
	{ label: shellCopy.home, icon: 'home' }, { label: shellCopy.collection, icon: 'collection' }, { label: shellCopy.timeline, icon: 'timeline' }, { label: shellCopy.me, icon: 'profile' },
];
const FEED_TABS: readonly { label: string; icon: HataFeedIconName }[] = [
	{ label: shellCopy.home, icon: 'home' }, { label: shellCopy.issues, icon: 'issue' }, { label: shellCopy.roadmap, icon: 'map' }, { label: shellCopy.emoji, icon: 'smile' }, { label: shellCopy.beta, icon: 'flask' },
];

const mobile = computed(() => props.layout === 'mobile');
const mode = computed(() => props.view === 'hatady' || props.view === 'hatafeed' ? props.view : 'hatask');
const mobileBrand = computed(() => props.view === 'apps' ? null : mode.value);
const otherApps = computed(() => ([
	{ id: 'hatask', view: 'home', label: 'Hatask' },
	{ id: 'hatady', view: 'hatady', label: 'Hatady' },
	{ id: 'hatafeed', view: 'hatafeed', label: 'HataFeed' },
] as const).filter(app => app.id !== mode.value));
const L = computed(() => props.lang === 'en'
	? { close: 'Close the sample', apps: 'Apps', create: 'Create', search: 'Search', notifications: 'Notifications', theme: 'Theme' }
	: { close: shellCopy.closeSample, apps: shellCopy.apps, create: shellCopy.create, search: shellCopy.search, notifications: shellCopy.notifications, theme: shellCopy.theme });
</script>

<style module>
/* 本物：pages/hatagoes.vue の .shell と、見出しまわりの .look* .feed*（HataskTutorialShell.vue の写しに、アプリごとの見出しを足した） */
.shell { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden; background-color: var(--hl-bg); background-image: var(--hl-bg-image, none); color: var(--hl-text); font-family: 'Zen Kaku Gothic New', system-ui, sans-serif; }
.body { position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; }
.shell button { font: inherit; cursor: pointer; }
.shell button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

.lookHeader { position: relative; z-index: 6; flex-shrink: 0; box-sizing: border-box; display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0 auto; padding: 14px 32px 8px; color: var(--hl-text); }
.lookLeft { display: flex; flex: 1 1 0; align-items: center; gap: 12px; min-width: max-content; }
.lookRight { display: flex; flex: 1 1 0; align-items: center; justify-content: flex-end; gap: 8px; min-width: max-content; }
.lookCenter { position: relative; display: flex; flex: 0 1 auto; align-items: flex-start; gap: 8px; min-width: 0; height: 54px; }
.lookTitleBrand { display: inline-flex; align-items: center; justify-content: center; gap: 4px; overflow: visible; }
.lookTitleWord { font-size: inherit; }
.lookTitle { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-family: Righteous, sans-serif; font-weight: 400; font-synthesis: none; font-size: 19px; line-height: 1; letter-spacing: 0.02em; }
.lookIcon { position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); }
.lookLeft .lookIcon { color: var(--hl-text); }
.lookRing { border: 1px solid var(--hl-line); }
.lookIcon[aria-current='page'] { color: var(--hl-accent); }
.lookIcon > i { font-size: 20px; line-height: 1; }
.lookBadge { position: absolute; top: 4px; right: 2px; box-sizing: border-box; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; }
.lookPcCreate { border: 0; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }
.lookHeader:not([data-narrow='true']) .lookRight { gap: 0; }
.lookHeader:not([data-narrow='true']) .lookRight > .lookIcon { width: 50px; height: 44px; color: var(--hl-text); }
.lookHeader:not([data-narrow='true']) .lookRight > .lookPcCreate { width: 44px; margin-right: 6px; color: var(--hl-on-accent); }
.lookHeader:not([data-narrow='true']) .lookRight > .lookIcon[aria-current='page'] { color: var(--hl-accent); }
.lookHeader .lookEdge { width: 36px; height: 44px; border: 0; color: var(--hl-text); }
.lookCase { position: relative; isolation: isolate; display: flex; flex-direction: column; box-sizing: border-box; flex: 0 1 auto; min-width: 0; min-height: 54px; padding: 4px; border: 1px solid var(--hl-line); border-radius: 27px; background: var(--hl-panel); }
.lookCase:is([data-app='hatafeed'], [data-app='hatady']) { min-height: 56px; padding: 5px; border-radius: 28px; }
.lookTabs { position: relative; isolation: isolate; display: flex; gap: 4px; max-width: 100%; }
.lookTab { position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 7px; box-sizing: border-box; height: 44px; min-width: 44px; padding: 0 10px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font-size: 13px; font-weight: 700; white-space: nowrap; transition: background-color .4s cubic-bezier(.2, .75, .2, 1), color .4s, padding .45s cubic-bezier(.2, .75, .2, 1); }
.lookTab[aria-current='page'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); padding: 0 16px 0 12px; }
.lookWord { font-family: Righteous, sans-serif !important; font-weight: 400 !important; font-synthesis: none; font-size: 15px; letter-spacing: 0.02em; }

/* 本物：Hatady・HataFeed の PC の融合型のナビ */
.lookHeader[data-mode='hatady']:not([data-narrow='true']), .lookHeader[data-mode='hatafeed']:not([data-narrow='true']) { align-items: flex-start; }
.lookHeader:is([data-mode='hatady'], [data-mode='hatafeed']):not([data-narrow='true']) :is(.lookLeft, .lookRight) { height: 56px; }
.lookHeader:is([data-mode='hatady'], [data-mode='hatafeed']) .lookCenter { height: auto; min-height: 56px; }
.feedProject { flex: none; display: inline-flex; align-items: center; gap: 8px; box-sizing: border-box; height: 44px; min-width: 0; padding: 0 12px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-text); }
.feedProject > b { font-size: 14px; white-space: nowrap; }
.feedProjectFlag { flex: none; color: var(--hl-accent); }
.feedProjectChevron { flex: none; color: var(--hl-muted); }
.feedNav { position: relative; display: flex; align-items: center; gap: 2px; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
.feedApp { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); transition: transform .18s cubic-bezier(.2, .75, .2, 1), color .25s, opacity .25s; }
.feedApp:hover { opacity: .92; }
.feedApp:active { transform: scale(.95); }
.feedDivider { flex: none; width: 1px; height: 26px; margin: 0 6px; background: var(--hl-line2); }
.feedLogo { flex: none; display: flex; align-items: center; justify-content: center; width: 36px; height: 44px; color: var(--hl-accent); }
.feedTab { position: relative; flex: none; display: flex; align-items: center; justify-content: center; box-sizing: border-box; height: 44px; min-width: 44px; padding: 0 11.5px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font-size: 14px; font-weight: 700; }
.feedTab[aria-current='page'] { padding: 0 18px 0 13px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

/* 本物：スマホ（@media (max-width: 700px) の中）の見出し・見出しの下の入れ物・下のナビ */
/* 本物は左右を 1fr ずつにしているが、見本の枠（本物より狭い）では右の3つのボタンが題名に重なるので、左右は中身の幅・題名は残りの真ん中にする */
.lookHeader[data-narrow='true'] { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px; min-height: 0; padding: 10px 10px 4px; }
.lookHeader[data-narrow='true'] .lookTitle { justify-self: center; max-width: 100%; }
.lookHeader[data-narrow='true'] .lookLeft, .lookHeader[data-narrow='true'] .lookRight { flex: none; gap: 0; min-width: 0; }
.lookHeader[data-narrow='true'] .lookRight { justify-self: end; }
.lookHeader[data-narrow='true'] .lookRight > .lookIcon { width: 40px; }
.lookCaseRow { position: relative; z-index: 8; flex-shrink: 0; height: 54px; margin: 4px 16px 0; }
.lookMobileCase { position: relative; isolation: isolate; box-sizing: border-box; padding: 4px; border: 1px solid var(--hl-line); border-radius: 25px; background: var(--hl-panel); color: var(--hl-text); }
.lookDayTabs { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.lookDayPill { position: absolute; inset: 0 auto 0 0; width: 50%; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); }
.lookDayTab { position: relative; z-index: 1; display: flex; align-items: center; justify-content: center; height: 40px; border-radius: 999px; color: var(--hl-sub); font-family: Righteous, sans-serif !important; font-synthesis: none; font-size: 15px; letter-spacing: 0.02em; }
.lookDayTab[data-on='true'] { color: var(--hl-on-accent); }
.mobileDock { position: relative; display: flex; flex-shrink: 0; align-items: stretch; margin: 8px 12px 10px; }
.lookNav { position: relative; display: grid; flex: 1; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); align-items: center; box-sizing: border-box; min-width: 0; padding: 6px 8px; border: 1px solid var(--hl-line); border-radius: 28px; background: var(--hl-panel); box-shadow: 0 -8px 28px #00000047; }
.lookNav > button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; height: 56px; padding: 0; border: 0; border-radius: 16px; background: transparent; color: var(--hl-muted); font-size: 11px; font-weight: 700; }
.lookNav > button[aria-current='page'] { color: var(--hl-accent); }
.lookNav > button > .lookWord { font-size: 11px; }
.lookCreateSlot { display: flex; justify-content: center; }
.lookCreate { display: flex; align-items: center; justify-content: center; width: 52px; height: 52px; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }
</style>
