<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: ピル型のタブの並びで、選んだタブの塗り（ピル）を描き、切り替えたら前のタブから新しいタブへ滑らせる。
タブの並び（親）の最初の子に置く。親は position: relative と isolation: isolate にする（ピルを親の地の上・タブの下に描く）。
ピルを描けるようになると、親に data-pill-ready が付く。そのときは選んだタブ自身を塗らず、字と絵の色を、
ピルが重なっている割合（タブの --hata-pill-cover、0〜1）で塗りの上の色へ変える（親の側の CSS で書く）。
動きは utility/hata-sliding-pill.ts。アプリの「アニメーション」を切っているときと、端末の設定で動きを減らしているときは、すぐ切り替える。
-->

<template>
<span ref="el" :class="$style.pill" data-pill-indicator aria-hidden="true"></span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, useTemplateRef, watch } from 'vue';
import { prefer } from '@/preferences.js';
import { hataPrefersReducedMotion, useHataSlidingPill } from '@/utility/hata-sliding-pill.js';

const props = defineProps<{
	/** 選んでいるもの。変わったら、描き換えたあとにピルを滑らせる */
	selected: unknown;
	/** 選んだタブに付く class。省くと aria-current="page" のタブ */
	activeClass?: string;
}>();

const el = useTemplateRef<HTMLElement>('el');
const container = computed(() => el.value?.parentElement ?? null);
const { ready } = useHataSlidingPill({
	container,
	indicator: el,
	selected: () => props.selected,
	motion: () => !!prefer.s.animation && !hataPrefersReducedMotion(),
	isActive: item => props.activeClass ? item.classList.contains(props.activeClass) : item.getAttribute('aria-current') === 'page',
});

// 親に「ピルを描いた」印を付ける。外したら印も外して、選んだタブ自身がまた塗るようにする
let marked: HTMLElement | null = null;
watch([ready, container], ([isReady, parent]) => {
	if (marked && marked !== parent) marked.removeAttribute('data-pill-ready');
	marked = parent;
	if (!parent) return;
	if (isReady) parent.setAttribute('data-pill-ready', 'true');
	else parent.removeAttribute('data-pill-ready');
}, { flush: 'sync' });
onBeforeUnmount(() => {
	marked?.removeAttribute('data-pill-ready');
	marked = null;
});
</script>

<style module>
.pill {
	position: absolute;
	top: 0;
	left: 0;
	z-index: -1;
	width: 0;
	height: 0;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	pointer-events: none;
	visibility: hidden;
}

:global([data-pill-ready]) > .pill {
	visibility: visible;
}
</style>
