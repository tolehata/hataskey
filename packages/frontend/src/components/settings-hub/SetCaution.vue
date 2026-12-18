<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 注意書きの枠。以前の設定画面の注意と説明を、削らずにそのまま出す。tone が note なら、警告の色を使わない控えめな説明 -->
<template>
<div :class="[$style.root, tone === 'note' && $style.note]" role="note" :data-tone="tone ?? 'caution'">
	<i :class="[tone === 'note' ? 'ti ti-info-circle' : 'ti ti-alert-triangle', $style.icon]" aria-hidden="true"></i>
	<div :class="$style.lines">
		<p v-for="(line, i) in lines" :key="i">
			<template v-if="typeof line === 'string'">{{ line }}</template>
			<template v-else><b v-if="line.label != null" :class="$style.label">{{ line.label }}</b>{{ line.text }}</template>
		</p>
	</div>
</div>
</template>

<script lang="ts" setup>
defineProps<{
	lines: readonly (string | { label?: string; text: string })[];
	tone?: 'note';
}>();
</script>

<style lang="scss" module>
// 塗りは薄く、線と絵で注意だと分かるようにする
.root {
	display: flex;
	gap: 10px;
	padding: 12px 14px;
	border: 1px solid color-mix(in oklab, var(--st-warn) 45%, transparent);
	border-radius: 14px;
	background: color-mix(in oklab, var(--st-warn) 7%, var(--hl-panel));
	color: var(--hl-sub);
	font-size: 13px;
	line-height: 1.65;
}

// 説明は、枠と色を地に寄せて、項目より目立たせない
.note {
	padding: 10px 14px;
	border-color: var(--hl-line);
	background: none;
	color: var(--hl-muted);
	font-size: 12.5px;

	> .icon {
		color: var(--hl-muted);
		font-size: 15px;
	}
}

.icon {
	flex: none;
	margin-top: 1px;
	color: var(--st-warn);
	font-size: 17px;
}

.lines {
	display: grid;
	gap: 4px;
	min-width: 0;

	> p {
		margin: 0;
		text-wrap: pretty;
	}
}

.label {
	margin-right: .6em;
	color: var(--hl-sub);
	font-weight: 700;
}
</style>
