<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-27 段階8g): スマホのコレクションの上の段（キャンバス HatadyMobile の isCollection）。
作品の種類（すべて・本・映画・ゲーム・作業）と＋。種類を選ぶと状態のチップ（すべて＋状態、件数つき）が出る（すべてのときは出さない。PC と同じ）。
-->
<template>
<div :class="$style.root">
	<div :class="$style.kindRow">
		<div role="radiogroup" :aria-label="cBarCopy.titleType" :class="$style.kinds">
			<button v-for="item in kinds" :key="item.value" type="button" role="radio" class="hfl-press" :class="$style.kind" :aria-checked="item.value === kind" @click="emit('update:kind', item.value)">{{ item.label }}</button>
		</div>
		<button type="button" class="hfl-press" :class="$style.add" :aria-label="addLabel" :title="addLabel" @click="emit('add', $event)"><HatadyIcon name="plus" :size="20" :stroke="2.2"/></button>
	</div>
	<div v-if="statuses.length" role="radiogroup" :aria-label="cBarCopyX.statusOf({ kindLabel })" :class="$style.statuses" data-status-chips>
		<button type="button" role="radio" class="hfl-press" :class="$style.status" :aria-checked="!status" :aria-label="cBarCopyX.allWithCount({ allCount })" @click="emit('pickStatus', '')">{{ cBarCopy.all }}<span :class="$style.count">{{ allCount }}</span></button>
		<button v-for="item in statuses" :key="item.value" type="button" role="radio" class="hfl-press" :class="$style.status" :aria-checked="item.value === status" :aria-label="cBarCopyX.labelWithCount({ label: item.label, n: item.n })" @click="emit('pickStatus', item.value)">{{ item.label }}<span :class="$style.count">{{ item.n }}</span></button>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import { i18n } from '@/i18n.js';
const cBarCopy = i18n.ts._hata._hatady._collectionMobileBar;
const cBarCopyX = i18n.tsx._hata._hatady._collectionMobileBar;

const props = defineProps<{
	kinds: readonly { value: string; label: string }[];
	kind: string;
	/** 選んでいる状態（'' はすべて） */
	status: string;
	/** 種類の状態と件数（すべてのときは空） */
	statuses: readonly { value: string; label: string; n: number }[];
	/** 種類の作品の数（状態の「すべて」の件数） */
	allCount: number;
	addLabel: string;
}>();
const emit = defineEmits<{
	(event: 'update:kind' | 'pickStatus', value: string): void;
	(event: 'add', source: MouseEvent): void;
}>();

const kindLabel = computed(() => props.kinds.find(item => item.value === props.kind)?.label ?? '');
</script>

<style module>
.root { flex: none; display: flex; flex-direction: column; gap: 12px; }
.kindRow { display: flex; align-items: center; gap: 8px; }
.kinds { flex: 1; min-width: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }
.kind { min-width: 0; height: 38px; padding: 0 2px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; transition: background-color .3s, color .3s; }
.kind[aria-checked='true'] { background: var(--hl-accent); color: var(--hl-on-accent); font-weight: 700; }
.add { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); cursor: pointer; }
.statuses { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
.statuses::-webkit-scrollbar { display: none; }
.status { flex: none; display: flex; align-items: center; gap: 5px; height: 36px; padding: 0 12px; box-sizing: border-box; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-sub); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
.status[aria-checked='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }
.count { font-family: Righteous, sans-serif; font-size: 12px; font-weight: 400; opacity: .8; }
:is(.kind, .add, .status):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
:global([data-motion='false']) .kind { transition: none; }
@media (prefers-reduced-motion: reduce) { .kind { transition: none; } }
</style>
