<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- スピーカーと音の波。サウンドをオフにすると平らになり、音量で波の高さが変わる -->
<template>
<div :class="$style.root">
	<span :class="$style.face">
		<img :src="hatakyuAssetUrl('listeningMusic')" alt="">
		<i :class="[$style.speaker, on ? 'ti ti-volume' : 'ti ti-volume-off']" aria-hidden="true"></i>
	</span>
	<div :class="$style.wave" :data-off="!on" aria-hidden="true">
		<span v-for="(height, i) in heights" :key="i" :style="{ height: `${on ? Math.max(3, height * volume * 64) : 3}px` }"></span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

// 波の形は決めておく（描くたびに変わらないように）
const heights = Array.from({ length: 24 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45)));

const valueOf = useSampleValue();
const on = computed(() => valueOf<boolean>('soundOn'));
const volume = computed(() => valueOf<number>('soundVol'));
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	gap: 22px;
	zoom: var(--st-zoom, 1);
}

.face {
	position: relative;
	flex: none;

	> img {
		display: block;
		width: 64px;
		height: 64px;
		border-radius: 50%;
		background: var(--hl-panel);
		object-fit: cover;
	}
}

.speaker {
	position: absolute;
	right: -8px;
	bottom: -4px;
	display: grid;
	place-items: center;
	width: 28px;
	height: 28px;
	border-radius: 50%;
	background: var(--st-color);
	color: var(--hl-on-accent);
	font-size: 16px;
	line-height: 1;
}

.wave {
	display: flex;
	align-items: center;
	gap: 4px;
	height: 70px;

	> span {
		width: 4px;
		border-radius: 2px;
		background: var(--st-color);
		transition: height .2s;
	}

	&[data-off='true'] > span {
		background: var(--hl-line2);
	}
}
</style>
