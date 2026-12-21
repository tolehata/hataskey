<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ヘッダー画像の上に重なる、すりガラスの札とウィジェット -->
<template>
<div :class="$style.root">
	<div v-if="sky" :class="$style.picture" data-picture>
		<HataBambuSky :time="sky"/>
	</div>
	<div v-else :class="$style.picture" :data-on="background" data-picture>
		<img :src="hatakyuAssetUrl('vacation')" alt="">
		<img :src="hatakyuAssetUrl('wateringFlower')" alt="">
	</div>
	<MiniNote person="waving" :name="sample.taro" :class="[$style.glass, $style.note]" :style="surface">{{ sample.sky }}</MiniNote>
	<div :class="[$style.glass, $style.widget]" :style="surface" :data-border="valueOf<boolean>('widgetBorder')">
		<img v-if="valueOf<boolean>('hatakyuIcon')" :src="hatakyuAssetUrl('checkingTime')" alt="">
		<i v-else class="ti ti-clock" aria-hidden="true"></i>
		<span :class="$style.lines"><span></span><span></span></span>
	</div>
	<div :class="$style.effects">
		<i v-for="{ key, icon } in effects" :key="key" :class="icon" :data-effect="key" aria-hidden="true"></i>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import MiniNote from './MiniNote.vue';
import { useSampleValue } from './use-sample-value.js';
import type { BackgroundPlace } from '@/settings/defs/look.js';
import HataBambuSky from '@/components/HataBambuSky.vue';
import { activeBambuSky } from '@/theme/bambu-theme.js';
import { i18n } from '@/i18n.js';
import { currentUiId } from '@/settings/current-ui.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const sample = i18n.ts._hata._settingsHub._sample;
const valueOf = useSampleValue();
const ui = currentUiId();

const sky = computed(() => ui === 'simple' ? activeBambuSky(valueOf('glassTheme')) : null);
const background = computed(() => valueOf<BackgroundPlace[]>('bgAt').includes('tl'));

/** 札の不透明度（%）。UI S は 2 段階、Hataskey UI はすりガラス効果がオフなら透けない */
const opacity = computed(() => {
	if (ui === 's') return valueOf('sGlass') === 'dense' ? 85 : 60;
	return ui === 'simple' && !valueOf<boolean>('glass') ? 100 : valueOf<number>('glassOpacity');
});

const surface = computed(() => ({
	'--opacity': `${opacity.value}%`,
	'--blur': valueOf<boolean>('blur') ? '10px' : '0px',
}));

const effects = computed(() => [
	{ key: 'weatherFx', icon: 'ti ti-cloud-rain' },
	{ key: 'seasonal', icon: 'ti ti-flower' },
].filter(({ key }) => valueOf<boolean>(key)));
</script>

<style lang="scss" module>
.root {
	align-self: center;
	position: relative;
	width: 420px;
	height: 184px;
	zoom: var(--st-zoom, 1);
}

.picture {
	position: absolute;
	inset: 0;
	display: flex;
	justify-content: space-around;
	overflow: clip;
	border-radius: 22px;
	background: var(--st-soft);
	transition: background .3s;

	> img {
		width: 184px;
		height: 184px;
		object-fit: contain;
		transition: opacity .3s;
	}

	&[data-on='false'] {
		background: var(--hl-panel2);

		> img {
			opacity: 0;
		}
	}
}

// MiniNote の地と幅より優先する
.root > .glass {
	position: absolute;
	border: 1px solid var(--hl-line);
	background: color-mix(in srgb, var(--hl-panel) var(--opacity), transparent);
	backdrop-filter: blur(var(--blur));
}

.root > .note {
	top: 26px;
	left: 22px;
	width: 290px;
	font-size: 12.5px;
}

.root > .widget {
	right: 22px;
	bottom: 20px;
	display: flex;
	align-items: center;
	gap: 12px;
	box-sizing: border-box;
	width: 190px;
	height: 72px;
	padding: 10px 14px;
	border-radius: 16px;

	> img {
		flex: none;
		width: 44px;
		height: 44px;
		object-fit: contain;
	}

	> i {
		flex: none;
		width: 44px;
		font-size: 28px;
		text-align: center;
	}

	&[data-border='true'] {
		border-color: var(--hl-accent);
	}
}

.lines {
	flex: 1;
	display: grid;
	gap: 8px;

	> span {
		height: 7px;
		border-radius: 4px;
		background: var(--hl-line2);

		&:last-child {
			width: 65%;
		}
	}
}

.effects {
	position: absolute;
	bottom: 20px;
	left: 26px;
	display: flex;
	gap: 10px;
	color: var(--st-color);
	font-size: 26px;
}
</style>
