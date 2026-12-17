<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- UI の画面の縮図。名前は隣に字で出すので、読み上げには出さない。part は、場所を線で囲む部品 -->
<template>
<span :class="$style.root">
	<img :src="`/client-assets/settings/${file}.jpg`" alt="" width="480" height="322" draggable="false" :class="$style.image">
	<span
		v-for="mark in shownMarks"
		:key="mark.name"
		:class="$style.mark"
		:style="{ left: `${mark.box[0]}%`, top: `${mark.box[1]}%`, width: `${mark.box[2]}%`, height: `${mark.box[3]}%` }"
		:data-part="mark.name"
		:data-on="mark.on"
	></span>
</span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { UiId } from '@/settings/types.js';
import { store } from '@/store.js';

type Part = 'tabs' | 'menu' | 'widget' | 'rss' | 'clock' | 'online';

const props = defineProps<{
	ui: UiId;
	part?: string;
	/** いくつも囲むとき。オフの部品は破線にする */
	marks?: Partial<Record<Part, boolean>>;
}>();

/** 画像の中の場所（%）。左・上・幅・高さ */
const boxes: Readonly<Record<UiId, Partial<Record<Part, readonly [number, number, number, number]>>>> = {
	simple: { tabs: [24, 1.5, 43.5, 6], menu: [.8, 1.2, 16, 97], widget: [73, 8, 26.2, 91], rss: [17.5, 8, 54.5, 8], clock: [73, 8, 26.2, 15], online: [52, 8, 19.5, 8] },
	s: { tabs: [70.6, 29, 4.2, 70], menu: [.8, 1.2, 4.4, 97], widget: [75, 1.2, 24.2, 97.6], rss: [7.5, 84, 64, 14] },
	c: { menu: [.8, 1.2, 19, 97], widget: [77.4, 1.2, 21.8, 97.6] },
	v: {},
	misskey: { tabs: [26.5, 1.2, 35, 5], menu: [.8, 1.2, 18.4, 97], widget: [73, 6, 26.2, 93], rss: [20, 91, 79.2, 8] },
};

// UI V の画面は、テーマで変わらない
const file = computed(() => props.ui === 'v' ? 'ui-v' : `ui-${props.ui}-${store.r.darkMode.value ? 'dark' : 'light'}`);
const shownMarks = computed(() => Object.entries(props.marks ?? (props.part == null ? {} : { [props.part]: true })).flatMap(([name, on]) => {
	const box = boxes[props.ui][name as Part];
	return box == null ? [] : [{ name, on, box }];
}));
</script>

<style lang="scss" module>
.root {
	position: relative;
	display: block;
	width: 100%;
	height: 100%;
}

.image {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: cover;
}

// 明るい画面でも暗い画面でも見えるように、地の色で縁を付ける
.mark {
	position: absolute;
	box-sizing: border-box;
	border: 2px solid var(--hl-accent);
	border-radius: 6px;
	outline: 1px solid var(--hl-panel);

	&[data-on='false'] {
		border-color: var(--hl-muted);
		border-style: dashed;
	}
}
</style>
