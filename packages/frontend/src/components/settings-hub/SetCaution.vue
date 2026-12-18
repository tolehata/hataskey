<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 注意書きの枠。以前の設定画面の注意を、削らずにそのまま出す -->
<template>
<div :class="$style.root" role="note">
	<i class="ti ti-alert-triangle" :class="$style.icon" aria-hidden="true"></i>
	<div :class="$style.lines">
		<p v-for="(line, i) in lines" :key="i">{{ line }}</p>
	</div>
</div>
</template>

<script lang="ts" setup>
defineProps<{
	lines: readonly string[];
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
</style>
