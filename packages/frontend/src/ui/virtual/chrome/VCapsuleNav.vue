<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
タイムラインと同じカプセルのナビ（モック ui/capsule-nav.js と index.html の .tl-cap・.cap-nav の写し。Hataskey UI の HyCapsule と同じ形）。
選んでいないタブは絵だけ、選んだタブは絵と名前。名前の欄は一番長い名前の幅に固定し（選び直してもカプセルの幅は変わらない）、
選んだタブの下地が滑って移る（0.32s。動きを減らす設定では滑らせない）。入りきらないときはカプセルの中を横に送り、続きのある側の端をぼかす。
items は { id, label, icon }（label は呼び出し側が渡す）、active は選んでいるタブの id、label は group の aria-label。押すと pick(id)（選んでいるタブは出さない）。
通知の一覧のタブ（7 つ）で使う（タイムラインのページは、選ぶ一覧と引っ張ってリロードがあるので VTimelinePage が同じ CSS で自分で組む）。
-->

<template>
<div
	ref="capEl"
	:class="[$style['tl-cap'], $style['cap-nav'], 'tl-cap', 'cap-nav']"
	role="group"
	:aria-label="label"
	@scroll.passive="markMore"
>
	<span ref="indEl" :class="[$style['tl-cap-ind'], 'tl-cap-ind']" aria-hidden="true"></span>
	<button
		v-for="t in items"
		:key="t.id"
		type="button"
		:class="[$style['tl-cap-tab'], 'tl-cap-tab']"
		:data-tab="t.id"
		:title="t.label"
		:aria-label="t.label"
		:data-active="String(t.id === current)"
		:aria-pressed="t.id === current"
		@click="onTab(t.id)"
	>
		<i :class="`ti ti-${t.icon}`" aria-hidden="true"></i>
		<span v-if="t.id === current" :class="[$style['tl-cap-label'], 'tl-cap-label']">{{ t.label }}</span>
	</button>
	<div ref="measureEl" :class="[$style['tl-cap-measure'], 'tl-cap-measure']" aria-hidden="true">
		<span v-for="t in items" :key="t.id">{{ t.label }}</span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';

export type VCapsuleNavItem = { id: string; label: string; icon: string };

const props = defineProps<{
	items: VCapsuleNavItem[];
	active: string;
	/** group の aria-label */
	label: string;
}>();
const emit = defineEmits<{ pick: [id: string] }>();

const capEl = useTemplateRef<HTMLElement>('capEl');
const indEl = useTemplateRef<HTMLElement>('indEl');
const measureEl = useTemplateRef<HTMLElement>('measureEl');
const current = ref(props.active);
watch(() => props.active, v => { current.value = v; });

function onTab(id: string) {
	if (id === current.value) return;
	current.value = id;
	emit('pick', id);
}

const overflows = () => {
	const cap = capEl.value;
	return !!cap && cap.scrollWidth > cap.clientWidth + 1;
};
const calmMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function markMore() {
	const cap = capEl.value;
	if (!cap) return;
	const more = (overflows() && cap.scrollLeft > 1 ? 'l' : '') + (overflows() && cap.scrollLeft < cap.scrollWidth - cap.clientWidth - 1 ? 'r' : '');
	if (more) cap.dataset.more = more;
	else delete cap.dataset.more;
}

let animateTimer = 0;

function placeIndicator() {
	const cap = capEl.value;
	const ind = indEl.value;
	if (!cap || !ind) return;
	const b = cap.querySelector<HTMLElement>('[data-active="true"]');
	if (!b || !b.offsetWidth) return;
	ind.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
	ind.style.width = `${b.offsetWidth}px`;
	ind.style.height = `${b.offsetHeight}px`;
	// 最初に置くときは滑らせない（置いたあとから動かす。隠れた画面でも進むように rAF ではなく setTimeout）
	if (!ind.dataset.animate && !animateTimer) animateTimer = window.setTimeout(() => { ind.dataset.animate = 'true'; animateTimer = 0; }, 0);
	// 選んだタブが帯の外にあれば、帯の中だけを送って見せる
	if (!overflows()) return;
	const pad = b.offsetWidth * 0.6;
	const l = b.offsetLeft - pad;
	const r = b.offsetLeft + b.offsetWidth + pad;
	const to = l < cap.scrollLeft ? l : r > cap.scrollLeft + cap.clientWidth ? r - cap.clientWidth : null;
	if (to == null) return;
	const calm = !ind.dataset.animate || calmMotion();
	cap.scrollTo({ left: Math.max(0, to), behavior: calm ? 'auto' : 'smooth' });
}

/** 名前の欄の幅を一番長い名前に揃え、下地と端のぼかしを置き直す */
function refit() {
	const cap = capEl.value;
	const measure = measureEl.value;
	if (!cap || !measure) return;
	const w = Math.ceil(Math.max(0, ...[...measure.children].map(s => (s as HTMLElement).offsetWidth)));
	if (w > 0) cap.style.setProperty('--tl-label-w', `${w}px`);
	cap.toggleAttribute('data-swipe-ignore', overflows());
	placeIndicator();
	markMore();
}

// マウスのホイール（縦）でも、帯を横に送る
function onWheel(e: WheelEvent) {
	const cap = capEl.value;
	if (!cap || !overflows() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
	e.preventDefault();
	cap.scrollLeft += e.deltaY;
}

let observer: ResizeObserver | null = null;
onMounted(() => {
	capEl.value?.addEventListener('wheel', onWheel, { passive: false });
	if (typeof ResizeObserver !== 'undefined' && capEl.value) {
		observer = new ResizeObserver(() => refit());
		observer.observe(capEl.value);
	}
	placeIndicator();
});
onBeforeUnmount(() => {
	capEl.value?.removeEventListener('wheel', onWheel);
	observer?.disconnect();
	window.clearTimeout(animateTimer);
});
// 選び直したら・タブの名前が変わったら、名前の幅と下地を置き直す（DOM が変わったあと）
watch([current, () => props.items], () => { void nextTick(refit); }, { deep: true });
</script>

<style lang="scss" module>
@use './v-tl-cap' as cap;

/* モック index.html の .cap-nav（293 行）と .tl-cap（545〜561 行。タイムラインのページと共有の chrome/_v-tl-cap.scss）の写し。
   .tl-cap の timeline-fake だけの規則（.tl-head …）は含めない */
.cap-nav { --edge: #ffd9a8; font-size: 12.5px; }
@include cap.nav;
</style>
