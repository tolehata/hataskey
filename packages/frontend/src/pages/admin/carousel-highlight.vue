<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: コントロールパネル「カルーセルとハイライト」。Hatask ホームのカルーセル・Apps のカルーセル・UI C の機能ハイライトを、タブで1ページにまとめる。
保存はタブごと。一度開いたタブは残し、切り替えても編集中の内容を消さない。
-->

<template>
<PageWithHeader>
	<!-- 見出しの帯のタブは、左右の列が開いていると右端が隠れるので、本文の上に置く -->
	<nav :class="$style.tabs" :aria-label="copy.title">
		<MkTab v-model="tab" :tabs="tabs"/>
	</nav>
	<SearchMarker path="/admin/carousel-highlight?tab=home" :label="i18n.ts._hata._admin._carousel.title" icon="ti ti-carousel-horizontal" :keywords="['carousel', 'slide', 'home']">
		<HomeCarousel v-if="opened.has('home')" v-show="tab === 'home'" data-panel="home" @update:dirty="dirty.home = $event"/>
	</SearchMarker>
	<SearchMarker path="/admin/carousel-highlight?tab=apps" :label="i18n.ts._hata._admin._appsCarousel.title" icon="ti ti-apps" :keywords="['carousel', 'slide', 'apps', 'Server Support']">
		<AppsCarousel v-if="opened.has('apps')" v-show="tab === 'apps'" data-panel="apps" @update:dirty="dirty.apps = $event"/>
	</SearchMarker>
	<SearchMarker path="/admin/carousel-highlight?tab=ui-c" :label="i18n.ts._hata._uiC.highlightTitle" icon="ti ti-sparkles" :keywords="['UI C', 'UIC', 'Hataskey UI C', 'highlight', i18n.ts._hata._uiC.highlightSideMenu, i18n.ts._hata._uiC.highlightSidebar, i18n.ts._hata._uiC.menu, i18n.ts._hata._uiC.highlightTarget, i18n.ts._hata._uiC.highlightText]">
		<UiCHighlight v-if="opened.has('ui-c')" v-show="tab === 'ui-c'" data-panel="ui-c" @update:dirty="dirty['ui-c'] = $event"/>
	</SearchMarker>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, reactive, ref, watch } from 'vue';
import HomeCarousel from './hatagoes-carousel.vue';
import AppsCarousel from './hatask-apps-carousel.vue';
import UiCHighlight from './ui-c-highlight.vue';
import MkTab from '@/components/MkTab.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';

const props = defineProps<{
	/** 開くタブ（?tab=） */
	tab?: string;
}>();

const copy = i18n.ts._hata._admin._carouselHighlight;
const TABS = [
	{ key: 'home', label: copy.tabHome },
	{ key: 'apps', label: copy.tabApps },
	{ key: 'ui-c', label: copy.tabHighlight },
] as const;
type TabKey = typeof TABS[number]['key'];

const tab = ref<TabKey>(TABS.find(item => item.key === props.tab)?.key ?? 'home');
const opened = reactive(new Set<TabKey>([tab.value]));
const dirty = reactive<Record<TabKey, boolean>>({ home: false, apps: false, 'ui-c': false });
watch(tab, value => opened.add(value), { flush: 'sync' });

const tabs = computed(() => TABS.map(item => ({
	key: item.key,
	label: dirty[item.key] ? i18n.tsx._hata._admin._carouselHighlight.unsavedTab({ name: item.label }) : item.label,
})));

definePage(() => ({ title: copy.title, icon: 'ti ti-carousel-horizontal', needWideArea: true }));
</script>

<style lang="scss" module>
.tabs {
	box-sizing: border-box;
	max-width: 620px;
	margin: 0 auto;
	padding: 16px 16px 0;
	word-break: auto-phrase;
	line-break: strict;
}
</style>
