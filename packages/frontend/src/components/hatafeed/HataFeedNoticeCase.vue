<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 横から滑り込む面の中の、お知らせを出す入れ物（シェルのスマホの入れ物 lookMobileCase と同じ見た目と動き）。
タブなどの中身の下に、お知らせの場所（data-panel-notice）を持つ。お知らせが来ると入れ物が下に伸び、まわりが光る。
面（HataFeedSlidePanel）が、この場所を自分のお知らせの場所として届け出る。
-->
<template>
<div ref="outline" data-notice-outline :class="$style.case" :data-notice="visible">
	<div v-if="visible && size.width > 4 && size.height > 4" :class="$style.bloom" :data-leaving="leaving" aria-hidden="true"><svg :viewBox="`0 0 ${size.width} ${size.height}`" :style="{ width: `${size.width}px`, height: `${size.height}px` }"><path v-for="path in paths" :key="path" :d="path" pathLength="100" :style="{ strokeDashoffset: progress }"/></svg></div>
	<slot></slot>
	<div ref="host" data-panel-notice :class="$style.host" :style="{ height: visible ? `${height}px` : '0px' }"></div>
</div>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { getToastDuration, hataskeyNotificationToastsKey, notificationOutlinePaths } from '@/utility/hataskey-notification-toast.js';

/** お知らせの高さの下限（シェルの入れ物と同じ） */
const MIN_HEIGHT = 64;
/** 光が消えるまで（シェルの入れ物と同じ） */
const LEAVE = 550;

const notices = inject(hataskeyNotificationToastsKey, null);
const outline = shallowRef<HTMLElement | null>(null);
const host = shallowRef<HTMLElement | null>(null);
const size = ref({ width: 0, height: 0, radius: 24 });
const visible = ref(false);
const leaving = ref(false);
const height = ref(MIN_HEIGHT);
const lastProgress = ref(100);
let timer: number | undefined;
let observer: ResizeObserver | undefined;

/** いま、お知らせがこの場所に出ている */
const here = computed(() => notices != null && host.value != null && notices.surface.value?.target.value === host.value);
const current = computed(() => here.value ? notices?.items.value[0] : undefined);
const paths = computed(() => notificationOutlinePaths(size.value.width, size.value.height, size.value.radius, true));
const progress = computed(() => current.value ? 100 * (1 - current.value.elapsed / getToastDuration(current.value)) : lastProgress.value);

function measure(): void {
	if (!outline.value) return;
	const rect = outline.value.getBoundingClientRect();
	size.value = { width: rect.width, height: rect.height, radius: parseFloat(getComputedStyle(outline.value).borderTopLeftRadius) || 24 };
}

watch([here, () => current.value?.id], ([shown, id]) => {
	window.clearTimeout(timer);
	if (!shown) { visible.value = false; leaving.value = false; return; }
	if (id != null) { visible.value = true; leaving.value = false; return; }
	if (!visible.value) return;
	leaving.value = true;
	timer = window.setTimeout(() => { visible.value = false; leaving.value = false; }, LEAVE);
}, { immediate: true });
watch(() => here.value ? notices?.height.value ?? 0 : 0, value => { if (value > 0) height.value = Math.max(MIN_HEIGHT, value); }, { immediate: true });
watch(progress, value => { if (current.value) lastProgress.value = value; });

onMounted(() => {
	measure();
	if (typeof ResizeObserver !== 'function' || !outline.value) return;
	observer = new ResizeObserver(measure);
	observer.observe(outline.value);
});
onBeforeUnmount(() => {
	window.clearTimeout(timer);
	observer?.disconnect();
});
</script>

<style module>
.case { position: relative; isolation: isolate; box-sizing: border-box; padding: 4px; border: 1px solid var(--hl-line); border-radius: 25px; background: var(--hl-panel); color: var(--hl-text); transition: border-radius 0.52s cubic-bezier(0.2, 0.75, 0.2, 1), box-shadow 0.52s; }

.case[data-notice='true'] { border-radius: 26px; box-shadow: 0 16px 36px #00000052; }

.host { width: 0; min-width: 100%; overflow: hidden; transition: height 350ms ease; }

.bloom { position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none; opacity: 1; transition: opacity 550ms cubic-bezier(0.4, 0, 0.2, 1); }

.bloom svg { position: absolute; width: 100%; height: 100%; overflow: visible; fill: none; stroke: var(--hl-accent); stroke-width: 40; stroke-linecap: round; filter: blur(14px); opacity: 0.55; transition: filter 550ms ease; }

.bloom path { stroke-dasharray: 100; transition: stroke-dashoffset 100ms linear; }

.bloom[data-leaving='true'] { opacity: 0; }

.bloom[data-leaving='true'] svg { filter: blur(20px); }

.bloom::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: var(--hl-panel); }

:global([data-motion='false']) :is(.case, .host, .bloom, .bloom svg) { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.case, .host, .bloom, .bloom svg { transition: none; }
}
</style>
