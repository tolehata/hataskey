<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio に足すボタン・ウィジェットを選ぶ一覧。押すとそのまま足す -->
<template>
<div class="hst-cardhead"><h2><span class="hst-mark"><i :class="kind === 'button' ? 'ti ti-square-rounded-plus' : 'ti ti-app-window'"></i></span>{{ kind === 'button' ? copy.chooseButton : copy.chooseWidget }}</h2></div>
<label class="hst-find"><i class="ti ti-search"></i><input v-model="query" type="search" class="hst-text" :placeholder="words.findFeature" :aria-label="words.findFeature"></label>
<div class="hst-pick hst-scroll">
	<button v-for="item in items" :key="item.id" type="button" class="_button hst-row" @click="add(item.id)"><StudioIcon :icon="item.icon" :menuId="kind === 'button' ? item.id : undefined"/><span>{{ item.label }}</span><b class="hst-rowadd"><i class="ti ti-plus"></i></b></button>
	<p v-if="items.length === 0" class="hst-none">{{ words.noMatch }}</p>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import StudioIcon from './StudioIcon.vue';
import { useStudio } from './studio.js';
import type { HataSideWidgetKind } from '@/utility/hata-side-studio.js';
import { getHataSideStudioMenuDisplayLabel } from '@/utility/hata-side-studio.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ kind: 'button' | 'widget' }>();
const copy = i18n.ts._hata._hataSideStudio._main;
const words = i18n.ts._hata._sideStudio;
const studio = useStudio();
const query = ref('');
const items = computed(() => {
	const all = props.kind === 'button'
		? studio.availableMenus.value.map(item => ({ id: item.id, icon: item.icon, label: getHataSideStudioMenuDisplayLabel(item.id, item.label) }))
		: studio.availableWidgets.value.map(item => ({ id: item.kind as string, icon: item.icon, label: item.label }));
	const word = query.value.trim().toLocaleLowerCase();
	return word ? all.filter(item => `${item.label} ${item.id}`.toLocaleLowerCase().includes(word)) : all;
});

function add(id: string) {
	if (props.kind === 'button') studio.addButton(id);
	else studio.addWidget(id as HataSideWidgetKind);
}
</script>
