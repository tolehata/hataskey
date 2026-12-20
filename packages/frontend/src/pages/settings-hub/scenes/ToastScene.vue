<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 画面の四隅の 1 つに、通知のポップアップが 3 つ並ぶ。位置と並べる方向で動く -->
<template>
<div :class="$style.root">
	<div :class="$style.screen">
		<div :class="$style.stack" :data-pos="pos" :data-axis="axis">
			<span v-for="n in 3" :key="n" :class="$style.toast"><img :src="hatakyuAssetUrl('waving')" alt=""><span></span></span>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const valueOf = useSampleValue();
const pos = computed(() => valueOf<string>('toastPos'));
const axis = computed(() => valueOf<string>('toastAxis'));
</script>

<style lang="scss" module>
.root {
	zoom: var(--st-zoom, 1);
}

.screen {
	position: relative;
	box-sizing: border-box;
	width: 252px;
	height: 150px;
	border-radius: 16px;
	background: var(--hl-panel);
}

.stack {
	position: absolute;
	display: flex;
	gap: 6px;
	transition: inset .2s;

	&[data-axis='vertical'] {
		flex-direction: column;
	}

	&[data-axis='horizontal'] {
		flex-direction: row;
	}

	&[data-pos='leftTop'] {
		inset: 10px auto auto 10px;
	}

	&[data-pos='rightTop'] {
		inset: 10px 10px auto auto;
	}

	&[data-pos='leftBottom'] {
		inset: auto auto 10px 10px;
	}

	&[data-pos='rightBottom'] {
		inset: auto 10px 10px auto;
	}
}

.toast {
	display: flex;
	align-items: center;
	gap: 6px;
	box-sizing: border-box;
	width: 76px;
	height: 28px;
	padding: 0 8px;
	border-radius: 10px;
	background: var(--hl-bg);

	> img {
		flex: none;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		object-fit: cover;
	}

	> span {
		flex: 1;
		height: 5px;
		border-radius: 3px;
		background: var(--hl-line2);
	}

	&:first-child {
		outline: 1.5px solid var(--st-color);
	}
}
</style>
