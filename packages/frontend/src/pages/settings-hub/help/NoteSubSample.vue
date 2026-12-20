<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	「？」の見本の、ノートの詳細の返信の欄。並べ方は MkNoteSub と同じで、本文とボタンは本物の部品（MkSubNoteContent）。
	MkNoteSub は、描いたあとにも設定を読み直すので、ボタンの有無は本文の部品に直に渡す
-->
<template>
<div :class="$style.root">
	<MkAvatar :class="$style.avatar" :user="sample.user"/>
	<div :class="$style.body">
		<MkNoteHeader :note="sample" :mini="true" :showTicker="false"/>
		<MkSubNoteContent :note="sample" :mock="true" :showSubNoteFooterButton="on"/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { sampleNote } from '../scenes/sample-notes.js';
import MkNoteHeader from '@/components/MkNoteHeader.vue';
import MkSubNoteContent from '@/components/MkSubNoteContent.vue';

defineProps<{
	on: boolean;
}>();

const sample = sampleNote('lunch', Date.now());
</script>

<style lang="scss" module>
// MkNoteSub の .root・.avatar と同じ形
.root {
	display: flex;
	box-sizing: border-box;
	width: 360px;
	padding: 22px 24px;
	border-radius: 16px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-size: .9em;
	zoom: var(--help-zoom);
}

.avatar {
	flex-shrink: 0;
	width: 48px;
	height: 48px;
	margin: 0 12px 0 0;
	border-radius: 8px;
}

.body {
	flex: 1;
	min-width: 0;
}
</style>
