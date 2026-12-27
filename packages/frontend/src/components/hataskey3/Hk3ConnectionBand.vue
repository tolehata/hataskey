<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): UI S のタイムラインの上端に出す切断の帯（上のタブの帯と同じすりガラスと縁のぼかし）。
     帯の下には点線を引き、帯を閉じても点線だけはタイムラインの上端に残る。つながり直すと、いまの UI S の知らせと同じ明るい帯に替わって消える。 -->
<template>
<div
	ref="hostEl"
	:class="$style.host"
	data-connection-band
	:data-phase="phase"
	:data-open="shown"
	:data-compact="compact"
	:data-motion="motion"
	:data-instant="instant || undefined"
	:style="{ '--hk3-connection-line-edge': `${compact ? 20 : 64}px` }"
>
	<div :class="$style.wrap" :inert="!shown">
		<div :class="$style.clip">
			<div ref="bandEl" :class="$style.band" role="status" aria-live="polite" :data-compact="compact" :data-back="back">
				<span :class="$style.mark" aria-hidden="true">
					<Unplug :size="18" :class="$style.iconDown"/>
					<Check :size="18" :class="$style.iconBack"/>
				</span>
				<span :class="$style.copy">
					<span :class="$style.copyDown" data-copy="down" :aria-hidden="back ? 'true' : undefined">
						<span :class="$style.title">{{ i18n.ts.disconnectedFromServer }}</span>
						<span v-if="!compact" :class="$style.sub">{{ i18n.ts._hata.connectionStatus.reconnecting }}</span>
					</span>
					<span :class="$style.copyBack" data-copy="back" :aria-hidden="back ? undefined : 'true'">
						<span :class="$style.title">{{ i18n.ts._hata.connectionStatus.reconnected }}</span>
					</span>
				</span>
				<span :class="$style.capsule">
					<button type="button" :aria-label="i18n.ts.reload" :title="i18n.ts.reload" :disabled="back" :tabindex="back ? -1 : undefined" @click="reload"><RotateCw :size="18" aria-hidden="true"/></button>
					<span :class="$style.sep" aria-hidden="true"></span>
					<button type="button" :aria-label="i18n.ts.close" :title="i18n.ts.close" :disabled="back" :tabindex="back ? -1 : undefined" @click="dismissShown"><X :size="18" aria-hidden="true"/></button>
				</span>
			</div>
		</div>
	</div>
	<div :class="$style.line" data-connection-line aria-hidden="true" :data-phase="phase"></div>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { Check, RotateCw, Unplug, X } from '@lucide/vue';
import { i18n } from '@/i18n.js';
import { connectionStatus, moveFocusOutOf, useConnectionMotion } from '@/utility/connection-status.js';

const props = defineProps<{
	/** スマホ（狭い画面）。補足を出さず、縁のぼかしを狭くする */
	compact: boolean;
	/** × で閉じたときのフォーカスの移し先（置き場の外にある、いまのタブ）。無ければ置き場の中を探す */
	focusFallback?: () => HTMLElement | null;
}>();

const emit = defineEmits<{
	/** 帯の今の高さ（px）。閉じているときは 0。浮かぶ知らせをこの下に置くため */
	(ev: 'space', space: number): void;
}>();

const hostEl = useTemplateRef('hostEl');
const bandEl = useTemplateRef('bandEl');
const motion = useConnectionMotion();
const phase = connectionStatus.phase;
const shown = connectionStatus.stripOpen;
const back = computed(() => phase.value === 'back' || phase.value === 'leaving');
// 画面を開いた時点ですでに切れていたときは、動きなしで出す
const instant = ref(shown.value);

onMounted(() => {
	if (!instant.value) return;
	window.requestAnimationFrame(() => window.requestAnimationFrame(() => { instant.value = false; }));
});

watch([shown, () => props.compact], async () => {
	await nextTick();
	emit('space', shown.value ? bandEl.value?.offsetHeight ?? 0 : 0);
}, { immediate: true, flush: 'post' });

onBeforeUnmount(() => emit('space', 0));

function reload() {
	window.location.reload();
}

function dismissShown() {
	const host = hostEl.value;
	moveFocusOutOf(host, props.focusFallback?.() ?? null);
	// 移し先が無いときも、閉じる帯の中にフォーカスを残さない
	const active = window.document.activeElement;
	if (host != null && active instanceof HTMLElement && host.contains(active)) active.blur();
	connectionStatus.dismiss();
}
</script>

<style lang="scss" module>
@use './hk3-glass';

.host {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
}

.wrap {
	display: grid;
	grid-template-rows: 0fr;
	transition: grid-template-rows .35s cubic-bezier(.22, 1, .36, 1);
}

.host[data-open='true'] .wrap { grid-template-rows: 1fr; }

.clip {
	min-height: 0;
	overflow: hidden;
}

// 上のタブの帯と同じすりガラスと縁のぼかし。文は中央、狭くて入らないときだけ操作の側に寄る
.band {
	--hcb-line-strong: color-mix(in srgb, var(--hk3-text) 22%, transparent);
	--hcb-hover: color-mix(in srgb, var(--hk3-text) 10%, transparent);
	--hcb-muted: var(--hk3-neutral-700);
	--hcb-band-color: var(--hk3-bg);
	--hcb-band-alpha: var(--hk3-nav-alpha, var(--hata-no-blur-opacity, 86%));
	position: relative;
	isolation: isolate;
	box-sizing: border-box;
	display: grid;
	grid-template-columns: minmax(28px, 1fr) minmax(0, max-content) minmax(28px, 1fr);
	align-items: center;
	column-gap: 10px;
	height: 48px;
	padding: 0 calc(var(--hk3-banner-edge, 44px) + 4px);
	border-radius: var(--hk3-banner-radius, 16px);
	color: var(--hk3-text);
	font-size: calc(15px * var(--hk3-ui-scale, 1));
	font-weight: 800;
	transition: color .26s ease;

	&::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		pointer-events: none;
		background: color-mix(in srgb, var(--hcb-band-color) var(--hcb-band-alpha), transparent);
		-webkit-backdrop-filter: var(--MI-blur, blur(24px));
		backdrop-filter: var(--MI-blur, blur(24px));
		@include hk3-glass.banner-mask;
		transition: background .26s ease;
	}
}

// スマホも文は中央。補足は出さず、縁のぼかしを上のタブの帯と同じ 14px にする（マスクは宣言した所で決まるので、ここで計算し直す）
.band[data-compact='true'] {
	@include hk3-glass.banner-fade;
	--hk3-banner-edge: 14px;
	grid-template-columns: 1fr minmax(0, max-content) 1fr;
	height: 44px;
	column-gap: 9px;
	font-size: calc(14px * var(--hk3-ui-scale, 1));
}

// 状態の絵（切断 → チェック）
.mark {
	justify-self: end;
	display: grid;
	place-items: center;
	width: 20px;
	height: 20px;

	> * {
		grid-area: 1 / 1;
		transition: opacity .25s ease, transform .35s cubic-bezier(.2, .75, .2, 1);
	}
}

.iconDown { color: var(--MI_THEME-warn); }

.iconBack {
	color: var(--MI_THEME-success);
	opacity: 0;
	transform: scale(.6) rotate(-20deg);
}

.band[data-back='true'] .iconDown { opacity: 0; transform: scale(.6); }
.band[data-back='true'] .iconBack { opacity: 1; transform: none; color: var(--hk3-bg); }

// 文の入れ替え。題と補足は 1 行に並べる
.copy {
	grid-column: 2;
	position: relative;
	display: grid;
	min-width: 0;

	> span {
		grid-area: 1 / 1;
		display: flex;
		flex-direction: row;
		align-items: baseline;
		justify-content: center;
		gap: 10px;
		min-width: 0;
		text-align: center;
		transition: opacity .25s ease, transform .3s cubic-bezier(.22, 1, .36, 1);
	}
}

.title,
.sub {
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	line-height: 1.35;
}

.sub {
	min-width: 0;
	font-size: calc(13px * var(--hk3-ui-scale, 1));
	font-weight: 700;
	color: var(--hcb-muted);
}

.copy > .copyBack { opacity: 0; transform: translateY(6px); }
// つながり直したら、消えていく題は幅を持たない（絵が「再接続しました」のすぐ左に来るように）
.band[data-back='true'] .copy > .copyDown { position: absolute; inset: 0; opacity: 0; transform: translateY(-6px); }
.band[data-back='true'] .copy > .copyBack { opacity: 1; transform: none; }

// 絵のカプセル（絵だけのボタンを細い仕切りで 1 つに）
.capsule {
	grid-column: 3;
	justify-self: end;
	display: flex;
	align-items: center;
	height: 36px;
	padding: 0 2px;
	box-sizing: border-box;
	border-radius: 9999px;
	box-shadow: inset 0 0 0 1px var(--hcb-line-strong);
	transition: opacity .2s ease, transform .3s cubic-bezier(.22, 1, .36, 1);

	button {
		display: grid;
		place-items: center;
		width: 40px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: 9999px;
		background: transparent;
		color: inherit;
		cursor: pointer;
		transition: background .15s ease, transform .18s cubic-bezier(.2, .75, .2, 1);

		&:hover:not(:disabled) { background: var(--hcb-hover); }
		&:active:not(:disabled) { transform: scale(.96); }
		&:focus-visible { outline: 2px solid var(--hk3-accent, var(--MI_THEME-accent)); outline-offset: -2px; }
		&:disabled { cursor: default; }
	}
}

.band[data-compact='true'] .capsule button { width: 38px; }

.sep {
	flex: none;
	width: 1px;
	height: 16px;
	background: var(--hcb-line-strong);
}

.band[data-back='true'] .capsule { opacity: 0; transform: scale(.92); pointer-events: none; }

// つながり直したら、いまの UI S の知らせ（明るい帯に暗い字）と同じ見た目に替える
.band[data-back='true'] {
	--hcb-band-color: var(--hk3-text);
	--hcb-band-alpha: var(--hk3-banner-alpha, var(--hata-no-blur-opacity, 76%));
	color: var(--hk3-bg);
}

// 帯の下の点線。帯を閉じても、これだけがタイムラインの上端に残る。
// 重ねて描き、場所は取らない（つながっている間にタイムラインを 2px ずらさないため）
.line {
	position: absolute;
	top: 100%;
	left: var(--hk3-connection-line-edge, 24px);
	right: var(--hk3-connection-line-edge, 24px);
	height: 2px;
	opacity: 0;
	pointer-events: none;
	background: repeating-linear-gradient(90deg, var(--MI_THEME-warn) 0 5px, transparent 5px 11px);
	background-size: 22px 2px;
	-webkit-mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
	mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
	transition: opacity .45s ease, background .5s ease;
}

.line[data-phase='down'],
.line[data-phase='dismissed'] {
	opacity: .9;
	animation: hk3ConnectionLineMarch 1.8s linear infinite;
}

.line[data-phase='back'] { opacity: .9; background: var(--hk3-text); }
.line[data-phase='leaving'] { opacity: 0; background: var(--hk3-text); }

@keyframes hk3ConnectionLineMarch {
	to { background-position: 22px 0; }
}

.host[data-instant='true'] *,
.host[data-instant='true'] *::before,
.host[data-motion='false'] *,
.host[data-motion='false'] *::before {
	transition: none !important;
}

.host[data-motion='false'] .line { animation: none !important; }
</style>
