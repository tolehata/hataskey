<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 「画面の構成」の見本。今の UI の縮図で、ページの項目の場所を囲む -->
<template>
<div :class="$style.root">
	<UiArt :ui="ui" :marks="marks"/>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import UiArt from '../UiArt.vue';
import { useSampleValue } from './use-sample-value.js';
import type { UiId } from '@/settings/types.js';
import { currentUiId } from '@/settings/catalog.js';

const props = defineProps<{
	page: 'ui' | 'nav' | 'rss' | 'parts';
}>();

const valueOf = useSampleValue();
const current = currentUiId();

const ui = computed<UiId>(() => {
	if (props.page === 'ui' || props.page === 'nav') return current;
	if (props.page === 'rss') {
		const shown = valueOf<UiId[]>('rssAt');
		return current === 's' || (current !== 'simple' && shown.includes('s')) ? 's' : 'simple';
	}
	// UI V には、囲む部品が無い
	return current === 'v' ? 'simple' : current;
});

const marks = computed(() => {
	switch (props.page) {
		case 'ui': return {};
		case 'nav': return { tabs: true, menu: true };
		case 'rss': return { rss: valueOf<UiId[]>('rssAt').includes(ui.value) };
		case 'parts': return {
			widget: valueOf<UiId[]>('widgetAt').includes(ui.value),
			...ui.value === 'simple' ? { online: valueOf<boolean>('onlineAt') } : {},
		};
	}
	return {};
});
</script>

<style lang="scss" module>
.root {
	align-self: center;
	box-sizing: border-box;
	width: 300px;
	aspect-ratio: 480 / 322;
	border: 2px solid var(--hl-line2);
	border-radius: 16px;
	background: var(--hl-panel2);
	overflow: clip;
	zoom: var(--st-zoom, 1);
}
</style>
