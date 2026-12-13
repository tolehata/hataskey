<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-guide" role="dialog" :aria-label="t.label">
	<div v-if="reduced" class="rc-guide-card">
		<h3>{{ t.label }}</h3>
		<ul class="rc-guide-list">
			<li v-for="s in steps" :key="s.zone"><i :class="s.icon" aria-hidden="true"></i><span><b>{{ s.title }}</b><small>{{ s.text }}</small></span></li>
		</ul>
		<button ref="goEl" type="button" class="rc-primary" @click="emit('end')">{{ t.start }}</button>
	</div>
	<template v-else>
		<div ref="leftEl" class="rc-gz left" aria-hidden="true"><span>{{ t.zonePrev }}</span></div>
		<div ref="rightEl" class="rc-gz right" aria-hidden="true"><span>{{ t.zoneNext }}</span></div>
		<div ref="keysEl" class="rc-keys" aria-hidden="true">
			<span v-for="k in keys" :key="k.key" class="rc-key"><kbd>{{ k.key }}</kbd>{{ k.label }}</span>
		</div>
		<div ref="fingerEl" class="rc-finger" aria-hidden="true">
			<span ref="fringEl" class="rc-fring"></span>
			<svg viewBox="0 0 84 84"><circle ref="ringEl" cx="42" cy="42" r="38" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>
			<span class="rc-fdot"><i class="ti ti-hand-finger"></i></span>
		</div>
		<div ref="capEl" class="rc-guide-cap" aria-hidden="true">
			<b>{{ steps[stepIndex].title }}</b>
			<span>{{ steps[stepIndex].text }}</span>
			<div class="rc-guide-dots"><i v-for="(s, k) in steps" :key="s.zone" :data-on="k === stepIndex || undefined"></i></div>
		</div>
		<ul class="rc-sr">
			<li v-for="s in steps" :key="s.zone">{{ s.title }}<br>{{ s.text }}</li>
		</ul>
		<button ref="goEl" type="button" class="rc-primary rc-guide-go" @click="emit('end')">{{ t.start }}</button>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { HATASK_RECAP_EASE, HATASK_RECAP_GUIDE_STEP_MS } from '@/utility/hatask-recap-timeline.js';
import { i18n } from '@/i18n.js';

// Recap のはじめての案内（リールの中に重ねる。リールが 1 回だけ出す）。
// 動きはモックの startGuide の show() のまま、4 つの手を 3600ms ごとに回す。動きを減らす人には、動かない 1 枚の札。
// 「長押しで止める」の手では、押している間だけリールの上の「止めています」を出すよう、paused を知らせる。
// 「下へはらう」の手は、リールの場面の舞台（.rc-stage）を少し沈めて見せる。
// キー（Enter・Esc・Space で終える）はリールが受ける。
// 回る説明は読み上げから外し、かわりに 4 つの手をまとめた見えない一覧（rc-sr）を読ませる。
const props = defineProps<{
	layout: 'sp' | 'pc';
	reduced: boolean;
}>();

const emit = defineEmits<{
	(ev: 'end'): void;
	(ev: 'paused', value: boolean): void;
}>();

// 訳はふつうの物に写して持つ（開発の build の訳は Proxy なので、そのままテンプレートに渡すと Vue の ref の確かめで警告が出る）
const t = { ...i18n.ts._hata._hatask._recap._guide };

type GuideZone = 'right' | 'left' | 'hold' | 'swipe' | 'keys';
type GuideStep = { zone: GuideZone; icon: string; title: string; text: string };

const steps = computed<GuideStep[]>(() => [
	{ zone: 'right', icon: 'ti ti-hand-finger', title: t.nextTitle, text: t.nextText },
	{ zone: 'left', icon: 'ti ti-arrow-back-up', title: t.prevTitle, text: t.prevText },
	{ zone: 'hold', icon: 'ti ti-player-pause', title: t.holdTitle, text: t.holdText },
	props.layout === 'sp'
		? { zone: 'swipe', icon: 'ti ti-arrow-down', title: t.swipeTitle, text: t.swipeText }
		: { zone: 'keys', icon: 'ti ti-keyboard', title: t.keysTitle, text: t.keysText },
]);

const keys = [
	{ key: '←', label: t.keyPrev },
	{ key: '→', label: t.keyNext },
	{ key: 'Space', label: t.keyPause },
	{ key: 'Esc', label: t.keyClose },
];

const rootEl = ref<HTMLElement | null>(null);
const goEl = ref<HTMLButtonElement | null>(null);
const leftEl = ref<HTMLElement | null>(null);
const rightEl = ref<HTMLElement | null>(null);
const keysEl = ref<HTMLElement | null>(null);
const fingerEl = ref<HTMLElement | null>(null);
const fringEl = ref<HTMLElement | null>(null);
const ringEl = ref<SVGCircleElement | null>(null);
const capEl = ref<HTMLElement | null>(null);

const stepIndex = ref(0);
const RING_LENGTH = 2 * Math.PI * 38;
let anims: Animation[] = [];
let timers: number[] = [];
let disposed = false;

function anim(el: Element | null | undefined, keyframes: Keyframe[], o: KeyframeAnimationOptions): void {
	if (!el) return;
	anims.push(el.animate(keyframes, { fill: 'both', easing: HATASK_RECAP_EASE, ...o }));
}

function later(fn: () => void, ms: number): void {
	timers.push(window.setTimeout(fn, ms));
}

function clear(): void {
	for (const a of anims) a.cancel();
	for (const id of timers) window.clearTimeout(id);
	anims = [];
	timers = [];
}

const at = (x: number, y: number, sc = 1) => `translate(${x}px, ${y}px) scale(${sc})`;

function tap(x: number, y: number): void {
	anim(fingerEl.value, [{ transform: at(x, y + 40), opacity: 0 }, { transform: at(x, y), opacity: 1, offset: .3 }, { transform: at(x, y, .86), offset: .45 }, { transform: at(x, y), offset: .6 }, { transform: at(x, y), opacity: 1 }], { duration: 1800, iterations: 2 });
	anim(fringEl.value, [{ transform: 'scale(.8)', opacity: 0 }, { transform: 'scale(.8)', opacity: 0, offset: .44 }, { transform: 'scale(.9)', opacity: .9, offset: .46 }, { transform: 'scale(1.8)', opacity: 0, offset: .8 }, { transform: 'scale(1.8)', opacity: 0 }], { duration: 1800, iterations: 2 });
}

function show(i: number): void {
	if (disposed || !rootEl.value) return;
	clear();
	stepIndex.value = i;
	const s = steps.value[i];
	const w = rootEl.value.clientWidth;
	const h = rootEl.value.clientHeight;
	anim(capEl.value, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360 });
	anim(leftEl.value, [{ opacity: s.zone === 'left' ? 1 : 0 }], { duration: 300 });
	anim(rightEl.value, [{ opacity: s.zone === 'right' ? 1 : 0 }], { duration: 300 });
	anim(keysEl.value, [{ opacity: s.zone === 'keys' ? 1 : 0 }], { duration: 300 });
	emit('paused', false);
	if (s.zone === 'right') {
		tap(w * .66, h * .5);
	} else if (s.zone === 'left') {
		tap(w * .15, h * .5);
	} else if (s.zone === 'hold') {
		const x = w * .5;
		const y = h * .46;
		anim(fingerEl.value, [{ transform: at(x, y), opacity: 0 }, { transform: at(x, y), opacity: 1, offset: .15 }, { transform: at(x, y, .88), offset: .25 }, { transform: at(x, y, .88), offset: .85 }, { transform: at(x, y), opacity: 1 }], { duration: 3600 });
		anim(ringEl.value, [{ strokeDashoffset: RING_LENGTH }, { strokeDashoffset: RING_LENGTH, offset: .25 }, { strokeDashoffset: 0, offset: .45 }, { strokeDashoffset: 0, offset: .85 }, { strokeDashoffset: RING_LENGTH }], { duration: 3600, easing: 'linear' });
		// 押している間だけ、上の「止めています」を本物どおりに出す
		later(() => emit('paused', true), 1500);
		later(() => emit('paused', false), 3100);
	} else if (s.zone === 'swipe') {
		const x = w * .5;
		anim(fingerEl.value, [{ transform: at(x, h * .3), opacity: 0 }, { transform: at(x, h * .3, .9), opacity: 1, offset: .2 }, { transform: at(x, h * .58, .9), opacity: 1, offset: .65 }, { transform: at(x, h * .62), opacity: 0 }], { duration: 1800, iterations: 2 });
		const stage = rootEl.value.parentElement?.querySelector(':scope > .rc-stage');
		anim(stage, [{ transform: 'none' }, { transform: 'none', offset: .2 }, { transform: 'translateY(4%) scale(.97)', offset: .65 }, { transform: 'none' }], { duration: 1800, iterations: 2 });
	} else {
		anim(fingerEl.value, [{ opacity: 0 }], { duration: 200 });
		keysEl.value?.querySelectorAll('kbd').forEach((k, j) => anim(k, [{ transform: 'none' }, { transform: 'translateY(2px)', boxShadow: 'inset 0 -1px 0 var(--hl-line2)', offset: .1 }, { transform: 'none', boxShadow: 'inset 0 -3px 0 var(--hl-line2)', offset: .2 }, { transform: 'none' }], { duration: 3600, delay: j * 700 }));
	}
	later(() => show((i + 1) % steps.value.length), HATASK_RECAP_GUIDE_STEP_MS);
}

onMounted(() => {
	goEl.value?.focus({ preventScroll: true });
	if (props.reduced) return;
	if (ringEl.value) {
		ringEl.value.style.strokeDasharray = `${RING_LENGTH}`;
		ringEl.value.style.strokeDashoffset = `${RING_LENGTH}`;
	}
	show(0);
});

onUnmounted(() => {
	disposed = true;
	clear();
});
</script>
