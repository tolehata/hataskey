<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 大きな 1 字とノート。書体と太さは、実際の画面（html）から受け継ぐ -->
<template>
<div :class="$style.root">
	<span :class="$style.glyph">{{ copy.glyph }}</span>
	<div :class="$style.note"><NoteScene :samples="['lunch']"/></div>
</div>
</template>

<script lang="ts" setup>
import NoteScene from './NoteScene.vue';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._settingsHub._look._sample;
</script>

<style lang="scss" module>
// 設定の画面の文字は大きさを決めてあるので、見本だけを html の文字の大きさに戻す。ノートの中はこれを基準に決まるので、ほかで拡大しない
.root {
	align-self: center;
	display: flex;
	align-items: center;
	gap: 20px;
	font-size: 1rem;
	font-weight: 400;

	:global(html.useBoldFont) & {
		font-weight: bold;
	}
}

.glyph {
	flex: none;
	width: calc(112px * var(--st-zoom, 1));
	color: var(--st-color);
	font-size: calc(4.4rem * var(--st-zoom, 1));
	line-height: 1.2;
	text-align: center;
}

.note > div {
	margin-top: 0;
}
</style>
