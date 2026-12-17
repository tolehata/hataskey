<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 移行の前と後のアカウントの間に、今のアカウントを置く -->
<template>
<div :class="$style.root">
	<img :src="hatakyuAssetUrl('vacation')" alt="" :class="$style.other">
	<i class="ti ti-chevron-right" :class="$style.arrow" aria-hidden="true"></i>
	<MkAvatar v-if="me != null" :user="me" :class="$style.me"/>
	<i class="ti ti-chevron-right" :class="$style.arrow" aria-hidden="true"></i>
	<img :src="hatakyuAssetUrl('handingInviteCode')" alt="" :class="$style.other">
</div>
</template>

<script lang="ts" setup>
import { useSampleMe } from './use-sample-me.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const me = useSampleMe();
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	gap: 18px;
	zoom: var(--st-zoom, 1);
}

.other {
	width: 60px;
	height: 60px;
	border-radius: 50%;
	background: var(--hl-panel);
	object-fit: cover;
	opacity: .75;
}

.me {
	width: 88px;
	height: 88px;
	border-radius: 50%;
	box-shadow: 0 0 0 4px var(--st-soft), 0 0 0 7px var(--st-color);
}

.arrow {
	color: var(--st-color);
	font-size: 22px;
}
</style>
