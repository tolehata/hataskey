<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): 伸び縮みするバーの無い画面（Hataskey UI のデッキ、PC でナビバーが出ていない画面）の切断の表示。
     右下に通知カードと同じ幅のカードで出し、通知カードはこの上に積む。閉じたあとは左の列のリロードの丸に点線の輪だけを残す -->
<template>
<Teleport to="body">
	<article
		ref="cardEl"
		:class="$style.card"
		data-connection-card
		role="status"
		aria-live="polite"
		:data-open="shown"
		:data-motion="motion"
		:inert="!shown"
	>
		<MkConnectionStatusBody layout="card" :back="back" @reload="reload" @close="dismissShown"/>
	</article>
</Teleport>
<!-- 角は決め打ちにせず、カードの実際の角を読む（ガラスの見た目では article の角が 20px に替わる） -->
<MkConnectionOutline :target="cardEl"/>
<MkConnectionOutline :target="remnantTarget" remnant :inset="3"/>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, useTemplateRef, watch } from 'vue';
import MkConnectionStatusBody from '@/components/MkConnectionStatusBody.vue';
import MkConnectionOutline from '@/components/MkConnectionOutline.vue';
import { connectionStatus, moveFocusOutOf, useConnectionMotion } from '@/utility/connection-status.js';

const props = defineProps<{
	/** 閉じたあとに点線の輪を残す所（左の列のリロードの丸）。無ければ輪は残さない */
	remnantTarget: HTMLElement | null;
}>();

/** 通知カードの浮かぶ列が、このぶん上に積む（MkHataskeyNotificationToasts の .stack） */
const SPACE_VAR = '--hata-connection-card-space';

const cardEl = useTemplateRef('cardEl');
const motion = useConnectionMotion();
const shown = connectionStatus.stripOpen;
const back = computed(() => connectionStatus.phase.value === 'back' || connectionStatus.phase.value === 'leaving');

function publishSpace() {
	const card = cardEl.value;
	if (card == null || !shown.value) {
		window.document.documentElement.style.removeProperty(SPACE_VAR);
		return;
	}
	window.document.documentElement.style.setProperty(SPACE_VAR, `${card.offsetHeight + 8}px`);
}

// つながり直すと 3 段から 1 段に縮むので、大きさが変わるたびに測り直す
const observer = new ResizeObserver(() => publishSpace());
watch([shown, cardEl], () => publishSpace(), { immediate: true, flush: 'post' });

onMounted(() => {
	if (cardEl.value) observer.observe(cardEl.value);
});

onUnmounted(() => {
	observer.disconnect();
	window.document.documentElement.style.removeProperty(SPACE_VAR);
});

function reload() {
	window.location.reload();
}

function dismissShown() {
	const card = cardEl.value;
	if (props.remnantTarget != null) moveFocusOutOf(card, props.remnantTarget);
	// 輪を残す所が無いときは、ページの先頭のボタンへ飛ばさず、フォーカスを外すだけにする
	const active = window.document.activeElement;
	if (card != null && active instanceof HTMLElement && card.contains(active)) active.blur();
	connectionStatus.dismiss();
}
</script>

<style lang="scss" module>
// 位置・大きさ・地は通知カード（MkHataskeyNotificationToasts）と揃える
.card {
	position: fixed;
	right: max(20px, env(safe-area-inset-right, 0px));
	bottom: max(20px, env(safe-area-inset-bottom, 0px));
	z-index: 3900000;
	width: min(300px, calc(100vw - 32px));
	box-sizing: border-box;
	padding: 12px 12px 10px;
	border-radius: 16px;
	color: var(--MI_THEME-fg);
	background: color-mix(in srgb, var(--MI_THEME-panel) 88%, transparent);
	backdrop-filter: blur(24px) saturate(1.4);
	-webkit-backdrop-filter: blur(24px) saturate(1.4);
	box-shadow: 0 8px 28px #0002, inset 0 0 0 1px var(--MI_THEME-divider);
	opacity: 0;
	transform: translateY(10px);
	visibility: hidden;
	pointer-events: none;
	transition: opacity .28s ease, transform .3s cubic-bezier(.22, 1, .36, 1), visibility 0s linear .3s;
}

.card[data-open='true'] {
	opacity: 1;
	transform: none;
	visibility: visible;
	pointer-events: auto;
	transition-delay: 0s;
}

.card[data-motion='false'] {
	transition: none !important;
}
</style>
