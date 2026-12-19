<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 「？」の見本。入力した言葉の下に、合う絵文字の候補が出る。絵文字は本物の部品（MkEmoji）で描く -->
<template>
<div :class="$style.root">
	<div :class="$style.field">{{ copy.word }}<span :class="$style.caret"></span></div>
	<div v-if="on" :class="$style.list">
		<span v-for="emoji in EMOJIS" :key="emoji" :class="$style.item"><MkEmoji :emoji="emoji" :normal="true"/></span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';

defineProps<{
	on: boolean;
}>();

const EMOJIS = ['🐈', '🐱', '😺', '🐾'];
const copy = i18n.ts._hata._settingsHub._help._sample;
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	width: 360px;
	height: 200px;
	padding: 22px 20px;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	zoom: var(--help-zoom);
}

.field {
	display: flex;
	align-items: center;
	font-size: 17px;
}

.caret {
	width: 2px;
	height: 1.2em;
	margin-left: 2px;
	background: var(--MI_THEME-accent);
}

// 入力の補完（MkAutocomplete）と同じく、浮いた板に並べる
.list {
	display: flex;
	gap: 4px;
	width: fit-content;
	margin-top: 10px;
	padding: 6px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 12px;
	background: var(--MI_THEME-popup);
	box-shadow: 0 6px 20px rgba(0, 0, 0, .12);
}

.item {
	display: grid;
	width: 40px;
	height: 40px;
	place-items: center;
	border-radius: 8px;
	font-size: 24px;

	&:first-child {
		background: color-mix(in srgb, var(--MI_THEME-accent) 14%, transparent);
	}
}
</style>
