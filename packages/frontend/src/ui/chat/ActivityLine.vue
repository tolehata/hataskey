<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.line" :data-active="active" :data-state="row.state" :data-motion="animate" :data-automatic="row.automatic">
	<div v-if="row.welcomeUser" :class="$style.greeting" role="status">
		<MkAvatar :user="row.welcomeUser" :class="$style.face"/>
		<span :class="$style.phase"><Mfm :text="row.phase" :plain="true" :author="row.welcomeUser" :emojiUrls="row.welcomeUser.emojis"/></span>
	</div>
	<button v-else type="button" class="_button" :class="$style.summary" :aria-label="phase" :aria-describedby="!active && timed ? timeId : undefined" :aria-expanded="expandable ? open : undefined" :disabled="!expandable" @click="open = !open">
		<span :class="$style.tool" :data-icon="displayIcon" aria-hidden="true">
			<component :is="glyph" :size="16" :strokeWidth="1.7"/>
		</span>
		<span :class="$style.phase" :role="row.automatic && row.icon === 'read' ? undefined : 'status'"><Mfm v-if="row.emoji" :text="phase" :plain="true" :emojiUrls="{ [row.emoji.name]: row.emoji.url }"/><template v-else>{{ phase }}</template></span>
		<span v-if="timed" :id="timeId" :aria-hidden="active" :class="$style.time">{{ seconds(elapsed) }}{{ copy.seconds }}</span>
		<ChevronRight v-if="expandable" :size="14" :class="$style.arrow" aria-hidden="true"/>
	</button>
	<div :class="$style.wrap" :data-open="open && expandable" :inert="!open">
		<div :class="$style.steps">
			<div v-for="(step, i) in row.steps" :key="i" :class="$style.step">
				<span>{{ step.text }}</span><span :class="$style.time">{{ seconds(step.ms) }}{{ copy.seconds }}</span>
			</div>
		</div>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, ref, onUnmounted, useId, watch } from 'vue';
import { BookOpen, Check, ChevronRight, CloudUpload, Hourglass, PencilLine, Radio, Search, Bell, Undo2, CircleAlert } from '@lucide/vue';
import type { Activity } from './activity.js';
import { seconds } from './activity.js';
import { i18n } from '@/i18n.js';
import { useWelcomeBackDisplay } from '@/utility/welcome-back-display.js';

const props = withDefaults(defineProps<{ row: Activity; offline?: boolean; animate?: boolean }>(), { animate: true, offline: false });
const copy = i18n.ts._hata._uiC;
const timeId = useId();
const timed = computed(() => props.row.icon !== 'connect' && props.row.icon !== 'notice');
if (props.row.welcomeUser) useWelcomeBackDisplay(() => !!props.row.welcomeUser);
const open = ref(false);
// 速い応答でも読み書きの表示が一瞬で消えないようにする。保存や次の操作は待たせない。
const running = computed(() => props.row.state === 'running');
const shortStep = ref<{ text: string; icon: Activity['icon'] }>();
const active = computed(() => running.value || !!shortStep.value);
const displayIcon = computed(() => shortStep.value?.icon ?? props.row.icon);
let settle: number | undefined;
const mountedAt = performance.now();
watch(() => [props.row.state, props.animate], () => {
	window.clearTimeout(settle);
	shortStep.value = undefined;
	if (!props.animate || props.row.state !== 'done' || !props.row.steps.length ||
		window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
		props.row.icon === 'connect' || props.row.icon === 'notice') return;
	const now = performance.now();
	if (mountedAt - props.row.lastStep > 80 || now - props.row.lastStep > 80) return;
	const steps = props.row.steps;
	const step = steps.findLast(s => s.icon === 'write' || s.icon === 'upload' || s.icon === 'search') ?? steps.at(-1)!;
	const visible = step.ms + (step === steps.at(-1) ? 0 : steps.at(-1)!.ms);
	const remaining = Math.min(440 - visible, 900 - (props.row.elapsed ?? 0));
	if (remaining < 60) return;
	shortStep.value = step;
	settle = window.setTimeout(() => { shortStep.value = undefined; }, remaining);
}, { immediate: true });
const expandable = computed(() => !active.value && !props.row.automatic && props.row.steps.length > 0);
const now = ref(performance.now());
const elapsed = computed(() => props.row.elapsed ?? (now.value - props.row.start));
const phase = computed(() => {
	if (shortStep.value) return shortStep.value.text;
	if (!active.value || props.row.icon === 'connect') return props.row.phase;
	if (props.offline || !window.navigator.onLine) return copy.offline;
	return now.value - props.row.lastStep > 4500 ? copy.slow : props.row.phase;
});
const glyph = computed(() => {
	if (props.row.state === 'failed') return CircleAlert;
	if (props.row.state === 'cancelled') return Undo2;
	if (props.row.icon === 'notice' && props.row.automatic) return Bell;
	if (!active.value) return Check;
	return { read: BookOpen, write: PencilLine, upload: CloudUpload, connect: Radio, search: Search, wait: Hourglass, notice: Bell }[displayIcon.value];
});
let timer: number | undefined;
watch(running, on => {
	window.clearInterval(timer);
	if (on) timer = window.setInterval(() => { now.value = performance.now(); }, 100);
}, { immediate: true });
onUnmounted(() => {
	window.clearInterval(timer);
	window.clearTimeout(settle);
});
</script>

<style lang="scss" module>
.line {
	color: var(--hl-sub, var(--MI_THEME-fg));
	padding-block: 6px;
	line-height: 1.6;
	letter-spacing: .005em;
	min-width: 0;
	&[data-state=failed] { color: var(--MI_THEME-error); }
}
.greeting {
	display: flex;
	align-items: center;
	gap: 11px;
	font-size: 14px;
	color: var(--hl-text, var(--MI_THEME-fg));
	padding-block: 4px;
}
.face { width: 28px; height: 28px; flex: none; }
.summary {
	color: inherit;
	display: flex;
	align-items: center;
	gap: 7px;
	max-width: 100%;
	font-size: 14px;
	padding: 3px 0;
	min-height: 28px;
	text-align: start;
	&:disabled { cursor: default; opacity: 1; }
	&:enabled:hover { color: var(--hl-text); }
	&[aria-expanded=true] .arrow { transform: rotate(90deg); }
}
.arrow { opacity: .66; transition: transform .19s; flex-shrink: 0; }
.tool { display: inline-grid; place-items: center; position: relative; width: 18px; height: 20px; flex: none; }
.time { font-size: 12px; font-variant-numeric: tabular-nums; flex: none; white-space: nowrap; opacity: .85; }
.time::before { content: '·'; padding-right: 6px; }
.phase { overflow-wrap: anywhere; }
.wrap { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .25s cubic-bezier(.2,.8,.2,1); }
.wrap[data-open=true] { grid-template-rows: 1fr; }
.steps { overflow: hidden; min-height: 0; }
.step { display: flex; gap: 8px; align-items: center; padding: 4px 0 4px 14px; margin-left: 9px; font-size: 13px; border-left: 1px solid var(--hl-line2, var(--MI_THEME-divider)); }
@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {
	.line[data-motion=true][data-active=false] .phase { animation: enterText .24s ease-out; }
	.line[data-motion=true][data-active=true] {
		.phase {
			color: transparent;
			background-image: linear-gradient(105deg,var(--hl-muted) 0% 34%,var(--hl-text) 47% 52%,var(--hl-muted) 65% 100%);
			background-size: 213% 100%;
			background-clip: text;
			-webkit-background-clip: text;
			font-weight: 500;
			animation: sweep 1.47s cubic-bezier(.31,.17,.62,.83) infinite;
		}
		.tool[data-icon=write] svg { animation: pen 1.45s ease-in-out infinite; transform-origin: 80% 20%; }
		.tool[data-icon=upload] svg { animation: up 1.5s ease-in-out infinite; }
		.tool[data-icon=read] {
			perspective: 24px;
			&::after {
				content: '';
				position: absolute;
				top: 5px;
				left: 50%;
				width: 6px;
				height: 10px;
				border-radius: 1px 2px 1px 0;
				background: color-mix(in srgb, currentColor 60%, var(--hl-bg));
				transform-origin: left center;
				animation: turnPage 1.5s ease-in-out infinite;
			}
		}
	}
}
@keyframes enterText { from { opacity: .1; transform: translateY(3px); } }
@keyframes sweep { 0% { background-position: 120% 0; } 96%, 100% { background-position: -22% 0; } }
@keyframes pen { 0%, 75%, 100% { transform: translate(0); } 24% { transform: translate(-1px,2px) rotate(5deg); } 45% { transform: translate(2px,-1px); } 61% { transform: translate(2px,1px) rotate(-5deg); } }
@keyframes up { 0%, 75%, 100% { transform: none; } 40% { transform: translateY(-2.5px); } }
@keyframes turnPage {
	0%, 10% { transform: rotateY(0deg); opacity: 0; }
	25%, 58% { opacity: .95; }
	78%, 100% { transform: rotateY(-180deg); opacity: 0; }
}
.line[data-motion=false] * { transition: none; animation: none; }
@media (prefers-reduced-motion: reduce) { .line * { transition: none; animation: none; } }
</style>
