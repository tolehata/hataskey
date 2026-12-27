<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="root" :class="['chromatic-ignore', $style.root, { [$style.cover]: cover }]" :style="light && hide ? { backgroundColor: avgColor } : undefined" :title="title ?? ''">
	<!-- 旗鯖fork: 平均色だけでよいとき（アイコン）は img 1 枚で出す。読み込むまでの色は root の背景で塗る -->
	<img
		v-if="light"
		v-show="!hide"
		ref="img"
		:class="$style.img"
		:src="activeSrc ?? undefined"
		:title="title ?? undefined"
		:alt="alt ?? undefined"
		:data-marker="marker ?? undefined"
		loading="eager"
		decoding="async"
		draggable="false"
		tabindex="-1"
		style="-webkit-user-drag: none;"
	/>
	<TransitionGroup
		v-else
		:duration="prefer.s.animation && props.transition?.duration || undefined"
		:enterActiveClass="prefer.s.animation && props.transition?.enterActiveClass || undefined"
		:leaveActiveClass="prefer.s.animation && (props.transition?.leaveActiveClass ?? $style.transition_leaveActive) || undefined"
		:enterFromClass="prefer.s.animation && props.transition?.enterFromClass || undefined"
		:leaveToClass="prefer.s.animation && props.transition?.leaveToClass || undefined"
		:enterToClass="prefer.s.animation && props.transition?.enterToClass || undefined"
		:leaveFromClass="prefer.s.animation && props.transition?.leaveFromClass || undefined"
	>
		<MkBlurhash
			key="canvas"
			:class="$style.canvas"
			:blurhash="hash ?? null"
			:height="props.height"
			:width="props.width"
			:onlyAvgColor="props.onlyAvgColor"
			:show="hide"
		/>
		<img
			v-show="!hide"
			key="img"
			ref="img"
			:height="imgHeight ?? undefined"
			:width="imgWidth ?? undefined"
			:class="$style.img"
			:src="activeSrc ?? undefined"
			:title="title ?? undefined"
			:alt="alt ?? undefined"
			:data-marker="marker ?? undefined"
			loading="eager"
			decoding="async"
			draggable="false"
			tabindex="-1"
			style="-webkit-user-drag: none;"
		/>
	</TransitionGroup>
</div>
</template>

<script lang="ts">
// 旗鯖fork: 幅は共有の ResizeObserver 1 つで測る。1 個ずつ clientWidth を読むと、直前の部品が属性を書いた直後の
// 読み取りになって個数ぶんの強制レイアウトが起き、画面外で描画を省いているノートの中身まで計算されていた。
const measuring = new Map<Element, (width: number) => void>();
let widthObserver: ResizeObserver | undefined;

function measureWidth(el: Element, callback: (width: number) => void): () => void {
	widthObserver ??= new ResizeObserver(observed => {
		for (const { target, contentRect } of observed) {
			measuring.get(target)?.(Math.round(contentRect.width));
			stopMeasuring(target);
		}
	});
	measuring.set(el, callback);
	widthObserver.observe(el);
	return () => stopMeasuring(el);
}

function stopMeasuring(el: Element): void {
	if (measuring.delete(el)) widthObserver?.unobserve(el);
}
</script>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, useTemplateRef, watch, ref } from 'vue';
import { extractAvgColorFromBlurhash } from '@@/js/extract-avg-color-from-blurhash.js';
import { prefer } from '@/preferences.js';
import MkBlurhash from '@/components/MkBlurhash.vue';
import { whenNearViewport } from '@/utility/near-viewport.js';

const props = withDefaults(defineProps<{
	transition?: {
		duration?: number | { enter: number; leave: number; };
		enterActiveClass?: string;
		leaveActiveClass?: string;
		enterFromClass?: string;
		leaveToClass?: string;
		enterToClass?: string;
		leaveFromClass?: string;
	} | null;
	src?: string | null;
	hash?: string | null;
	alt?: string | null;
	title?: string | null;
	height?: number;
	width?: number;
	cover?: boolean;
	forceBlurhash?: boolean;
	onlyAvgColor?: boolean; // 軽量化のためにBlurhashを使わずに平均色だけを描画
	marker?: string;
	/** 旗鯖fork: 画面に近づくまで読み込まない（それまでは blurhash か平均色を出す） */
	lazy?: boolean;
}>(), {
	transition: null,
	src: null,
	alt: '',
	title: null,
	height: 64,
	width: 64,
	cover: true,
	forceBlurhash: false,
	onlyAvgColor: false,
	lazy: false,
});

const root = useTemplateRef('root');
const img = useTemplateRef('img');
const loaded = ref(false);
const near = ref(!props.lazy);
const activeSrc = computed(() => near.value ? props.src : null);
const imgWidth = ref(props.width);
const imgHeight = ref(props.height);
const hide = computed(() => !loaded.value || props.forceBlurhash);
// 旗鯖fork: アイコンは一覧に大量に並ぶので、canvas・TransitionGroup・幅の測定を省く
const light = computed(() => props.onlyAvgColor && props.transition == null && !props.forceBlurhash);
const avgColor = computed(() => (props.hash != null && extractAvgColorFromBlurhash(props.hash)) || '#888');

function waitForDecode() {
	if (activeSrc.value != null && activeSrc.value !== '') {
		nextTick()
			.then(() => img.value?.decode())
			.then(() => {
				loaded.value = true;
			}, error => {
				console.log('Error occurred during decoding image', img.value, error);
			});
	} else {
		loaded.value = false;
	}
}

// 旗鯖fork: 測れるまでは、これまでの最初の値と同じ 300 を使う
const rootWidth = ref(300);
watch([() => props.width, () => props.height, rootWidth], () => {
	const ratio = props.width / props.height;
	imgWidth.value = rootWidth.value;
	imgHeight.value = Math.round(rootWidth.value / ratio);
}, {
	immediate: true,
});

let cancelMeasure: (() => void) | undefined;
onMounted(() => {
	watch(light, isLight => {
		cancelMeasure?.();
		cancelMeasure = !isLight && root.value ? measureWidth(root.value, width => { rootWidth.value = width; }) : undefined;
	}, { immediate: true });
});
onBeforeUnmount(() => cancelMeasure?.());

let cancelNear: (() => void) | undefined;
onMounted(() => {
	if (!near.value && root.value) cancelNear = whenNearViewport(root.value, () => { near.value = true; });
});
onBeforeUnmount(() => cancelNear?.());

watch(activeSrc, () => {
	waitForDecode();
}, {
	immediate: true,
});
</script>

<style lang="scss" module>
.transition_leaveActive {
	position: absolute;
	top: 0;
	left: 0;
}
.root {
	position: relative;
	width: 100%;
	height: 100%;

	&.cover {
		> .canvas,
		> .img {
			object-fit: cover;
		}
	}
}

.canvas,
.img {
	display: block;
	width: 100%;
	height: 100%;
}

.canvas {
	object-fit: contain;
}

.img {
	object-fit: contain;
}
</style>
