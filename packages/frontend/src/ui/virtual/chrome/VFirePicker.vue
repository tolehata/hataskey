<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
焚き火を押すと炎の上に浮かぶ、小さなガラスの選び板（設計 6.6。モック ui/fire-picker.js 全部と、index.html 613〜651 行の写し）。
#v-chrome の直下（VChrome の既定の口。なぞりの案内のあと）に、モックの layer.append(ring, box, nudge, tip) と同じく 輪・選び板・吹き出し・案内 の順で置く。
- 選び板：見出し（焚き火から湧く投稿）と、タイムラインごとの札。選んでいる札の後ろの灯り（.fpk-glow）は、切り替えるたびに滑って移る
  （出すときは滑らせずに今の札へ置く）。切り替えたことは読み上げる（.fpk-live）。板の下から炎の先へ、カプセルと同じ光の尾。
- 吹き出し：板が出ている間に、板の上へ少しだけ出す「焚き火を押すたびに…」（板の中に入れると、ぼかしが景色に届かないので隣に置く）。
- はじめての案内：火のまわりにゆっくり広がる光の輪と、「焚き火を押すと…」の吹き出し（閉じるボタン付き）。
状態（出すか・今の値・吹き出しと案内の時間）は親（virtual.vue と data/fire-flow.ts）が持ち、ここは props で受けて、出し入れと置き場だけを描く。
札を押すと choose、案内の × で closeTip、ポインタを乗せている・キーボードで中を選んでいる間の出入りを hover で知らせる。
置き場（place）は景色のコマごとに替わるので、値ではなく入れ物（ShallowRef）で受け、見張りの中で位置を要素へ直に書く
（モックの place。親と VChrome を毎コマ描き直さない）。大きさは出してから測る（モックと同じく、出すたびに測り直す）。
モックとの違い：
- 字は言語ファイル（_hata._uiV.fire）。タイムラインの名前は id ごとに言語ファイルから引く（絵は移した logic の CAPSULE_TIMELINES のまま）。
- 札の aria-pressed は、はじめから付ける（モックは出したときに付ける）。
- 閉じている間は、札と案内の × を Tab の順から外す（tabindex="-1"。見えない板に焦点が入らないように）。
- still（動きを減らす設定）で、モックの prefers-reduced-motion の段と同じ見た目にする（なぞりの案内 VSwipeTip と同じ）。
要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<div ref="ringEl" :class="[c('fire-ring'), tipShown ? c('on') : [], still ? c('still') : []]" :data-water="garden || undefined" aria-hidden="true"><span></span><span></span></div>
<div
	ref="boxEl"
	:class="[c('fire-picker', 'glass'), open ? c('on') : [], still ? c('still') : []]"
	role="group"
	:aria-label="copy.label"
	:data-water="garden || undefined"
	@pointerenter="onPointer(true)"
	@pointerleave="onPointer(false)"
	@focusin="onFocusIn"
	@focusout="onFocusOut"
>
	<div :class="c('fpk-head')"><i :class="['ti', garden ? 'ti-droplet' : 'ti-flame']" aria-hidden="true"></i><span>{{ copy.head }}</span></div>
	<div :class="c('fpk-chips')">
		<span ref="glowEl" :class="c('fpk-glow')"></span>
		<button
			v-for="t in TIMELINES"
			:key="t.id"
			:ref="el => bindChip(t.id, el)"
			type="button"
			:class="c('fpk-chip')"
			:aria-pressed="t.id === current"
			:tabindex="open ? undefined : -1"
			@click="emit('choose', t.id)"
		>
			<i :class="`ti ti-${t.icon}`" aria-hidden="true"></i><span>{{ T.timelines[t.id] }}</span>
		</button>
	</div>
	<span :class="c('fpk-tail')"></span>
	<span :class="c('fpk-live')" aria-live="polite">{{ live }}</span>
</div>
<div ref="nudgeEl" :class="[c('fire-nudge', 'glass'), hintOn ? c('on') : []]" :data-water="garden || undefined" role="status"><i class="ti ti-hand-finger" aria-hidden="true"></i><span>{{ copy.nudge }}</span></div>
<div ref="tipEl" :class="[c('fire-tip', 'glass'), tipShown ? c('on') : [], still ? c('still') : []]" :data-water="garden || undefined" role="status">
	<i class="ti ti-hand-finger" aria-hidden="true"></i>
	<!-- 言葉の途中で折り返さないよう、区切りで 2 行に分ける -->
	<span :class="c('fire-tip-text')"><span>{{ copy.tipA }}</span><span>{{ copy.tipB }}</span></span>
	<button type="button" :class="c('glass-btn', 'icon-btn', 'small')" :aria-label="T.close" :title="T.close" :tabindex="tipShown ? undefined : -1" @click="emit('closeTip')">
		<i class="ti ti-x" aria-hidden="true"></i>
	</button>
	<span :class="c('fpk-tail')"></span>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, useCssModule, useTemplateRef, watch } from 'vue';
import { CAPSULE_TIMELINES } from '../logic/capsule-timeline.js';
import type { ComponentPublicInstance, ShallowRef } from 'vue';
import type { VFirePlace } from '../data/fire-flow.js';
import type { VCapsuleTimeline, VFloor } from '../world-types.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	floor?: VFloor;
	/** 選び板を出しているか */
	open: boolean;
	/** 今のタイムライン（押されている札） */
	current: VCapsuleTimeline;
	/** はじめての案内（と火のまわりの輪）を出しているか */
	tipShown: boolean;
	/** 「焚き火を押すたびに…」の吹き出しを出しているか（板が出ている間だけ出す） */
	hintShown: boolean;
	/** 炎の先と火床の縁の画面の位置（data/fire-flow.ts の place。出ている間だけ毎コマ替わる） */
	place: Readonly<ShallowRef<VFirePlace | null>>;
	/** 動きを減らす設定のとき */
	still?: boolean;
}>();

const emit = defineEmits<{
	/** 札を押した */
	choose: [id: VCapsuleTimeline];
	/** 案内の × を押した */
	closeTip: [];
	/** ポインタを乗せている・キーボードで中を選んでいるかが変わった */
	hover: [on: boolean];
}>();

const T = computed(() => i18n.ts._hata._uiV.fire);
const garden = computed(() => props.floor === 3);
const copy = computed(() => garden.value ? i18n.ts._hata._uiV.hataria.water : T.value);
const css = useCssModule();
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

/** 札の並び（名前は言語ファイルから引くので、id と絵だけ） */
const TIMELINES = CAPSULE_TIMELINES.map(t => ({ id: t.id as VCapsuleTimeline, icon: t.icon }));
/** 画面の端からあける（モックの MARGIN） */
const MARGIN = 8;
/** 炎の先から板の下の縁まで（光の尾の長さ。モックの LIFT） */
const LIFT = 16;

const ringEl = useTemplateRef<HTMLElement>('ringEl');
const boxEl = useTemplateRef<HTMLElement>('boxEl');
const glowEl = useTemplateRef<HTMLElement>('glowEl');
const nudgeEl = useTemplateRef<HTMLElement>('nudgeEl');
const tipEl = useTemplateRef<HTMLElement>('tipEl');
const chipEls = new Map<VCapsuleTimeline, HTMLElement>();

function bindChip(id: VCapsuleTimeline, el: Element | ComponentPublicInstance | null) {
	if (el instanceof HTMLElement) chipEls.set(id, el);
	else chipEls.delete(id);
}

/** 読み上げ（切り替えたこと） */
const live = ref('');
const hintOn = computed(() => props.open && props.hintShown);

type Size = { w: number; h: number };
type At = { x?: number; y?: number };
/** 板・案内・吹き出しの大きさ（出してから最初に置くときに測る。出すたびに測り直す） */
let size: Size | null = null;
let tipSize: Size | null = null;
let nudgeSize: Size | null = null;
/** 最後に書いた位置（同じなら書き直さない） */
const boxAt: At = {};
const tipAt: At = {};
const nudgeAt: At = {};
const ringAt: { x?: number; y?: number; s?: string } = {};

// ── 出し入れ ──
let instantFrame = 0;

/** 今の札へ灯りを動かし、切り替えたことを読み上げる（モックの select） */
function select(id: VCapsuleTimeline) {
	const b = chipEls.get(id);
	const glow = glowEl.value;
	if (b && glow) {
		glow.style.translate = `${b.offsetLeft}px 0`;
		glow.style.width = `${b.offsetWidth}px`;
	}
	live.value = i18n.tsx._hata._uiV.fire.switched({ label: T.value.timelines[id] });
}

// ポインタを乗せている・キーボードで中を選んでいる（モックの hovered）
let pointerOver = false;
let focusIn = false;
let hovered = false;

function syncHover() {
	const on = pointerOver || focusIn;
	if (on === hovered) return;
	hovered = on;
	emit('hover', on);
}

function onPointer(over: boolean) {
	pointerOver = over;
	syncHover();
}

function onFocusIn() {
	focusIn = true;
	syncHover();
}

function onFocusOut(ev: FocusEvent) {
	const to = ev.relatedTarget;
	focusIn = to instanceof Node && !!boxEl.value?.contains(to);
	syncHover();
}

/** 閉じた：乗せている印を外し、中の焦点を外す（モックの hide） */
function onHide() {
	pointerOver = false;
	const a = window.document.activeElement;
	if (a instanceof HTMLElement && boxEl.value?.contains(a)) a.blur();
	focusIn = false;
	syncHover();
}

watch([() => props.open, () => props.current], ([isOpen, id], [wasOpen]) => {
	if (!isOpen) {
		if (wasOpen) onHide();
		return;
	}
	const first = !wasOpen;
	const glow = glowEl.value;
	if (first) {
		// 出すときは、灯りを滑らせずに今の札に置く。大きさは次に置くときに測り直す
		size = null;
		glow?.classList.add(...c('instant'));
	}
	select(id);
	if (first) {
		window.cancelAnimationFrame(instantFrame);
		instantFrame = window.requestAnimationFrame(() => glowEl.value?.classList.remove(...c('instant')));
	}
}, { flush: 'post' });

watch(() => props.tipShown, shown => {
	if (shown) tipSize = null;
}, { flush: 'post' });

watch(hintOn, shown => {
	if (!shown) return;
	nudgeSize = null;
	delete nudgeAt.x;
}, { flush: 'post' });

// ── 置き場（モックの place） ──
const measure = (el: HTMLElement): Size => ({ w: el.offsetWidth, h: el.offsetHeight });
// 画面の外へはみ出さないよう、横は端から 8px、上は板が入りきる所までに収める
const clampX = (x: number, w: number) => Math.min(window.innerWidth - MARGIN - w / 2, Math.max(MARGIN + w / 2, x));

function writePos(node: HTMLElement, at: { x: number; y: number }, sz: Size, last: At) {
	const x = Math.round(clampX(at.x, sz.w));
	const y = Math.round(Math.max(sz.h + LIFT + MARGIN, at.y));
	if (last.x === x && last.y === y) return;
	last.x = x;
	last.y = y;
	node.style.translate = `${x}px ${y}px`;
}

/**
 * @param top 炎の先の画面の位置（画面の外なら null で、置き直さない）
 * @param base 火床の縁の画面の位置と、見た目の幅・奥行き
 */
function place(top: VFirePlace['tip'], base: VFirePlace['rim']) {
	if (!top) return;
	const box = boxEl.value;
	if (props.open && box) {
		size ??= measure(box);
		writePos(box, top, size, boxAt);
	}
	const nudge = nudgeEl.value;
	if (hintOn.value && size && nudge && boxAt.x != null && boxAt.y != null) {
		nudgeSize ??= measure(nudge);
		// 板の上の縁から 8px 上。画面の上に入りきらないときは、入る所まで下げる
		const y = Math.max(MARGIN + nudgeSize.h, boxAt.y - LIFT - size.h - 8);
		const x = Math.round(clampX(boxAt.x, nudgeSize.w));
		if (nudgeAt.x !== x || nudgeAt.y !== y) {
			Object.assign(nudgeAt, { x, y });
			nudge.style.translate = `${x}px ${y}px`;
		}
	}
	const tip = tipEl.value;
	if (props.tipShown && tip) {
		tipSize ??= measure(tip);
		writePos(tip, top, tipSize, tipAt);
	}
	const ring = ringEl.value;
	if (props.tipShown && base && ring) {
		// 輪（120×40 の楕円）を、火床の縁の見た目の幅と奥行きに合わせて伸ばす
		const x = Math.round(base.x);
		const y = Math.round(base.y);
		const s = `${(base.w / 120).toFixed(2)} ${(Math.max(base.h, base.w * 0.12) / 40).toFixed(2)}`;
		if (ringAt.x !== x || ringAt.y !== y || ringAt.s !== s) {
			Object.assign(ringAt, { x, y, s });
			ring.style.translate = `${x}px ${y}px`;
			ring.style.scale = s;
		}
	}
}

watch(() => props.place.value, p => {
	if (p) place(p.tip, p.rim);
}, { flush: 'post' });

onBeforeUnmount(() => {
	window.cancelAnimationFrame(instantFrame);
});

defineExpose({
	/** 選び板か案内の中か（外を押したら閉じる見極め。モックの fireUI.contains） */
	contains: (n: Node | null) => n != null && (!!boxEl.value?.contains(n) || !!tipEl.value?.contains(n)),
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* ガラス（モック index.html の .glass・.glass-btn・.icon-btn の共有の規則） */
.glass { @include g.glass; }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* ここから index.html 613〜651 行の写し（#chrome は #v-chrome）。
   焚き火を押すと炎の上に出る、火から湧く投稿のタイムラインの選び板。位置は translate で毎コマ、炎の先へ */
:global(#v-chrome) > .fire-picker, :global(#v-chrome) > .fire-tip { position: absolute; left: 0; top: 0; translate: -999px -999px; opacity: 0; pointer-events: none; transform: translate(-50%, calc(-100% - 16px)) scale(.9); transform-origin: 50% calc(100% + 16px); transition: opacity .22s ease, transform .4s cubic-bezier(.2, .9, .25, 1.15); }
:global(#v-chrome) > .fire-picker.on, :global(#v-chrome) > .fire-tip.on { opacity: 1; pointer-events: auto; transform: translate(-50%, calc(-100% - 16px)) scale(1); }
.fire-picker { box-sizing: border-box; width: min(344px, calc(100vw - 16px)); padding: 11px 12px 12px; border-radius: 22px; }
.fpk-head { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 12.5px; font-weight: 600; letter-spacing: .02em; margin: 0 2px 9px; }
.fpk-head :global(.ti) { font-size: 16px; color: #ffc483; filter: drop-shadow(0 0 6px rgba(255, 150, 60, .6)); }
.fpk-chips { position: relative; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 3px; border-radius: 17px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.08); }
.fpk-glow { position: absolute; left: 0; top: 3px; bottom: 3px; width: 0; border-radius: 14px; background: radial-gradient(120% 150% at 50% 0%, rgba(255, 222, 176, .34), rgba(255, 160, 80, .14) 70%); border: 1px solid rgba(255, 206, 150, .5); box-shadow: 0 0 18px rgba(255, 150, 60, .32), inset 0 1px 0 rgba(255, 242, 222, .42); transition: translate .42s cubic-bezier(.3, .9, .3, 1.12), width .42s cubic-bezier(.3, .9, .3, 1.12); pointer-events: none; }
.fpk-glow.instant { transition: none; }
.fpk-chip { position: relative; display: grid; justify-items: center; gap: 3px; padding: 8px 0 7px; border: 0; border-radius: 14px; background: none; color: var(--ink-dim); font: inherit; font-size: 11.5px; letter-spacing: .02em; cursor: pointer; transition: color .25s, background .2s; }
.fpk-chip :global(.ti) { font-size: 20px; line-height: 1; }
.fpk-chip:hover { color: var(--ink); background: rgba(255,255,255,.05); }
.fpk-chip[aria-pressed="true"] { color: #ffe6c4; background: none; }
.fpk-chip[aria-pressed="true"] :global(.ti) { filter: drop-shadow(0 0 6px rgba(255, 170, 90, .7)); }
.fpk-chip:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
/* 板の下から炎の先へ、カプセルと同じ光の尾 */
.fpk-tail { position: absolute; left: 50%; top: 100%; width: 2px; height: 16px; margin-left: -1px; border-radius: 2px; background: linear-gradient(rgba(255, 210, 150, .75), rgba(255, 140, 60, 0)); pointer-events: none; }
.fpk-tail::after { content: ""; position: absolute; left: 50%; bottom: -2px; width: 5px; height: 5px; margin-left: -2.5px; border-radius: 50%; background: #ffcf8a; box-shadow: 0 0 8px 2px rgba(255, 160, 70, .75); }
.fpk-live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* 板が出たときに、板の上へ少しだけ出る「焚き火を押すたびに…」の吹き出し */
:global(#v-chrome) > .fire-nudge { position: absolute; left: 0; top: 0; translate: -999px -999px; display: flex; align-items: center; gap: 6px; padding: 6px 13px 6px 10px; border-radius: 999px; font-size: 11.5px; white-space: nowrap; opacity: 0; pointer-events: none; transform: translate(-50%, calc(-100% + 6px)) scale(.96); transition: opacity .3s ease, transform .45s cubic-bezier(.2, .9, .25, 1.15); }
:global(#v-chrome) > .fire-nudge.on { opacity: 1; transform: translate(-50%, -100%); }
.fire-nudge :global(.ti) { font-size: 14px; color: #ffc483; filter: drop-shadow(0 0 5px rgba(255, 150, 60, .55)); }
.fire-tip { box-sizing: border-box; display: flex; align-items: center; gap: 8px; max-width: calc(100vw - 16px); padding: 9px 8px 9px 13px; border-radius: 18px; font-size: 12.5px; line-height: 1.45; }
.fire-tip > :global(.ti) { font-size: 18px; color: #ffc483; flex: none; }
.fire-tip-text > span { display: block; white-space: nowrap; }
.fire-tip .icon-btn { flex: none; }
/* 火のまわりにゆっくり広がる光の輪（はじめての案内）。大きさは火床の見た目の幅に合わせて scale で */
:global(#v-chrome) > .fire-ring { position: absolute; left: 0; top: 0; width: 0; height: 0; translate: -999px -999px; opacity: 0; pointer-events: none; transition: opacity .6s ease; }
:global(#v-chrome) > .fire-ring.on { opacity: 1; }
.fire-ring span { position: absolute; left: -60px; top: -20px; width: 120px; height: 40px; border-radius: 50%; border: 2px solid rgba(255, 206, 150, .75); box-shadow: 0 0 14px rgba(255, 150, 60, .55), inset 0 0 10px rgba(255, 150, 60, .35); opacity: 0; }
.fire-ring.on span { animation: fire-ring 2.6s cubic-bezier(.2, .6, .3, 1) infinite; }
.fire-ring.on span + span { animation-delay: 1.3s; }
.fire-ring[data-water] span { border-color: var(--cool); box-shadow: 0 0 14px rgba(113,229,255,.55), inset 0 0 10px rgba(113,229,255,.35); }
.fire-picker[data-water] .fpk-glow { background: linear-gradient(rgba(156,239,255,.32), rgba(95,187,255,.15)); border-color: rgba(166,234,255,.5); box-shadow: 0 0 18px rgba(111,213,255,.32); }
.fire-picker[data-water] .fpk-chip[aria-pressed="true"] { color: #dafbff; }
.fire-nudge[data-water] > :global(.ti), .fire-tip[data-water] > :global(.ti), .fire-picker[data-water] .fpk-head :global(.ti), .fire-picker[data-water] .fpk-chip[aria-pressed="true"] :global(.ti) { color: var(--cool); filter: drop-shadow(0 0 6px rgba(113,229,255,.55)); }
[data-water] .fpk-tail { background: linear-gradient(var(--cool), transparent); }
[data-water] .fpk-tail::after { background: var(--cool); box-shadow: 0 0 8px 2px rgba(113,229,255,.65); }
@keyframes fire-ring { 0% { transform: scale(.55); opacity: 0; } 18% { opacity: .95; } 100% { transform: scale(1.35); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
	:global(#v-chrome) > .fire-picker, :global(#v-chrome) > .fire-tip, :global(#v-chrome) > .fire-picker.on, :global(#v-chrome) > .fire-tip.on { transform: translate(-50%, calc(-100% - 16px)); transition: opacity .2s ease; }
	.fpk-glow { transition: none; }
	.fire-ring.on span { animation: none; opacity: .8; transform: scale(1); }
	.fire-ring.on span + span { display: none; }
}
/* 動きを減らす設定（still）：上の prefers-reduced-motion の段と同じ */
:global(#v-chrome) > .fire-picker.still, :global(#v-chrome) > .fire-tip.still, :global(#v-chrome) > .fire-picker.still.on, :global(#v-chrome) > .fire-tip.still.on { transform: translate(-50%, calc(-100% - 16px)); transition: opacity .2s ease; }
.fire-picker.still .fpk-glow { transition: none; }
.fire-ring.still.on span { animation: none; opacity: .8; transform: scale(1); }
.fire-ring.still.on span + span { display: none; }
</style>
