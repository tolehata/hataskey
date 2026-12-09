<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): 切断しているあいだ、置き場の外周を点線でなぞる（自動で再接続を試している合図）。
     帯を閉じても残り、つながり直すと線がつながって静かに消える。光らせず、線だけで伝える -->
<template>
<Teleport v-if="target" :to="target">
	<svg
		v-if="ready"
		:class="$style.outline"
		data-connection-outline
		aria-hidden="true"
		:data-phase="shownPhase"
		:data-suspended="suspended || undefined"
		:data-motion="motion"
		:viewBox="`0 0 ${box.width} ${box.height}`"
		:style="{ width: `${box.width}px`, height: `${box.height}px`, inset: inset ? `-${inset}px` : '0' }"
	>
		<rect x="0.75" y="0.75" :width="Math.max(0, box.width - 1.5)" :height="Math.max(0, box.height - 1.5)" :rx="corner" :ry="corner"/>
	</svg>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, shallowRef, watch } from 'vue';
import type { ConnectionPhase } from '@/utility/connection-status.js';
import { connectionStatus, useConnectionMotion } from '@/utility/connection-status.js';

const props = withDefaults(defineProps<{
	target: HTMLElement | null;
	/** 角の半径。無ければ target の data-connection-radius、それも無ければ target の角 */
	radius?: number;
	/** 外側へ広げる量（閉じたあとの輪をリロードの丸の外に描くとき） */
	inset?: number;
	/** 通知の残り時間の線が同じ枠を描いている間は隠す */
	suspended?: boolean;
	/** 帯（カード）を閉じたあとだけ出す輪 */
	remnant?: boolean;
}>(), {
	radius: undefined,
	inset: 0,
	suspended: false,
	remnant: false,
});

const motion = useConnectionMotion();
const size = shallowRef({ width: 0, height: 0, radius: 0 });
const measuredTarget = shallowRef<HTMLElement | null>(null);
const ready = computed(() => measuredTarget.value === props.target && size.value.width > 4 && size.value.height > 4);
const box = computed(() => ({ width: size.value.width + props.inset * 2, height: size.value.height + props.inset * 2 }));
const corner = computed(() => Math.max(0, Math.min(size.value.radius + props.inset, (box.value.height - 1.5) / 2, (box.value.width - 1.5) / 2)));
const shownPhase = computed<ConnectionPhase>(() => {
	const phase = connectionStatus.phase.value;
	if (!props.remnant) return phase;
	return connectionStatus.stripOpen.value ? 'idle' : phase;
});
const observer = new ResizeObserver(() => measure());

// 置き場に位置の指定が無いと、点線が別の祖先を基準に描かれる。描く間だけ relative にする（MkNotificationToastRing と同じ）
let anchored: { element: HTMLElement; previous: string } | null = null;

function anchor(target: HTMLElement | null) {
	if (anchored) {
		anchored.element.style.position = anchored.previous;
		anchored = null;
	}
	if (!target) return;
	const position = getComputedStyle(target).position;
	if (position && position !== 'static') return;
	anchored = { element: target, previous: target.style.position };
	target.style.position = 'relative';
}

function resolveRadius(target: HTMLElement): number {
	if (props.radius != null) return props.radius;
	const fromData = Number(target.dataset.connectionRadius);
	if (target.dataset.connectionRadius != null && Number.isFinite(fromData)) return fromData;
	return parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
}

function measure() {
	const target = props.target;
	if (!target) return;
	const rect = target.getBoundingClientRect();
	// 大きさはレイアウトの大きさで測る（拡大しながら開く窓の途中の縮んだ大きさを拾わない）。
	// 絶対配置の基準は枠線の内側なので、枠線のある置き場（通知ページのカプセル・リロードの丸）も枠線の内側で測る
	size.value = {
		width: target.clientWidth || target.offsetWidth || rect.width,
		height: target.clientHeight || target.offsetHeight || rect.height,
		radius: resolveRadius(target),
	};
	measuredTarget.value = target;
}

watch(() => props.target, target => {
	observer.disconnect();
	measuredTarget.value = null;
	anchor(target);
	if (target) observer.observe(target);
	measure();
}, { immediate: true, flush: 'post' });
watch(() => props.radius, () => measure());

onUnmounted(() => {
	observer.disconnect();
	anchor(null);
});
</script>

<style lang="scss" module>
.outline {
	position: absolute;
	overflow: visible;
	pointer-events: none;
	z-index: 3;
	fill: none;
	stroke: var(--MI_THEME-warn);
	stroke-width: 1.5;
	stroke-linecap: round;
	stroke-dasharray: 4 6;
	opacity: 0;
	transition: opacity .45s ease, stroke .5s ease, stroke-dasharray .6s cubic-bezier(.22, 1, .36, 1);
}

.outline[data-phase='down'],
.outline[data-phase='dismissed'] {
	opacity: .8;
	animation: connectionMarch 1.8s linear infinite;
}

// つながり直したら、線がつながって成功の色になり、そのあと薄れて消える
.outline[data-phase='back'] {
	opacity: .9;
	stroke: var(--MI_THEME-success);
	stroke-dasharray: 10 0;
}

.outline[data-phase='leaving'] {
	opacity: 0;
	stroke: var(--MI_THEME-success);
	stroke-dasharray: 10 0;
}

.outline[data-suspended='true'] { opacity: 0; }

.outline[data-motion='false'] {
	animation: none !important;
	transition: none !important;
}

@keyframes connectionMarch {
	to { stroke-dashoffset: -20; }
}
</style>
