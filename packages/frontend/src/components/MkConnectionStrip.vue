<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): 伸び縮みするバー（ナビバーのピル・Hatask の枠・通知ページのカプセル）に入る切断の帯。
     置き場の中の並び（order など）は、置き場が class で決める -->
<template>
<div
	ref="rootEl"
	:class="$style.viewport"
	data-connection-strip
	:data-place="place"
	:data-open="shown"
	:data-instant="instant || undefined"
	:data-collapsed="collapsed || undefined"
	:data-motion="motion"
	role="status"
	aria-live="polite"
	:inert="!shown"
>
	<div ref="clipEl" :class="$style.clip">
		<MkConnectionStatusBody layout="strip" :back="back" @reload="reload" @close="dismissShown"/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import MkConnectionStatusBody from '@/components/MkConnectionStatusBody.vue';
import { connectionStatus, moveFocusOutOf, useConnectionClosing, useConnectionMotion } from '@/utility/connection-status.js';

const props = defineProps<{
	place: 'navbar' | 'navbarMobile' | 'case';
	/** × で閉じたときのフォーカスの移し先（置き場の中に押せる所が無いとき）。null なら置き場の中を探す */
	focusFallback?: () => HTMLElement | null;
}>();

const rootEl = useTemplateRef('rootEl');
const clipEl = useTemplateRef('clipEl');
const motion = useConnectionMotion();
const shown = connectionStatus.stripOpen;
const back = computed(() => connectionStatus.phase.value === 'back' || connectionStatus.phase.value === 'leaving');
// 画面を開いた時点ですでに切れていたときは、動きなしで出す
const instant = ref(shown.value);

onMounted(() => {
	if (!instant.value) return;
	window.requestAnimationFrame(() => window.requestAnimationFrame(() => { instant.value = false; }));
});

// 閉じ終わった帯は幅を持たない（幅を中身に合わせるピルやカプセルを、閉じている間に広げないため）。
// 開いている間と閉じる動きの間は、中身の幅で置き場を広げる
const lingering = useConnectionClosing(shown);
const collapsed = computed(() => !lingering.value);

// 開ききったときの帯の高さ。閉じている間（行の高さが 0 の間）も、中身の高さを返す。
// スマホのタイムライン以外の画面で、帯が出ている間だけページの中身を下げるのに使う
function openHeight(): number {
	return clipEl.value?.scrollHeight ?? 0;
}

defineExpose({ openHeight });

function reload() {
	window.location.reload();
}

function dismissShown() {
	moveFocusOutOf(rootEl.value, props.focusFallback?.() ?? null);
	connectionStatus.dismiss();
}
</script>

<style lang="scss" module>
.viewport {
	display: grid;
	grid-template-rows: 0fr;
	width: 100%;
	min-width: 0;
	opacity: 0;
	transition: grid-template-rows .35s cubic-bezier(.22, 1, .36, 1), opacity .2s ease;
}

.viewport[data-open='true'] { grid-template-rows: 1fr; opacity: 1; }

// 閉じ終わったら、中身の幅（約 380px）で置き場を広げない
.viewport[data-collapsed='true'] { contain: inline-size; }

.viewport[data-instant='true'],
.viewport[data-instant='true'] *,
.viewport[data-motion='false'] {
	transition: none !important;
}

.clip {
	min-height: 0;
	overflow: hidden;
}

// 大きさは置き場ごと。PC のピルはタブの下（上に線）、スマホのピルはタブの上（下に線）
.clip > * {
	height: 56px;
	padding: 0 8px;
	border-top: .5px solid var(--hata-conn-line, var(--MI_THEME-divider));
}

.viewport[data-place='navbarMobile'] .clip > * {
	height: 52px;
	padding: 0 6px;
	border-top: 0;
	border-bottom: .5px solid var(--hata-conn-line, var(--MI_THEME-divider));
}

.viewport[data-place='case'] .clip > * {
	height: 52px;
	padding: 0 4px;
}
</style>
