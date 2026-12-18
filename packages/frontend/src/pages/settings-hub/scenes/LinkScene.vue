<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 連携と拡張の見本。part で出す物が変わる。hata は、外部アカウントとコンカレントの線が、利用している間だけつながる -->
<template>
<div v-if="part === 'hata'" :class="$style.root" data-part="hata">
	<span :class="$style.service" :data-on="externalOn" data-service="external"><b>Mi</b></span>
	<span :class="$style.wire" :data-on="externalOn"></span>
	<img :src="hatakyuAssetUrl('waving')" alt="" :class="$style.me">
	<span :class="$style.wire" :data-on="concrntOn"></span>
	<span :class="$style.service" :data-on="concrntOn" data-service="concrnt"><img src="/client-assets/concrnt/mark.svg" alt=""></span>
</div>
<div v-else-if="part === 'api'" :class="$style.root" data-part="api">
	<img :src="hatakyuAssetUrl('computerChat')" alt="" :class="$style.me">
	<span :class="$style.stack">
		<span v-for="icon in API_ICONS" :key="icon" :class="$style.chip"><i :class="icon" aria-hidden="true"></i></span>
	</span>
</div>
<div v-else :class="$style.root" data-part="ext">
	<img :src="hatakyuAssetUrl('wrenchAlt')" alt="" :class="$style.me">
	<span :class="$style.stack">
		<span :class="$style.chip"><i class="ti ti-puzzle" aria-hidden="true"></i></span>
		<span :class="$style.chip" :data-on="devMode"><i class="ti ti-code" aria-hidden="true"></i></span>
	</span>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

defineProps<{
	part: 'api' | 'ext' | 'hata';
}>();

const API_ICONS = ['ti ti-apps', 'ti ti-key', 'ti ti-webhook'];

const valueOf = useSampleValue();
const externalOn = computed(() => valueOf<boolean>('extOn'));
const concrntOn = computed(() => valueOf<boolean>('ccOn'));
const devMode = computed(() => valueOf<boolean>('devMode'));
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 14px;
	zoom: var(--st-zoom, 1);
}

.me {
	flex: none;
	width: 72px;
	height: 72px;
	border-radius: 50%;
	background: var(--hl-panel);
	object-fit: cover;
}

.service {
	display: grid;
	flex: none;
	place-items: center;
	width: 52px;
	height: 52px;
	box-sizing: border-box;
	border: 2px solid var(--hl-line2);
	border-radius: 16px;
	background: var(--hl-panel);
	color: var(--hl-muted);
	transition: border-color .2s, color .2s;

	> b {
		font-size: 17px;
	}

	> img {
		width: 26px;
		height: 26px;
		opacity: .5;
	}

	&[data-on='true'] {
		border-color: var(--st-color);
		color: var(--st-color);

		> img {
			opacity: 1;
		}
	}
}

.wire {
	width: 44px;
	height: 0;
	border-top: 2px dashed var(--hl-line2);
	transition: border-color .2s;

	&[data-on='true'] {
		border-top-style: solid;
		border-top-color: var(--st-color);
	}
}

.stack {
	display: grid;
	gap: 8px;
}

.chip {
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 12px;
	background: var(--hl-panel);
	color: var(--hl-muted);
	font-size: 20px;

	&[data-on='true'] {
		color: var(--st-color);
	}
}
</style>
