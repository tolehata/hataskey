<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 札や面の中の、お知らせの場所。お知らせの高さに合わせて開き、消えるときは文字といっしょに畳む。
消える途中のお知らせは高さを持たない（重ねて置かれる）ため、中身の高さのままにすると枠だけ先につぶれ、文字が下の中身に重なる。
見た目（枠・余白）は使う側が付ける。届け出る要素は host。
-->
<template>
<div data-notice-outline :class="$style.slot" :data-open="height > 0" :style="{ height: `${height}px` }"><div ref="host"></div></div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

const host = ref<HTMLElement>();
const height = ref(0);
let observer: ResizeObserver | undefined;

onMounted(() => {
	if (typeof ResizeObserver !== 'function' || !host.value) return;
	observer = new ResizeObserver(() => { height.value = host.value?.offsetHeight ?? 0; });
	observer.observe(host.value);
});
onBeforeUnmount(() => observer?.disconnect());

defineExpose({ host });
</script>

<style module>
.slot { --hata-toast-leave-offset: -10px; position: relative; box-sizing: border-box; flex: none; overflow: clip; opacity: 0; transition: height 0.35s ease, margin 0.35s ease, opacity 0.28s ease; }

.slot[data-open='true'] { opacity: 1; }

:global([data-motion='false']) .slot { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.slot { transition: none; }
}
</style>
