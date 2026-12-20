<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	「？」の見本。ノートの頭の名前が、自分だけに見える名前に替わる。
	付けた名前は利用者ごとの一覧（prefer.r の nicknameMap）から読むので、本物のノートでは見本の人に名前を付けられない
-->
<template>
<div :class="$style.root">
	<img :src="avatar" alt="" :class="$style.avatar"/>
	<div :class="$style.body">
		<div :class="$style.head">
			<b :class="$style.name">{{ on ? help.nickname : sample.taro }}</b>
			<span :class="$style.acct">@hata</span>
		</div>
		<p :class="$style.text">{{ sample.lunch }}</p>
	</div>
	<span v-if="on" :class="$style.only"><i class="ti ti-eye" aria-hidden="true"></i></span>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

defineProps<{
	on: boolean;
}>();

const sample = i18n.ts._hata._settingsHub._sample;
const help = i18n.ts._hata._settingsHub._help._sample;
const avatar = hatakyuAssetUrl('waving');
</script>

<style lang="scss" module>
.root {
	position: relative;
	display: flex;
	gap: 12px;
	box-sizing: border-box;
	width: 360px;
	padding: 20px;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	zoom: var(--help-zoom);
}

.avatar {
	width: 52px;
	height: 52px;
	flex: none;
	border-radius: 50%;
	background: var(--MI_THEME-bg);
	object-fit: cover;
}

.body {
	min-width: 0;
}

.head {
	display: flex;
	align-items: baseline;
	gap: 6px;
	white-space: nowrap;
}

.name {
	font-size: 16px;
}

.acct {
	color: color-mix(in srgb, var(--MI_THEME-fg) 55%, transparent);
	font-size: 14px;
}

.text {
	margin: 6px 0 0;
	font-size: 15px;
}

// 自分だけに見える印
.only {
	position: absolute;
	top: 18px;
	right: 18px;
	color: var(--MI_THEME-accent);
	font-size: 20px;
}
</style>
