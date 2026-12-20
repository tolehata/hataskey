<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
ログインの画面のサーバーの説明。長いときは既定で lines 行に縮め、下をフェードさせる。
展開のボタン（toggle）か、外から渡す expanded で、高さを滑らかに伸び縮みさせる。
スマホでは紹介のボタンの中に置くので、ボタンの中に置けるように span だけで組む。
-->
<template>
<span ref="rootEl" class="peek-description" data-server-description :data-collapsible="collapsible" :data-expanded="collapsible && expanded" :style="{ '--peek-description-lines': lines }">
	<span :id="id" ref="textEl" class="peek-description-text">{{ props.text }}</span>
	<button v-if="toggle && collapsible" type="button" class="peek-description-toggle" :aria-expanded="expanded" :aria-controls="id" @click="expanded = !expanded">
		<span>{{ expanded ? i18n.ts.showLess : i18n.ts.showMore }}</span>
		<i class="ti ti-chevron-down" aria-hidden="true"></i>
	</button>
</span>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { collapsedDescriptionHeight, DESCRIPTION_MOTION, isDescriptionCollapsible, readDescriptionMetrics } from './welcome-server-description.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{
	text: string;
	lines: number;
	slack?: number;
	motion: boolean;
	toggle?: boolean;
	textId?: string;
}>(), { slack: 0, toggle: false, textId: undefined });
const expanded = defineModel<boolean>('expanded', { default: false });

const fallbackId = useId();
const id = props.textId ?? fallbackId;
const rootEl = ref<HTMLElement>();
const textEl = ref<HTMLElement>();
const collapsible = ref(false);
let observer: ResizeObserver | undefined;
let animation: Animation | undefined;
let measuredWidth: number | undefined;
let revision = 0;
let destroyed = false;

function measure() {
	if (destroyed || !textEl.value) return;
	collapsible.value = isDescriptionCollapsible(readDescriptionMetrics(textEl.value), props.lines, props.slack);
}

// 状態が切り替わる前（この watch は描き直しの前に走る）に、いま見えている高さを読んでおき、そこから伸び縮みさせる
watch(expanded, async (next, previous) => {
	const element = textEl.value;
	if (!element || next === previous || !collapsible.value) return;
	const current = ++revision;
	const from = element.getBoundingClientRect().height;
	animation?.cancel();
	animation = undefined;
	await nextTick();
	if (destroyed || current !== revision || !collapsible.value || !props.motion || typeof element.animate !== 'function') return;
	const metrics = readDescriptionMetrics(element);
	const to = next ? metrics.fullHeight : collapsedDescriptionHeight(metrics.lineHeight, props.lines);
	if (Math.abs(to - from) < 1) return;
	animation = element.animate([{ maxHeight: `${from}px` }, { maxHeight: `${to}px` }], DESCRIPTION_MOTION);
	// 途中で逆向きに切り替えたときの取り消しは失敗ではない
	void animation.finished.catch(() => {});
});

watch(() => [props.text, props.lines, props.slack], () => { void nextTick(measure); });

onMounted(() => {
	// 描く前に測り、長い説明が一瞬だけ全文で出ないようにする
	measure();
	observer = new ResizeObserver(entries => {
		const width = entries[0]?.contentRect.width;
		if (width === undefined || width === measuredWidth) return;
		measuredWidth = width;
		measure();
	});
	if (rootEl.value) observer.observe(rootEl.value);
	// 字の形が届くと行の数が変わる
	void window.document.fonts?.ready.then(measure);
});

onBeforeUnmount(() => {
	destroyed = true;
	revision++;
	observer?.disconnect();
	animation?.cancel();
});
</script>

<style scoped>
/* 縮めた下端のフェードの長さ。伸び縮みに合わせて滑らかに消し、また出す */
@property --peek-description-fade {
	syntax: '<length>';
	inherits: false;
	initial-value: 0px;
}
.peek-description { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; min-width: 0; }
/* 日本語は文節で折り返し、行頭に小書きの字や約物を置かない */
.peek-description-text { display: block; width: 100%; text-align: center; text-wrap: pretty; word-break: auto-phrase; line-break: strict; overflow-wrap: anywhere; }
.peek-description[data-collapsible='true'] .peek-description-text {
	overflow: hidden;
	-webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - var(--peek-description-fade)), transparent);
	mask-image: linear-gradient(to bottom, #000 calc(100% - var(--peek-description-fade)), transparent);
	transition: --peek-description-fade 360ms cubic-bezier(.22, 1, .36, 1);
}
/* 縮めた形は丸ごとの行で切り、フェードは最後の 1、2 行にかける（2 行なら 1 行、6 行なら 2 行） */
.peek-description[data-collapsible='true'][data-expanded='false'] .peek-description-text {
	max-height: calc(var(--peek-description-lines) * 1lh);
	--peek-description-fade: calc(min(2, var(--peek-description-lines) / 2) * 1lh);
}
.peek-description-toggle {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	min-height: 36px;
	padding: 0 10px 0 14px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hk-fgStrong);
	font: inherit;
	font-size: .8rem;
	font-weight: 700;
	line-height: 1;
	cursor: pointer;
	transition: background-color 160ms ease;
}
.peek-description-toggle:hover { background: var(--hk-tabActiveBg); }
.peek-description-toggle > i { font-size: 16px; color: var(--hk-muted); transition: transform 360ms cubic-bezier(.22, 1, .36, 1); }
.peek-description[data-expanded='true'] .peek-description-toggle > i { transform: rotate(180deg); }
</style>
