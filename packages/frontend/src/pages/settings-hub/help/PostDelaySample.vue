<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	「？」の見本の、投稿のボタン。見た目は本物の部品（MkHataPostSubmitVisual）で、数えている間は取り消しの × が横に出る。
	数えるのは投稿フォームの中の状態なので、フォームごと描かず、ボタンの所だけを描く
-->
<template>
<div :class="$style.root">
	<p :class="$style.text">{{ copy.lunch }}</p>
	<div :class="$style.bar">
		<i class="ti ti-photo-plus" aria-hidden="true"></i>
		<i class="ti ti-mood-happy" aria-hidden="true"></i>
		<i class="ti ti-at" aria-hidden="true"></i>
		<span :class="$style.space"></span>
		<span v-if="on" :class="$style.cancel"><i class="ti ti-x" aria-hidden="true"></i></span>
		<span :class="$style.submit">
			<MkHataPostSubmitVisual :state="on ? 'countdown' : 'idle'" :idleText="i18n.ts.note" idleIcon="ti ti-arrow-up" :countdownSeconds="5" :iconOnly="true"/>
		</span>
	</div>
</div>
</template>

<script lang="ts" setup>
import MkHataPostSubmitVisual from '@/components/MkHataPostSubmitVisual.vue';
import { i18n } from '@/i18n.js';

defineProps<{
	on: boolean;
}>();

const copy = i18n.ts._hata._settingsHub._sample;
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	width: 360px;
	padding: 18px 18px 14px;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	zoom: var(--help-zoom);
}

.text {
	margin: 0 0 34px;
	font-size: 15px;
}

.bar {
	display: flex;
	align-items: center;
	gap: 14px;
	color: color-mix(in srgb, var(--MI_THEME-fg) 55%, transparent);
	font-size: 19px;
}

.space {
	flex: 1;
}

.cancel {
	display: grid;
	width: 34px;
	height: 34px;
	place-items: center;
	border-radius: 999px;
	color: var(--MI_THEME-fg);
	background: color-mix(in srgb, var(--MI_THEME-fg) 9%, transparent);
	font-size: 16px;
}

// 投稿フォームの丸いボタン（MkPostForm の submitInner）と同じ形
.submit {
	display: flex;
	width: 52px;
	height: 34px;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
	color: var(--MI_THEME-fgOnAccent);
	background: var(--MI_THEME-accent);
	font-size: 18px;
	font-weight: bold;
	line-height: 1;
}
</style>
