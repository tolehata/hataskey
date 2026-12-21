<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-28): Hatask の案内の見本の絵の「シェル」（見出し・画面の帯・下のナビ）。
本物は pages/hatagoes.vue に直に書かれているので、見本に要る分のマークアップとクラス・CSS をそこから写した。
本物の見出しを変えたら、ここも合わせること（.lookHeader / .lookCase / .lookTabs / .lookTab / .lookIcon / .panelBar / .lookCaseRow / .lookDayTabs / .lookNav）。
見せるだけの部品で、ボタンは押せない（案内の絵は inert）。
-->
<template>
<div :class="$style.shell" :data-layout="layout" :data-theme-preview="themePreview || undefined">
	<header :class="$style.lookHeader" :data-narrow="String(layout === 'mobile')" :data-season-garland="themePreview || undefined">
		<div :class="$style.lookLeft">
			<span v-if="layout === 'desktop' && view === 'settings'" :class="[$style.lookIcon, $style.lookEdge]"><i class="ti ti-arrow-left"></i></span>
			<span v-else :class="[$style.lookIcon, $style.lookEdge]"><i class="ti ti-x"></i></span>
		</div>
		<h1 v-if="layout === 'mobile'" :class="[$style.lookTitle, mobileTitle === 'Hatask' && $style.lookTitleBrand]">
			<template v-if="mobileTitle === 'Hatask'"><HataAppLogo app="hatask" :size="20" :monochrome="onDark"/><HataAppWordmark :class="$style.lookTitleWord" app="hatask" :onDark="onDark"/></template>
			<template v-else>{{ mobileTitle }}</template>
		</h1>
		<div v-else :class="$style.lookCenter">
			<div :class="$style.lookCase">
				<nav :class="$style.lookTabs">
					<span :class="$style.lookTab" :aria-current="hataskCurrent ? 'page' : undefined"><HataAppMark app="hatask" :size="24" :cut="hataskCurrent ? 'var(--hl-accent)' : 'var(--hl-panel)'"/><span :class="$style.lookWord">Hatask</span></span>
					<span :class="$style.lookTab" :aria-current="view === 'apps' ? 'page' : undefined"><HataShellIcon name="apps" viewBox="2.4 2.4 19.2 19.2" :size="24" :stroke="1.9"/><span :class="$style.lookWord">Apps</span></span>
					<span :class="$style.lookTab"><HataAppMark app="hatady" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">Hatady</span></span>
					<span :class="$style.lookTab"><HataAppMark app="hatafeed" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">HataFeed</span></span>
				</nav>
			</div>
		</div>
		<div :class="$style.lookRight">
			<span v-if="layout === 'desktop'" :class="[$style.lookIcon, $style.lookPcCreate]"><i class="ti ti-plus"></i></span>
			<span :class="$style.lookIcon" :data-mark="mark === 'search' || undefined"><i class="ti ti-search"></i></span>
			<span :class="$style.lookIcon" :data-mark="mark === 'bell' || undefined"><i class="ti ti-bell"></i><span v-if="unread" :class="$style.lookBadge">{{ unread }}</span></span>
			<span :class="$style.lookIcon" :data-mark="mark === 'settings' || undefined" :aria-current="view === 'settings' ? 'page' : undefined"><i class="ti ti-settings"></i></span>
		</div>
	</header>
	<div v-if="layout === 'mobile' && (view === 'home' || view === 'apps')" :class="$style.lookCaseRow">
		<div :class="$style.lookMobileCase">
			<div :class="$style.lookDayTabs">
				<span :class="$style.lookDayPill" aria-hidden="true"></span>
				<span :class="$style.lookDayTab" data-on="true">{{ view === 'apps' ? 'Hatask App' : 'Today' }}</span>
				<span :class="$style.lookDayTab">{{ view === 'apps' ? 'Hataskey App' : 'Timeline' }}</span>
			</div>
		</div>
	</div>
	<div :class="$style.body">
		<div v-if="title && layout === 'desktop'" :class="$style.panel">
			<div :class="$style.panelBar">
				<div :class="$style.panelActions">
					<span :class="[$style.lookIcon, $style.lookRing]"><HataShellIcon name="back" :stroke="2"/></span>
					<span :class="[$style.lookIcon, $style.lookRing]"><HataShellIcon name="home"/></span>
				</div>
				<h2 :class="$style.panelTitle">{{ title }}</h2>
				<span></span>
			</div>
			<div :class="$style.panelBody"><slot/></div>
		</div>
		<slot v-else/>
	</div>
	<div v-if="layout === 'mobile' && !themePreview" :class="$style.mobileDock">
		<nav :class="$style.lookNav" :data-mark="mark === 'nav' || undefined">
			<span :aria-current="view === 'home' ? 'page' : undefined"><HataAppMark app="hatask" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">Today</span></span>
			<span :aria-current="view === 'apps' ? 'page' : undefined"><HataShellIcon name="apps" :size="24" :stroke="1.9"/><span :class="$style.lookWord">Apps</span></span>
			<div :class="$style.lookCreateSlot"><span :class="$style.lookCreate"><HataShellIcon name="plus" :size="22" :stroke="2.2"/></span></div>
			<span><HataAppMark app="hatady" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">Hatady</span></span>
			<span><HataAppMark app="hatafeed" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">HataFeed</span></span>
		</nav>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataAppLogo from '@/components/HataAppLogo.vue';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import HataShellIcon from '@/components/hatagoes/HataShellIcon.vue';
import { i18n } from '@/i18n.js';
const shellTutorialCopy = i18n.ts._hata._hatask._tutorialShell;

const props = withDefaults(defineProps<{
	layout: 'desktop' | 'mobile';
	/** home＝Today、apps＝Apps、screen＝Hatask の画面（ToDo など）、settings＝設定、notifications＝通知 */
	view: 'home' | 'apps' | 'screen' | 'settings' | 'notifications';
	/** Hatask の画面の題名（PC は帯の真ん中、スマホは見出し） */
	title?: string;
	/** テーマのプレビューには上部ナビと「今日」の窓だけを収める。 */
	themePreview?: boolean;
	onDark?: boolean;
	unread?: number;
	/** 案内で目を向けてほしいところに印を付ける（輪で囲む） */
	mark?: 'search' | 'bell' | 'settings' | 'nav' | null;
}>(), { title: undefined, unread: 0, mark: null });

// 本物の hataskCurrent と同じく、ホームと Hatask の画面のときだけ「Hatask」のタブを選んだ形にする（設定・通知・Apps では選ばない）
const hataskCurrent = computed(() => props.view === 'home' || props.view === 'screen');
const mobileTitle = computed(() => props.view === 'apps' ? 'Apps' : props.view === 'settings' ? shellTutorialCopy.settings : props.view === 'notifications' ? shellTutorialCopy.notifications : props.view === 'screen' && props.title ? props.title : 'Hatask');
</script>

<style module>
/* 本物：pages/hatagoes.vue の .shell と、見出しまわりの .look* */
.shell { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden; background-color: var(--hl-bg); background-image: var(--hl-bg-image, none); color: var(--hl-text); font-family: 'Zen Kaku Gothic New', system-ui, sans-serif; }
.body { position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; }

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
.lookHeader:not([data-narrow='true']) .lookRight > .lookPcCreate { color: var(--hl-on-accent); }
.lookHeader .lookEdge { width: 36px; height: 44px; border: 0; color: var(--hl-text); }
.lookCase { position: relative; isolation: isolate; display: flex; flex-direction: column; box-sizing: border-box; flex: 0 1 auto; min-width: 0; min-height: 54px; padding: 4px; border: 1px solid var(--hl-line); border-radius: 27px; background: var(--hl-panel); }
.lookTabs { position: relative; isolation: isolate; display: flex; gap: 4px; max-width: 100%; }
.lookTab { position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 7px; box-sizing: border-box; height: 44px; min-width: 44px; padding: 0 10px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font-size: 13px; font-weight: 700; white-space: nowrap; }
.lookTab[aria-current='page'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); padding: 0 16px 0 12px; }
.lookWord { font-family: Righteous, sans-serif !important; font-weight: 400 !important; font-synthesis: none; font-size: 15px; letter-spacing: 0.02em; }

/* 本物：.content[data-panel='true'] と .panelBar（PC で Hatask の画面を開いたときの帯） */
.panel { display: flex; flex-direction: column; flex: 1; min-height: 0; margin: 4px 32px 16px; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 20px; background: var(--hl-panel); }
.panelBar { flex: none; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px; padding: 6px 14px; border-bottom: 1px solid var(--hl-line); color: var(--hl-text); }
.panelActions { display: flex; align-items: center; gap: 6px; min-width: 0; }
.panelBar .lookIcon { width: 34px; height: 34px; }
.panelTitle { margin: 0; text-align: center; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: Righteous, sans-serif !important; font-weight: 400 !important; font-synthesis: none; font-size: 17px; letter-spacing: 0.02em; }
.panelBody { position: relative; flex: 1; min-height: 0; overflow: hidden; }

/* 本物：スマホ（@media (max-width: 700px) の中）の見出し・見出しの下の入れ物・下のナビ */
.lookHeader[data-narrow='true'] { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 0; min-height: 0; padding: 10px 10px 4px; }
.lookHeader[data-narrow='true'] .lookLeft, .lookHeader[data-narrow='true'] .lookRight { flex: none; gap: 0; }
.lookHeader[data-narrow='true'] .lookRight { justify-self: end; }
.lookCaseRow { position: relative; z-index: 8; flex-shrink: 0; height: 54px; margin: 4px 16px 0; }
.lookMobileCase { position: relative; isolation: isolate; box-sizing: border-box; padding: 4px; border: 1px solid var(--hl-line); border-radius: 25px; background: var(--hl-panel); color: var(--hl-text); }
.lookDayTabs { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.lookDayPill { position: absolute; inset: 0 auto 0 0; width: 50%; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); }
.lookDayTab { position: relative; z-index: 1; display: flex; align-items: center; justify-content: center; height: 40px; border-radius: 999px; color: var(--hl-sub); font-family: Righteous, sans-serif !important; font-synthesis: none; font-size: 15px; letter-spacing: 0.02em; }
.lookDayTab[data-on='true'] { color: var(--hl-on-accent); }
.mobileDock { position: relative; display: flex; flex-shrink: 0; align-items: stretch; margin: 8px 12px 10px; }
.lookNav { position: relative; display: grid; flex: 1; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); align-items: center; box-sizing: border-box; min-width: 0; padding: 6px 8px; border: 1px solid var(--hl-line); border-radius: 28px; background: var(--hl-panel); box-shadow: 0 -8px 28px #00000047; }
.lookNav > span { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; height: 56px; border-radius: 16px; color: var(--hl-muted); font-size: 11px; font-weight: 700; }
.lookNav > span[aria-current='page'] { color: var(--hl-accent); }
.lookNav > span > .lookWord { font-size: 11px; }
.lookCreateSlot { display: flex; justify-content: center; }
.lookCreate { display: flex; align-items: center; justify-content: center; width: 52px; height: 52px; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

/* 案内の印（本物には無い）：目を向けてほしいボタンを輪で囲む。点滅はしない */
[data-mark] { box-shadow: 0 0 0 3px var(--hl-accent); }

@container (max-width: 400px) {
	.shell[data-theme-preview] .lookRight .lookIcon { width: 28px; }
}
@container (max-width: 318px) {
	.shell[data-theme-preview] .lookRight .lookIcon:first-child { display: none; }
}
</style>
