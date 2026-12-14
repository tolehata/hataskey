<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.root, { [$style.inline]: inline, [$style.colored]: colored, [$style.mini]: mini, [$style.em]: em }]" :data-hata-loading-block="(!inline && !mini && !em) || undefined">
	<!-- 旗鯖fork: ふつうの大きさの読み込み中には印を付ける（Hataskey UI のタイムラインの切り替えで、次の TL が読み込みを終えるまで前の TL を見せておくため） -->
	<!-- 旗鯖fork(2026-12-02): ハタキュテーマ（Hatask・Hatady・HataFeed の中）では、ふつうの大きさの読み込み中だけスピナーのかわりに待っているハタキュ。
	     行の中・小さいもの・文字の大きさのものはスピナーのまま -->
	<HataKyuArt name="loadingWait" spot="loading" :when="!inline && !mini && !em">
		<!-- 旗鯖fork(2026-12-13): 季節テーマ（クリスマス・お正月）で、スピナーのかわりに玉・独楽を出すための印。ハタキュと同じく、ふつうの大きさのときだけ -->
		<div :class="$style.container" :data-season-loading="(!inline && !mini && !em) || undefined">
			<svg :class="[$style.spinner]" viewBox="0 0 50 50" xmlns="http://www.w3.org/2000/svg">
				<circle :class="[$style.path]" cx="25" cy="25" r="20" fill="none" stroke-width="6px" style="fill: none; stroke: currentColor; stroke-width: 6px;"></circle>
			</svg>
		</div>
	</HataKyuArt>
</div>
</template>

<script lang="ts" setup>
import { } from 'vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';

const props = withDefaults(defineProps<{
	static?: boolean;
	inline?: boolean;
	colored?: boolean;
	mini?: boolean;
	em?: boolean;
}>(), {
	static: false,
	inline: false,
	colored: true,
	mini: false,
	em: false,
});
</script>

<style lang="scss" module>
/* Credit to https://codepen.io/supah/pen/BjYLdW */

@keyframes spinner {
	0% {
		transform: rotate(0deg);
	}
	100% {
		transform: rotate(360deg);
	}
}

@keyframes dash {
	0% {
		stroke-dasharray: 1, 150;
		stroke-dashoffset: 0;
	}
	50% {
		stroke-dasharray: 90, 150;
		stroke-dashoffset: -35;
	}
	100% {
		stroke-dasharray: 90, 150;
		stroke-dashoffset: -124;
	}
}

.root {
	padding: 32px;
	text-align: center;
	cursor: wait;

	--size: 40px;

	&.colored {
		color: var(--MI_THEME-accent);
	}

	&.inline {
		display: inline;
		padding: 0;
		--size: 32px;
	}

	&.mini {
		padding: 16px;
		--size: 32px;
	}

	&.em {
		display: inline-block;
		vertical-align: middle;
		padding: 0;
		--size: 1em;
	}
}

.container {
	position: relative;
	width: var(--size);
	height: var(--size);
	margin: 0 auto;
}

.spinner {
	position: absolute;
	top: 0;
	left: 0;
	width: var(--size);
	height: var(--size);
	animation: spinner 2s linear infinite;
}

.path {
	stroke: var(--MI_THEME-accent);
	stroke-linecap: round;
	animation: dash 1.2s ease-in-out infinite;
}
</style>
