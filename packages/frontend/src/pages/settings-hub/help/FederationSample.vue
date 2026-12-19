<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 「？」の見本の図。このサーバーのノートが、ほかのサーバーに届くか。連合なしは、ノートの印（ti-rocket-off）と同じ絵で示す -->
<template>
<div :class="$style.root">
	<div :class="$style.row">
		<div :class="$style.node">
			<span :class="$style.circle"><i class="ti ti-world" aria-hidden="true"></i></span>
		</div>
		<span :class="[$style.line, on && $style.cut]"></span>
		<div :class="[$style.node, $style.here]">
			<span :class="$style.card">
				<i class="ti ti-note" aria-hidden="true"></i>
				<i v-if="on" class="ti ti-rocket-off" :class="$style.mark" aria-hidden="true"></i>
			</span>
		</div>
		<span :class="[$style.line, on && $style.cut]"></span>
		<div :class="$style.node">
			<span :class="$style.circle"><i class="ti ti-world" aria-hidden="true"></i></span>
		</div>
	</div>
	<div :class="$style.labels">
		<span>{{ copy.there }}</span>
		<span>{{ copy.here }}</span>
		<span>{{ copy.there }}</span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';

defineProps<{
	on: boolean;
}>();

const copy = i18n.ts._hata._settingsHub._help._sample;
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	width: 360px;
	padding: 34px 18px 26px;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	zoom: var(--help-zoom);
}

.row {
	display: grid;
	grid-template-columns: 64px 1fr 92px 1fr 64px;
	align-items: center;
}

.node {
	display: grid;
	place-items: center;
}

.circle {
	display: grid;
	width: 56px;
	height: 56px;
	place-items: center;
	border: 1.5px solid var(--MI_THEME-divider);
	border-radius: 50%;
	color: color-mix(in srgb, var(--MI_THEME-fg) 60%, transparent);
	font-size: 26px;
}

.card {
	position: relative;
	display: grid;
	width: 76px;
	height: 76px;
	place-items: center;
	border-radius: 20px;
	color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 12%, transparent);
	box-shadow: inset 0 0 0 1.5px var(--MI_THEME-accent);
	font-size: 34px;
}

.mark {
	position: absolute;
	right: -10px;
	bottom: -10px;
	display: grid;
	width: 32px;
	height: 32px;
	place-items: center;
	border-radius: 50%;
	color: var(--MI_THEME-fgOnAccent);
	background: var(--MI_THEME-accent);
	font-size: 18px;
}

.line {
	height: 0;
	border-top: 2px solid color-mix(in srgb, var(--MI_THEME-accent) 70%, transparent);
}

// 届かない。線を切れ目のある薄い線にする
.cut {
	border-top: 2px dashed var(--MI_THEME-divider);
}

.labels {
	display: grid;
	grid-template-columns: 1fr 1fr 1fr;
	margin-top: 14px;
	color: color-mix(in srgb, var(--MI_THEME-fg) 65%, transparent);
	font-size: 13px;
	text-align: center;
	word-break: auto-phrase;
}
</style>
