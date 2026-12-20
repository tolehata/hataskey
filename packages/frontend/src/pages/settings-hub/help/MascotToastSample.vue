<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 「？」の見本の図。通知が来たときの画面。マスコットの吹き出しと、画面の隅の通知。オンにすると、隅の通知を出さない -->
<template>
<div :class="$style.root">
	<div v-if="!on" :class="$style.toast">
		<i class="ti ti-bell" aria-hidden="true"></i>
		<span :class="$style.bar"></span>
	</div>
	<div :class="$style.mascot">
		<div :class="$style.bubble">
			<i class="ti ti-bell" aria-hidden="true"></i>
			<span :class="$style.bar"></span>
		</div>
		<img :src="mascot" alt="" :class="$style.picture"/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

defineProps<{
	on: boolean;
}>();

const mascot = hatakyuAssetUrl('chatting');
</script>

<style lang="scss" module>
.root {
	position: relative;
	box-sizing: border-box;
	width: 360px;
	height: 220px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 18px;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	overflow: hidden;
	zoom: var(--help-zoom);
}

// 画面の隅に出る通知（MkToast と同じ浮いた板）
.toast {
	position: absolute;
	top: 14px;
	right: 14px;
	display: flex;
	align-items: center;
	gap: 8px;
	width: 150px;
	padding: 10px 12px;
	border-radius: 12px;
	background: var(--MI_THEME-popup);
	box-shadow: 0 6px 20px rgba(0, 0, 0, .14);
	font-size: 16px;
}

.mascot {
	position: absolute;
	bottom: 0;
	left: 18px;
	display: flex;
	align-items: flex-end;
	gap: 6px;
	flex-direction: row-reverse;
}

.picture {
	width: 104px;
	height: 104px;
	object-fit: contain;
}

.bubble {
	display: flex;
	align-items: center;
	gap: 8px;
	width: 140px;
	margin-bottom: 70px;
	padding: 10px 12px;
	border: 1.5px solid var(--MI_THEME-accent);
	border-radius: 14px 14px 14px 4px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-accent);
	font-size: 16px;
}

.bar {
	flex: 1;
	height: 9px;
	border-radius: 5px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 28%, transparent);
}
</style>
