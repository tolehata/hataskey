<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ドライブとデータの見本。ハタキュと、その場面の物（箱・雲・書類・ほうき）が並ぶ。バックアップは、自動バックアップがオンの間だけ雲が点く -->
<template>
<div :class="$style.root" :data-part="part">
	<img :src="hatakyuAssetUrl(PERSON[part])" alt="" :class="$style.me">
	<span :class="$style.chip" :data-on="part === 'backup' ? backupOn : undefined"><i :class="ICON[part]" aria-hidden="true"></i></span>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

defineProps<{
	part: 'drive' | 'backup' | 'export' | 'cache';
}>();

const PERSON = { drive: 'packingBox', backup: 'checkingTime', export: 'unpackingBox', cache: 'wrenchAlt' } as const;
const ICON = { drive: 'ti ti-cloud', backup: 'ti ti-cloud-upload', export: 'ti ti-package', cache: 'ti ti-refresh' } as const;

const valueOf = useSampleValue();
const backupOn = computed(() => valueOf<boolean>('autoBackup'));
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 16px;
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

.chip {
	display: grid;
	place-items: center;
	width: 52px;
	height: 52px;
	border-radius: 16px;
	background: var(--hl-panel);
	color: var(--hl-muted);
	font-size: 26px;
	transition: color .2s;

	&:not([data-on='false']) {
		color: var(--st-color);
	}
}
</style>
