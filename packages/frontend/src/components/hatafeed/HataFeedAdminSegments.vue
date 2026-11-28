<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の管理の画面の、並んだ選択（キャンバス HataFeedIssueAdmin の優先度・受付）。
-->
<template>
<div role="radiogroup" :aria-label="label" :aria-disabled="disabled || undefined" :class="$style.group" :data-phone="phone || undefined" :style="{ '--hfa-count': items.length }">
	<button v-for="item in items" :key="item.id" type="button" role="radio" class="hfl-press" :class="$style.item" :aria-checked="modelValue === item.id" :data-strong="item.strong || undefined" :disabled="disabled" @click="emit('update:modelValue', item.id)">{{ item.label }}</button>
</div>
</template>

<script setup lang="ts" generic="T extends string">
withDefaults(defineProps<{
	modelValue: T;
	/** strong は、選んだときに強い色にする（優先度 高） */
	items: readonly { id: T; label: string; strong?: boolean }[];
	label: string;
	phone?: boolean;
	disabled?: boolean;
}>(), { phone: false, disabled: false });
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<style module>
.group {
	display: grid;
	grid-template-columns: repeat(var(--hfa-count), minmax(0, 1fr));
	gap: 2px;
	padding: 3px;
	border: 1px solid var(--hl-line);
	border-radius: 12px;
	background: var(--hl-panel2);
}

.group[data-phone='true'] { background: var(--hl-panel); }

.item {
	height: 34px;
	padding: 0 4px;
	border: 0;
	border-radius: 9px;
	background: transparent;
	color: var(--hl-sub);
	font: inherit;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;
	transition: background-color 0.3s, color 0.3s, transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
}

.group[data-phone='true'] > .item { height: 40px; }

.item[aria-checked='true'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.item[aria-checked='true'][data-strong='true'] { background: var(--hl-accent); }

.item:disabled { cursor: default; }

.group[aria-disabled='true'] { opacity: 0.6; }

.item:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) .item { transition: none; }

@media (prefers-reduced-motion: reduce) { .item { transition: none; } }
</style>
