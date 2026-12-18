<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- タイムラインのタブ。今の UI のタブを並べる。順番を変えられない UI（Misskey UI）では、出すかだけを選ぶ -->
<template>
<SetOrder v-if="tabs.ordered" :def="def" :icon="icon" :label="label" :items="tabs.items"/>
<SetChips v-else :def="{ ...def, options }" :icon="icon" :label="label" :icons="icons" keepOne/>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import SetChips from './SetChips.vue';
import SetOrder from './SetOrder.vue';
import type { SettingDef } from '@/settings/types.js';
import { currentUiId } from '@/settings/current-ui.js';
import { timelineTabs } from '@/settings/timeline-tabs.js';

defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
}>();

// UI は、画面ごと移らないと変わらない。タブの無い UI では、この項目を出さない
const tabs = timelineTabs(currentUiId())!;
const options = computed(() => tabs.items().map(({ id, label }) => ({ value: id, label })));
const icons = computed(() => Object.fromEntries(tabs.items().map(({ id, icon }) => [id, icon])));
</script>
