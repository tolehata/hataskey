<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 動きと操作と言語の見本。part で出す物が変わる。画面のアニメーションをオフにすると、タブの切り替えと動く画像が止まる -->
<template>
<div v-if="part === 'motion'" :class="$style.root" data-part="motion">
	<div :class="$style.tabs" :data-moving="animation">
		<span v-for="n in 5" :key="n" :class="$style.tab"></span>
		<span :class="$style.pill"></span>
	</div>
	<span :class="$style.face">
		<img :src="hatakyuAssetUrl('waving')" alt="" :class="$style.mascot" :data-playing="playing">
		<i :class="[$style.badge, IMAGE_ICONS[images]]" aria-hidden="true"></i>
	</span>
	<span :class="$style.mfm" :data-moving="mfm" aria-hidden="true">
		<i class="ti ti-palette"></i>
	</span>
</div>
<div v-else-if="part === 'control'" :class="$style.root" data-part="control">
	<span :class="$style.gesture" :data-on="swipe"><i class="ti ti-arrows-horizontal" aria-hidden="true"></i></span>
	<span :class="$style.phone">
		<img :src="hatakyuAssetUrl('waving')" alt="">
	</span>
	<span :class="$style.gesture" :data-on="pull"><i class="ti ti-arrow-down" aria-hidden="true"></i></span>
</div>
<div v-else :class="$style.root" data-part="lang">
	<span :class="$style.greet">
		<img :src="hatakyuAssetUrl('waving')" alt="">
		<b :lang="lang">{{ lang }}</b>
	</span>
	<span :class="$style.globe" :data-half="region" aria-hidden="true"><i class="ti ti-world"></i></span>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

defineProps<{
	part: 'motion' | 'control' | 'lang';
}>();

const IMAGE_ICONS: Record<string, string> = {
	always: 'ti ti-player-play',
	interaction: 'ti ti-hand-finger',
	inactive: 'ti ti-clock-play',
	never: 'ti ti-player-pause',
};

const valueOf = useSampleValue();
const animation = computed(() => valueOf<boolean>('animation'));
const images = computed(() => valueOf<string>('animImages'));
/** 動く画像は、再生しない以外なら動く（見本は、いつ再生するかを分けない） */
const playing = computed(() => animation.value && images.value !== 'never');
const mfm = computed(() => animation.value && valueOf<boolean>('animMfm'));
const swipe = computed(() => valueOf<boolean>('swipe') || valueOf<boolean>('tabSwipe'));
const pull = computed(() => valueOf<boolean>('pull'));
const lang = computed(() => valueOf<string>('lang'));
const region = computed(() => valueOf<string>('region'));
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 26px;
	zoom: var(--st-zoom, 1);
}

.tabs {
	position: relative;
	display: flex;
	gap: 8px;
	padding: 8px;
	border-radius: 14px;
	background: var(--hl-panel);
}

.tab {
	width: 34px;
	height: 34px;
	border-radius: 10px;
	background: var(--hl-line2);
}

.pill {
	position: absolute;
	top: 8px;
	left: 8px;
	width: 34px;
	height: 34px;
	border-radius: 10px;
	background: var(--st-color);
	opacity: .85;

	[data-moving='true'] > & {
		animation: slide 2.4s ease-in-out infinite alternate;
	}
}

@keyframes slide {
	to {
		translate: 168px 0;
	}
}

.face {
	position: relative;
	flex: none;
}

.mascot {
	display: block;
	width: 64px;
	height: 64px;
	border-radius: 50%;
	background: var(--hl-panel);
	object-fit: cover;

	&[data-playing='true'] {
		animation: sway 1.6s ease-in-out infinite alternate;
	}
}

@keyframes sway {
	to {
		rotate: 8deg;
	}
}

.badge {
	position: absolute;
	right: -8px;
	bottom: -4px;
	display: grid;
	place-items: center;
	width: 26px;
	height: 26px;
	border-radius: 50%;
	background: var(--hl-bg);
	color: var(--st-color);
	font-size: 15px;
}

.mfm {
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	border-radius: 14px;
	background: var(--hl-panel);
	color: var(--st-color);
	font-size: 22px;

	&[data-moving='true'] > i {
		animation: spin 2.2s linear infinite;
	}
}

@keyframes spin {
	to {
		rotate: 360deg;
	}
}

.gesture {
	display: grid;
	place-items: center;
	width: 56px;
	height: 46px;
	border-radius: 14px;
	background: var(--hl-panel);
	color: var(--hl-muted);
	font-size: 22px;
	opacity: .5;
	transition: opacity .2s, color .2s;

	&[data-on='true'] {
		color: var(--st-color);
		opacity: 1;
	}
}

.phone {
	display: grid;
	place-items: center;
	width: 92px;
	height: 150px;
	border: 2px solid var(--hl-line2);
	border-radius: 18px;
	background: var(--hl-panel);

	> img {
		width: 48px;
		height: 48px;
		border-radius: 50%;
		object-fit: cover;
	}
}

.greet {
	display: grid;
	justify-items: center;
	gap: 8px;

	> img {
		width: 64px;
		height: 64px;
		border-radius: 50%;
		background: var(--hl-panel);
		object-fit: cover;
	}

	> b {
		padding: 8px 16px;
		border-radius: 14px;
		background: var(--hl-panel);
		font-size: 15px;
	}
}

.globe {
	position: relative;
	display: grid;
	place-items: center;
	width: 84px;
	height: 84px;
	overflow: hidden;
	border-radius: 50%;
	background: var(--hl-panel);
	color: var(--hl-muted);
	font-size: 34px;

	// 選んだ半球を塗る
	&::before {
		content: '';
		position: absolute;
		inset: 0 0 50%;
		background: color-mix(in oklab, var(--st-color) 28%, transparent);
	}

	&[data-half='S']::before {
		inset: 50% 0 0;
	}

	> i {
		position: relative;
	}
}
</style>
