<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 「Hataskeyアプリ」の見本。part で出すアプリが変わる。アプリの画面は写さず、図にする（設計書 2） -->
<template>
<div :class="$style.root" :data-part="part">
	<img :src="hatakyuAssetUrl(FACES[part])" alt="" :class="$style.me">
	<div v-if="part === 'hatask'" :class="$style.card">
		<span :class="$style.head"><HataAppMark app="hatask" :size="22"/><span :class="$style.week"><u v-for="day in 7" :key="day" :data-today="day === 3"></u></span></span>
		<span v-for="(width, i) in [78, 56, 66]" :key="i" :class="$style.line"><i :class="i === 0 ? 'ti ti-square-check' : 'ti ti-square'" aria-hidden="true"></i><u :style="{ width: `${width}%` }"></u></span>
	</div>
	<div v-else-if="part === 'hatady'" :class="$style.card">
		<span :class="$style.head"><HataAppMark app="hatady" :size="22"/></span>
		<span :class="$style.bars"><u v-for="(height, i) in [40, 66, 30, 82, 54, 96, 72]" :key="i" :style="{ height: `${height}%` }"></u></span>
	</div>
	<div v-else-if="part === 'hatafeed'" :class="$style.card">
		<span :class="$style.head"><HataAppMark app="hatafeed" :size="22"/></span>
		<span v-for="[icon, width, done] in FEEDS" :key="icon" :class="$style.line"><i :class="icon" aria-hidden="true"></i><u :style="{ width: `${width}%` }"></u><i :class="[$style.state, done ? 'ti ti-circle-check' : 'ti ti-progress']" aria-hidden="true"></i></span>
	</div>
	<div v-else-if="part === 'quake'" :class="$style.card">
		<svg :class="$style.wave" viewBox="0 0 240 60" aria-hidden="true"><path d="M0 30H64l4-6 4 12 5-22 5 34 6-44 6 52 6-40 5 26 5-16 4 8 4-6H240"/></svg>
		<span :class="$style.levels"><u v-for="level in 7" :key="level" :style="{ height: `${24 + level * 9}%` }"></u></span>
	</div>
	<div v-else :class="$style.say">
		<i class="ti ti-message-circle" aria-hidden="true"></i><u></u><u></u>
	</div>
</div>
</template>

<script lang="ts" setup>
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import type { HatakyuAssetKey } from '@/utility/hatakyu-asset-table.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

type AppsPart = 'hatask' | 'hatady' | 'hatafeed' | 'quake' | 'mascot';

defineProps<{
	part: AppsPart;
}>();

const FACES: Record<AppsPart, HatakyuAssetKey> = {
	hatask: 'usingHatask',
	hatady: 'usingHatady',
	hatafeed: 'drawingIssue',
	quake: 'umbrellaRain',
	mascot: 'waving',
};

/** ご意見・不具合・質問の札。最初の 1 つだけ済み */
const FEEDS = [['ti ti-bulb', 78, true], ['ti ti-bug', 60, false], ['ti ti-message', 70, false]] as const;
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 18px;
	zoom: var(--st-zoom, 1);
}

.me {
	flex: none;
	width: 88px;
	height: 88px;
	object-fit: contain;
}

.root[data-part='mascot'] .me {
	width: 120px;
	height: 120px;
}

.card {
	display: grid;
	align-content: start;
	gap: 10px;
	width: 220px;
	height: 132px;
	box-sizing: border-box;
	padding: 14px 16px;
	border-radius: 18px;
	background: var(--hl-panel);
	color: var(--st-color);
}

.head {
	display: flex;
	align-items: center;
	gap: 10px;
}

.week {
	display: flex;
	gap: 5px;
	margin-left: auto;

	> u {
		width: 12px;
		height: 12px;
		border-radius: 4px;
		background: var(--hl-line2);

		&[data-today='true'] {
			background: var(--st-color);
		}
	}
}

.line {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 16px;

	> u {
		height: 8px;
		border-radius: 4px;
		background: var(--hl-line2);
	}
}

.state {
	margin-left: auto;
}

.bars,
.levels {
	display: flex;
	align-items: flex-end;
	gap: 8px;
	height: 64px;

	> u {
		flex: 1;
		border-radius: 5px 5px 2px 2px;
		background: var(--st-color);
		opacity: .75;
	}
}

.levels > u {
	opacity: .5;
}

.wave {
	width: 100%;
	height: 34px;

	> path {
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linejoin: round;
	}
}

.say {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 14px 18px;
	border-radius: 18px 18px 18px 4px;
	background: var(--hl-panel);
	color: var(--st-color);
	font-size: 20px;

	> u {
		width: 48px;
		height: 8px;
		border-radius: 4px;
		background: var(--hl-line2);
	}
}
</style>
