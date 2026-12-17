<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ふつうの画像と、センシティブな画像。1 枚のときの高さが分かるように、1 枚ずつ並べる -->
<template>
<div :class="$style.root">
	<MkMediaList v-for="file in files" :key="file.id" :class="$style.media" :mediaList="[file]"/>
</div>
</template>

<script lang="ts" setup>
import { sampleNote } from './sample-notes.js';
import MkMediaList from '@/components/MkMediaList.vue';

const files = sampleNote('image').files ?? [];
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	gap: 14px;
	height: 100%;
	color: var(--MI_THEME-fg);
	zoom: var(--st-zoom, 1);
}

.media {
	width: 190px;
}
</style>
