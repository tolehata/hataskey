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
import { inject } from 'vue';
import { sceneFrameKey } from './frame.js';
import { sampleNote } from './sample-notes.js';
import MkMediaList from '@/components/MkMediaList.vue';

const files = sampleNote('image', inject(sceneFrameKey)!.openedAt).files ?? [];
</script>

<style lang="scss" module>
@use '../settings-hub.scss' as hub;

.root {
	display: flex;
	align-items: center;
	gap: 14px;
	height: 100%;
	color: var(--MI_THEME-fg);
}

// 2:3 の画像が、見出しの高さ（232px、スマホは 176px）に収まる幅
.media {
	width: 136px;
}

@include hub.phone {
	.root {
		zoom: .8;
	}
}
</style>
