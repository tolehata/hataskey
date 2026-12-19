<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	「？」の見本。ほかのサーバーのノートに付いた、ほかのサーバーの絵文字のリアクション。
	このサーバーに同じ名前の絵文字があれば、押して同じリアクションを付けられる（付けた形を見せる）。
	押せるかは、このサーバーの絵文字の一覧で決まるので、本物の部品では見本の絵文字を用意できない
-->
<template>
<div :class="$style.root">
	<div :class="$style.head">
		<img :src="avatar" alt="" :class="$style.avatar"/>
		<b>{{ sample.jiro }}</b>
		<span :class="$style.acct">@jiro@other.example</span>
	</div>
	<p :class="$style.text">{{ sample.sky }}</p>
	<div :class="$style.reactions">
		<span :class="[$style.reaction, on ? $style.reacted : $style.locked]">
			<img :src="emoji" alt="" :class="$style.emoji"/>
			<span>{{ on ? 4 : 3 }}</span>
			<i :class="[on ? 'ti ti-pointer' : 'ti ti-pointer-off', $style.pointer]" aria-hidden="true"></i>
		</span>
		<span :class="$style.reaction"><MkEmoji emoji="❤" :normal="true"/><span>2</span></span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

defineProps<{
	on: boolean;
}>();

const sample = i18n.ts._hata._settingsHub._sample;
const avatar = hatakyuAssetUrl('vacation');
const emoji = hatakyuAssetUrl('heartHands');
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	width: 360px;
	padding: 18px 20px 22px;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	zoom: var(--help-zoom);
}

.head {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 15px;
	white-space: nowrap;
}

.avatar {
	width: 34px;
	height: 34px;
	border-radius: 50%;
	background: var(--MI_THEME-bg);
	object-fit: cover;
}

.acct {
	overflow: hidden;
	color: color-mix(in srgb, var(--MI_THEME-fg) 55%, transparent);
	font-size: 13px;
	text-overflow: ellipsis;
}

.text {
	margin: 10px 0 14px;
	font-size: 15px;
}

.reactions {
	display: flex;
	gap: 8px;
}

// リアクションの並び（MkReactionsViewer）と同じ形
.reaction {
	position: relative;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	height: 34px;
	padding: 0 10px;
	border-radius: 8px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 7%, transparent);
	font-size: 15px;
	font-weight: bold;
}

.locked {
	opacity: .6;
}

.reacted {
	color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, transparent);
	box-shadow: inset 0 0 0 1px var(--MI_THEME-accent);
}

.emoji {
	width: 24px;
	height: 24px;
	object-fit: contain;
}

.pointer {
	position: absolute;
	right: -12px;
	bottom: -14px;
	color: var(--MI_THEME-fg);
	font-size: 22px;
	font-weight: normal;
	filter: drop-shadow(0 1px 1px var(--MI_THEME-panel));
}
</style>
