<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
低スペックの警告の形の窓（モック ui/low-spec-dialog.js の DOM・フォーカス・窓の外の inert と、index.html 1126〜1141 行の .ls-* の写し）。
低スペックの警告（VLowSpecDialog）と、描き手を立ち上げられないときの窓（VRendererFailed）が分け合う（台帳の R30。同じ決まりを 2 か所に写さない）。
画面の真ん中のガラスの窓に、注意の絵（真ん中）・題（title の口）・説明（text の口）・強いボタン「ほかの UI に切り替える」（switch を出す）と、
stayLabel があれば 2 つ目のボタン（stay を出す）。primary="stay" なら、強いボタンと並びとフォーカスを stay の方にする（既定は switch。VDeviceLost だけが使う）。起動の画面（z-index 50）の上にも出せるように、z-index は 60。
- 出たら強いボタンにフォーカスし、窓の外（親の中のほかの要素。UI V の景色の層・起動の画面）を inert にする（押せない・読み上げない）。
  共通の層（XCommon）は親の外にあるので、開いた UI の選択画面は押せる。
- Tab は窓のボタンの間だけを回る。Esc は何もしない（どちらかを選んでもらう）。窓の中のキーは外へ出さない。
- leaving で消え始める（幕に leaving。窓の外を戻し、前の所へフォーカスを返す）。外すのは親（消える動きの時間は親が数える）。
  消え始める前に外されても、窓の外とフォーカスを戻す。
class には CSS モジュールの名前とモックの素の名前を両方付ける（景色の側の world/readability.js が素の glass を探す）。
-->

<template>
<div ref="veilEl" :class="[...c('ls-veil'), ...(calm ? c('calm') : []), ...(leaving ? c('leaving') : [])]">
	<div
		:class="c('ls-box', 'glass')"
		role="alertdialog"
		aria-modal="true"
		:aria-labelledby="titleId"
		:aria-describedby="textId"
		@keydown="onKeydown"
	>
		<i :class="['ti', 'ti-alert-triangle', ...c('ls-icon')]" aria-hidden="true"></i>
		<h2 :id="titleId" :class="c('ls-title')"><slot name="title"/></h2>
		<p :id="textId" :class="c('ls-text')"><slot name="text"/></p>
		<div ref="actsEl" :class="c('ls-acts')">
			<!-- 並びは強いボタンが先（既定は「ほかの UI に切り替える」、primary="stay" なら 2 つ目のボタン）。強いボタンに .ls-switch の色と data-primary を付ける -->
			<template v-for="b in buttons" :key="b.kind">
				<button type="button" :data-primary="b.primary ? '' : undefined" :class="c('glass-btn', b.primary ? 'ls-switch' : 'ls-stay')" @click="b.kind === 'switch' ? emit('switch') : emit('stay')">{{ b.label }}</button>
			</template>
		</div>
	</div>
</div>
</template>

<script lang="ts">
let uid = 0;
</script>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, useCssModule, useTemplateRef, watch } from 'vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 動きを減らす設定（出る動きをしない） */
	calm?: boolean;
	/** 消え始めた（窓の外を戻し、前の所へフォーカスを返す） */
	leaving?: boolean;
	/** 2 つ目のボタンの字（なければ強いボタンだけ） */
	stayLabel?: string;
	/** 強いボタン（先に並び、最初にフォーカスが当たり、強い色になる方）。既定は 'switch'。'stay' は stayLabel があるときだけ */
	primary?: 'switch' | 'stay';
}>();

const emit = defineEmits<{
	/** 「ほかの UI に切り替える」を押した */
	switch: [];
	/** 2 つ目のボタンを押した */
	stay: [];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const titleId = `ls-title-${++uid}`;
const textId = `${titleId}-text`;
const veilEl = useTemplateRef<HTMLElement>('veilEl');
const actsEl = useTemplateRef<HTMLElement>('actsEl');

/** 並べるボタン（強いボタンが先） */
const buttons = computed(() => {
	const sw = { kind: 'switch' as const, label: i18n.ts._hata._uiV.switchUi, primary: props.primary !== 'stay' || props.stayLabel == null };
	if (props.stayLabel == null) return [sw];
	const st = { kind: 'stay' as const, label: props.stayLabel, primary: !sw.primary };
	return sw.primary ? [sw, st] : [st, sw];
});

/** 窓の外にあって、窓が inert にしたもの（戻すまで） */
let outside: HTMLElement[] = [];
/** 出る前にフォーカスのあった所（戻すまで） */
let before: Element | null = null;
let released = false;

/** 窓の外を戻し、前の所へフォーカスを返す（1 度だけ） */
function release() {
	if (released) return;
	released = true;
	for (const el of outside) el.inert = false;
	outside = [];
	if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
	before = null;
}

// Tab は窓のボタンの間だけを回る（モックは 2 つを行き来する）。Esc は何もしない。窓の中のキーは外へ出さない
function onKeydown(ev: KeyboardEvent) {
	ev.stopPropagation();
	if (ev.key !== 'Tab') return;
	ev.preventDefault();
	const list = [...(actsEl.value?.querySelectorAll('button') ?? [])];
	if (list.length === 0) return;
	const i = list.indexOf(window.document.activeElement as HTMLButtonElement);
	list[(i + (ev.shiftKey ? list.length - 1 : 1)) % list.length].focus();
}

watch(() => props.leaving, on => {
	if (on) release();
});

onMounted(() => {
	const veil = veilEl.value;
	outside = [...(veil?.parentElement?.children ?? [])].filter((el): el is HTMLElement => el !== veil && el instanceof HTMLElement && !el.inert);
	for (const el of outside) el.inert = true;
	before = window.document.activeElement;
	actsEl.value?.querySelector<HTMLButtonElement>('[data-primary]')?.focus({ preventScroll: true });
	if (props.leaving) release();
});
onBeforeUnmount(release);
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* ガラス（焚き火の世界の中の板）と、読みやすさの調整（--rd-*）は、部品どうしで共有する mixin（glass/_v-glass.scss）から取る */
.ls-veil, .ls-veil * { box-sizing: border-box; }
.glass { @include g.glass; }
.glass-btn { @include g.glass-btn; }

/* モック index.html 1126〜1141 行（.ls-ph は文節の塊を描く VLowSpecDialog にある） */
.ls-veil { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: max(20px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(20px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left)); background: rgba(10, 8, 7, .5); animation: ls-veil-in .3s ease; }
.ls-veil.leaving { opacity: 0; transition: opacity .24s ease; pointer-events: none; }
.ls-box { width: min(100%, 380px); display: grid; gap: 10px; text-align: center; padding: 22px 22px 18px; border-radius: 22px; color: var(--ink); animation: ls-box-in .4s cubic-bezier(.2, .8, .2, 1); }
.ls-icon { justify-self: center; font-size: 26px; color: #ffcf8a; line-height: 1; }
.ls-title { margin: 2px 0 0; font-size: 16px; font-weight: 700; line-height: 1.5; letter-spacing: .02em; }
.ls-text { margin: 0; font-size: 13px; line-height: 1.75; color: var(--ink-dim); }
.ls-acts { display: grid; gap: 8px; margin-top: 8px; }
.ls-acts .glass-btn { min-height: 42px; padding: 9px 16px; font-size: 13.5px; }
.ls-switch { font-weight: 700; background: rgba(255, 217, 168, .2); border-color: rgba(255, 217, 168, .5); }
:global(html.no-blur) .ls-box.glass { background: linear-gradient(160deg, rgba(38, 42, 54, .97), rgba(18, 21, 30, .97)); } /* ぼかしのない段（この警告が出る端末）では、後ろの字が透けないよう地を濃く */
.ls-acts .glass-btn:focus-visible { outline: 2px solid rgba(255, 217, 168, .8); outline-offset: 2px; }
@keyframes ls-veil-in { from { opacity: 0; } }
@keyframes ls-box-in { from { opacity: 0; transform: translateY(8px) scale(.98); } }
.ls-veil.calm, .ls-veil.calm .ls-box { animation: none; }
@media (prefers-reduced-motion: reduce) { .ls-veil, .ls-box { animation: none; } .ls-veil.leaving { transition: none; } }
</style>
