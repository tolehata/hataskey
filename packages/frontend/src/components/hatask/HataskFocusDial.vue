<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
Focus の残り時間（円と字）。1 秒ごとの描き直しを、ホーム全体ではなくこの部品の中だけで済ませる。
-->
<template>
<div ref="rootEl">
	<!-- 見えていない間に進んだ分は、円を作り直して一度に合わせる（つなぐ動きを出さない） -->
	<svg width="104" height="104" viewBox="0 0 104 104" fill="none" aria-hidden="true"><circle cx="52" cy="52" r="46" stroke="var(--hl-line)" stroke-width="6"/><circle :key="arcKey" cx="52" cy="52" r="46" stroke="var(--hl-accent)" stroke-width="6" stroke-linecap="round" stroke-dasharray="289" :stroke-dashoffset="offset" transform="rotate(-90 52 52)" :class="arcClass"/></svg>
	<span role="timer" aria-live="off">{{ text }}</span>
</div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import type { HatagoesFocusTimerState } from '@/utility/hatagoes-focus-timer.js';
import { useOnScreen } from '@/composables/use-on-screen.js';
import { normalizeHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';

const props = defineProps<{ timer: HatagoesFocusTimerState; arcClass?: string }>();
const emit = defineEmits<{ finish: [] }>();

const now = ref(Date.now());
const arcKey = ref(0);
const view = computed(() => normalizeHatagoesFocusTimer(props.timer, now.value));
const text = computed(() => {
	const seconds = Math.ceil(view.value.remainingMs / 1000);
	return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
});
const offset = computed(() => Math.round(289 * (1 - view.value.remainingMs / Math.max(1, view.value.sessionDurationMs))));

let tick: number | undefined;

function stop(): void {
	window.clearInterval(tick);
	tick = undefined;
}

function update(): void {
	now.value = Date.now();
	if (view.value.status === 'running') return;
	stop();
	if (props.timer.status === 'running') emit('finish');
}

const onScreen = useOnScreen(useTemplateRef('rootEl'));
watch([() => props.timer, onScreen], ([, visible], [, wasVisible]) => {
	stop();
	now.value = Date.now();
	if (!visible) return;
	if (wasVisible === false) arcKey.value++;
	if (props.timer.status !== 'running') return;
	tick = window.setInterval(update, 1000);
	update();
}, { immediate: true });
onUnmounted(stop);
</script>
