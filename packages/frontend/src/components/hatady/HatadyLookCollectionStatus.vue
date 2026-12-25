<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatady のコレクションの状態の選び方の中身。PC のナビの2段目（HatadyLookCollectionNav）とスマホの上の段（HatadyLookCollectionMobileBar）で共用する。
「すべて」のときは種類ごとに並べる。選ぶと pick で種類と状態を知らせる（空は「すべての状態」）。
-->
<template>
<div :class="$style.panel">
	<button type="button" role="radio" :class="[$style.chip, $style.chipQuiet]" style="align-self: flex-start" :aria-checked="!status" @click="emit('pick', kind, '')">{{ navCopy.allStatuses }}</button>
	<div v-for="group in statusGroups" :key="group.kind" role="radiogroup" :aria-label="navCopyX.groupStatus({ label: group.label })" :class="$style.statusGroup">
		<span aria-hidden="true" :class="$style.statusHead"><HatadyIcon :name="group.icon" :size="15" :stroke="2"/>{{ group.label }}</span>
		<div :class="$style.chips"><button v-for="item in group.items" :key="item.value" type="button" role="radio" :class="[$style.chip, $style.chipQuiet]" :aria-checked="kind === group.kind && status === item.value" @click="emit('pick', group.kind, item.value)">{{ item.label }}</button></div>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import { HATADY_LOOK_COLLECTION_KINDS as KINDS, HATADY_LOOK_COLLECTION_STATUS } from '@/utility/hatady-look.js';
import { i18n } from '@/i18n.js';
const navCopy = i18n.ts._hata._hatady._collectionNav;
const navCopyX = i18n.tsx._hata._hatady._collectionNav;

const props = defineProps<{ kind: string; status: string }>();
const emit = defineEmits<{ pick: [kind: string, status: string] }>();

/** 状態：種類を選んでいるときはその種類だけ。すべてのときは種類ごとに並べる */
const statusGroups = computed(() => (props.kind === 'all' ? ['book', 'movie', 'game', 'work'] : [props.kind]).map(kind => {
	const def = KINDS.find(item => item.id === kind)!;
	return { kind, label: def.label, icon: def.icon, items: HATADY_LOOK_COLLECTION_STATUS[kind] ?? [] };
}));
</script>

<style module src="./hatady-look-nav.module.css"></style>
