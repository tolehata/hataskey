<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- アプリの名前を、そのアプリのロゴの字（Righteous）で出す。後ろ半分の色は、アプリの色を今の文字の色に寄せる -->
<template>
<span :class="$style.name" :data-app-name="app">{{ parts.head }}<b>{{ parts.tail }}</b></span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { hataAppNames } from '@/utility/hata-app-brand.js';
import type { HataApp } from '@/utility/hata-app-brand.js';

const props = defineProps<{ app: HataApp }>();
const parts = computed(() => hataAppNames[props.app]);
</script>

<style lang="scss" module>
@font-face {
	font-family: 'HataAppRighteous';
	font-style: normal;
	font-weight: 400;
	font-display: swap;
	src: url('/client-assets/Righteous-Regular.woff2') format('woff2');
}

.name {
	font-family: 'HataAppRighteous', Righteous, system-ui, sans-serif;
	font-weight: 400;
	font-size: 1.06em;
	font-synthesis: none;
	white-space: nowrap;

	> b {
		font: inherit;
		color: var(--app-name-tail, inherit);
	}

	&[data-app-name='hatask'] { --app-name-tail: color-mix(in oklab, #8a6200 88%, currentColor); }
	&[data-app-name='hatady'] { --app-name-tail: color-mix(in oklab, #1d7457 88%, currentColor); }
	&[data-app-name='hatafeed'] { --app-name-tail: color-mix(in oklab, #2c64a0 88%, currentColor); }
}

/* 選んでいるタブや暗い地では、色を付けずに字の色のまま */
:global([aria-current='page']) .name > b,
:global(html[data-color-scheme='dark']) .name > b {
	color: inherit;
}
</style>
