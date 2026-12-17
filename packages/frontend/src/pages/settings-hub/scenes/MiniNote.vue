<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 小さなノート。本文の代わりに線を引く -->
<template>
<div :class="$style.root">
	<img :src="hatakyuAssetUrl(person)" alt="">
	<div :class="$style.body">
		<b>{{ name }}<i v-if="bot" class="ti ti-robot" aria-hidden="true"></i></b>
		<slot><span></span></slot>
	</div>
</div>
</template>

<script lang="ts" setup>
import type { HatakyuAssetKey } from '@/utility/hatakyu-asset-table.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

defineProps<{
	person: HatakyuAssetKey;
	name: string;
	bot?: boolean;
}>();
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	gap: 12px;
	box-sizing: border-box;
	width: 360px;
	padding: 10px 16px;
	border-radius: 18px;
	background: var(--hl-panel);

	> img {
		flex: none;
		width: 38px;
		height: 38px;
		border-radius: 50%;
		background: var(--st-soft);
		object-fit: cover;
	}
}

.body {
	flex: 1;
	display: grid;
	gap: 7px;
	min-width: 0;

	> b {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 12px;
		line-height: 1.2;
	}

	> span {
		width: 75%;
		height: 7px;
		border-radius: 4px;
		background: var(--hl-line2);
	}
}
</style>
