<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の「追加」の札。ボタンとウィジェットは一覧を開き、開いている間は札に × が付く -->
<template>
<div class="hst-cardhead"><h2><span class="hst-mark"><i class="ti ti-sparkles"></i></span>{{ copy.add }}</h2></div>
<div class="hst-cans">
	<button v-for="can in cans" :key="can.kind" type="button" class="_button hst-can" :data-kind="can.kind" :aria-expanded="can.kind === 'group' ? undefined : studio.pick.value === can.kind" :disabled="studio.editMode.value === 'collapsed' && can.kind !== 'button'" @click="open(can.kind)"><i :class="can.icon" class="hst-canback"></i><small>{{ can.kind.toUpperCase() }}</small><b>{{ can.label }}</b><span v-if="studio.pick.value === can.kind" class="hst-canclose"><i class="ti ti-x"></i></span></button>
</div>
</template>

<script lang="ts" setup>
import { useStudio } from './studio.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._hataSideStudio._main;
const studio = useStudio();
const cans = [
	{ kind: 'button', icon: 'ti ti-square-rounded-plus', label: copy.button },
	{ kind: 'group', icon: 'ti ti-category-plus', label: copy.group },
	{ kind: 'widget', icon: 'ti ti-app-window', label: copy.widget },
] as const;

function open(kind: typeof cans[number]['kind']) {
	if (kind === 'group') studio.addGroup();
	else studio.pick.value = studio.pick.value === kind ? null : kind;
}
</script>
