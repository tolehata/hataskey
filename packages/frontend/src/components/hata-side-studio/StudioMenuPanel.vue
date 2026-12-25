<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の設定「全体」。通常メニューの列と幅、ノートボタン、いまの並びの読み込み -->
<template>
<p v-if="studio.isUiS" class="hst-note">{{ words.uiSAppearanceNote }}</p>
<section class="hst-section"><h3>{{ copy.normalMenu }}</h3><div class="hst-box">
	<div class="hst-field" data-stack="true"><span>{{ copy.columns }}</span>
		<StudioOptions :label="copy.columns" :options="columns" :modelValue="expanded.columns" @update:modelValue="studio.setRootColumns($event)"/>
		<small v-if="studio.rootHasLargeItems.value">{{ copy.largeItemsPreventMultipleColumns }}</small>
	</div>
	<div class="hst-field" data-stack="true"><span>{{ copy.sidebarWidth }}</span>
		<StudioOptions v-model="expanded.width" :label="copy.sidebarWidth" :options="widths"/>
		<small>{{ copy.appliesToPreviewAndPcSidebar }}</small>
	</div>
	<label v-if="!studio.isUiS" class="hst-field"><span>{{ copy.parallaxBeta }}<small>{{ copy.disabledWithReducedMotion }}</small></span><input v-model="expanded.parallax" type="checkbox" role="switch" class="hst-switch"></label>
</div></section>
<section class="hst-section"><h3>{{ copy.noteButtonCustomization }}</h3><div class="hst-box">
	<div class="hst-field" data-stack="true"><StudioOptions v-model="postButton.icon" :label="copy.noteButtonIcon" :options="icons"/></div>
	<StudioColors v-if="!studio.isUiS" :item="postButton" :keys="['background', 'foreground']"/>
</div></section>
<section class="hst-section"><h3>{{ copy.order }}</h3><div class="hst-box">
	<div class="hst-field"><span>{{ copy.importCurrentOrder }}<small>{{ copy.applyConfiguredVisibilityOrder }}</small></span><button type="button" class="_button hst-small" @click="studio.importCurrentSidebar()"><i class="ti ti-list-check"></i>{{ copy.importAction }}</button></div>
</div></section>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import StudioColors from './StudioColors.vue';
import StudioOptions from './StudioOptions.vue';
import { useStudio } from './studio.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._hataSideStudio._main;
const copyx = i18n.tsx._hata._hataSideStudio._main;
const words = i18n.ts._hata._sideStudio;
const studio = useStudio();
const expanded = computed(() => studio.profile.value.expanded);
const postButton = computed(() => studio.profile.value.postButton);
const columns = computed(() => ([1, 2, 3] as const).map(value => ({ value, label: copyx.columnCount({ count: value.toString() }), disabled: !studio.canSetRootColumns(value) })));
const widths = [{ value: 'normal', label: copy.currentSize }, { value: 'wide', label: copy.wide }] as const;
const icons = [{ value: 'pencil', label: copy.pencilIcon, icon: 'ti ti-pencil' }, { value: 'paw', label: copy.pawIcon, icon: 'ti ti-paw' }] as const;
</script>
