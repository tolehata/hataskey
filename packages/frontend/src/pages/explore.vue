<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :actions="headerActions" :tabs="[]" :swipable="true">
	<!-- 旗鯖fork: 画面中央上部のピル型タブ (Hataskey UI 統一デザイン) -->
	<div :class="$style.htkPillTabs">
		<div :class="$style.htkPillTabsInner">
			<!-- 旗鯖fork: 選んだタブの塗りを 1 つのピルで描き、切り替えたら前のタブから滑らせる -->
			<HataSlidingPill :selected="tab" :activeClass="$style.htkPillTabActive"/>
			<button v-for="t in headerTabs" :key="t.key" type="button" :aria-label="t.title" :title="t.title" :aria-current="tab === t.key ? 'page' : undefined" :class="[$style.htkPillTab, { [$style.htkPillTabActive]: tab === t.key }]" @click="tab = t.key">
				<HataPillLabel :icon="t.icon" :active="tab === t.key">{{ t.title }}</HataPillLabel>
			</button>
		</div>
	</div>
	<div v-if="tab === 'featured'">
		<XFeatured/>
	</div>
	<div v-else-if="tab === 'users'">
		<XUsers/>
	</div>
	<div v-else-if="tab === 'roles'">
		<XRoles/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, watch, ref, useTemplateRef } from 'vue';
import HataSlidingPill from '@/components/HataSlidingPill.vue';
import HataPillLabel from '@/components/HataPillLabel.vue';
import XFeatured from './explore.featured.vue';
import XUsers from './explore.users.vue';
import XRoles from './explore.roles.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{
	initialTab?: string;
}>(), {
	initialTab: 'featured',
});

const tab = ref(props.initialTab);

const headerActions = computed(() => []);

const headerTabs = computed(() => [{
	key: 'featured',
	icon: 'ti ti-bolt',
	title: i18n.ts.featured,
}, {
	key: 'users',
	icon: 'ti ti-users',
	title: i18n.ts.users,
}, {
	key: 'roles',
	icon: 'ti ti-badges',
	title: i18n.ts.roles,
}]);

definePage(() => ({
	title: i18n.ts.explore,
	icon: 'ti ti-hash',
}));
</script>

<style lang="scss" module>
/* 旗鯖fork: ピル型タブ (中央上部配置、Hataskey UI 統一デザイン) */
.htkPillTabs {
	position: sticky;
	top: 0;
	z-index: 50;
	display: flex;
	justify-content: center;
	padding: 12px 16px;
	/* 旗鯖fork: 「UIにぼかし効果を使用」に従い、オフのときは地の色を足して透けないようにする */
	background: color-mix(in srgb, var(--MI_THEME-bg) var(--hata-no-blur-opacity, 0%), var(--MI-page-controls-background, color-mix(in srgb, var(--MI_THEME-bg) 80%, transparent)));
	backdrop-filter: var(--MI-blur, blur(12px));
	-webkit-backdrop-filter: var(--MI-blur, blur(12px));
	margin-bottom: 8px;
}

.htkPillTabsInner {
	// 旗鯖fork: 選んだタブの塗り（HataSlidingPill）を、地の上・タブの下に描く
	position: relative;
	isolation: isolate;
	display: inline-flex;
	gap: 4px;
	padding: 4px;
	background: var(--MI-page-tabs-background, var(--MI_THEME-panel));
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	max-width: 100%;
	overflow-x: auto;
	-webkit-overflow-scrolling: touch;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}
}

.htkPillTab {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex: 0 0 auto;
	gap: 0;
	min-width: 38px;
	padding: 6px 12px;
	border: none;
	background: transparent;
	color: var(--MI_THEME-fg);
	font-size: 0.9em;
	font-weight: 500;
	border-radius: 999px;
	cursor: pointer;
	white-space: nowrap;
	transition: background 0.15s, color 0.15s;

	&:hover {
		background: var(--MI_THEME-accentedBg);
	}

	&.htkPillTabActive {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent);
	}

	i {
		font-size: 1em;
		line-height: 1;
	}
}

// 旗鯖fork: ピルを描いたら、選んだタブ自身は塗らない。字と絵の色は、ピルが重なっている割合（--hata-pill-cover）で塗りの上の色へ変える
.htkPillTabsInner[data-pill-ready] .htkPillTab {
	color: color-mix(in srgb, var(--MI_THEME-fgOnAccent) calc(var(--hata-pill-cover, 0) * 100%), var(--MI_THEME-fg));
	transition: background 0.15s;

	&.htkPillTabActive {
		background: transparent;
	}
}
</style>
