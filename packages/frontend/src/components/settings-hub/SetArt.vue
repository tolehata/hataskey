<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 選択肢の小さな絵。目立たせる所は、置いた所の字の色（currentColor）で塗る -->
<template>
<svg v-if="'rects' in art" viewBox="0 0 72 46" :class="$style.figure">
	<rect v-for="([x, y, width, height, tone, radius], i) in art.rects" :key="i" :x="x" :y="y" :width="width" :height="height" :rx="radius ?? 2.5" :class="tone && $style[tone]"/>
</svg>
<img v-else-if="'image' in art" :src="art.image" alt="" :class="$style.image">
<b v-else-if="'text' in art" :class="$style.text">{{ art.text }}</b>
<span v-else :class="$style.icon"><i :class="art.icon"></i><b v-if="art.twice">2</b></span>
</template>

<script lang="ts" setup>
import type { SettingArt } from '@/settings/catalog.js';

defineProps<{
	art: SettingArt;
}>();
</script>

<style lang="scss" module>
.figure {
	width: 84px;
	max-width: 88%;
	height: 54px;

	rect {
		fill: var(--hl-line2);
	}

	.accent {
		fill: currentColor;
	}

	.panel {
		fill: var(--hl-panel);
		stroke: var(--hl-line2);
		stroke-width: 1.2;
	}

	.hatch {
		fill: var(--hl-text);
		opacity: .72;
	}

	.dashed {
		fill: none;
		stroke: var(--hl-line2);
		stroke-width: 1.3;
		stroke-dasharray: 3 2.4;
	}
}

.image {
	width: 30px;
	height: 30px;
}

.text {
	font-size: 17px;
	line-height: 1.3;
	text-align: center;
	text-wrap: balance;
}

.icon {
	position: relative;
	font-size: 24px;
	line-height: 1;

	> b {
		position: absolute;
		top: -6px;
		right: -11px;
		font-size: 12px;
	}
}
</style>
