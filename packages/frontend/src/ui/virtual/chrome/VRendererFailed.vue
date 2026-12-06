<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
描き手を立ち上げられない・景色を組めないときの窓（設計 6.2）。形は低スペックの警告（モック ui/low-spec-dialog.js と index.html の .ls-*）と同じ。
画面の真ん中のガラスの窓に、注意の絵（真ん中）と、モックの文「この端末では表示できませんでした（…）」、ボタン「ほかの UI に切り替える」。
UI V を選んだ人が ?ui= を知らなくても出られるように、押すと UI の選択画面（MkUISetup）を開く。窓は閉じない（景色は止まったまま）。
起動画面（z-index 50）の上に出す（z-index 60）。窓の外（景色の層と起動画面）は押せない・読み上げない。
共通の層（XCommon）は窓の外に置かれていないので、開いた UI の選択画面は押せる。
モックとの違い：文は題（「この端末では表示できませんでした」）と、その下の理由（「（…）」）に分けて出す（つなげるとモックの文と一字一句同じ）。
題の折り返しは、文節の span（.ls-ph）の代わりに word-break: auto-phrase に任せる（文が言語ファイルにあるため）。
-->

<template>
<div ref="veilEl" :class="[$style['ls-veil'], { [$style.calm]: calm }]">
	<div
		:class="[$style['ls-box'], $style.glass, 'glass']"
		role="alertdialog"
		aria-modal="true"
		:aria-labelledby="titleId"
		:aria-describedby="textId"
		@keydown="onKeydown"
	>
		<i class="ti ti-alert-triangle" :class="$style['ls-icon']" aria-hidden="true"></i>
		<h2 :id="titleId" :class="$style['ls-title']">{{ i18n.ts._hata._uiV.rendererFailed.title }}</h2>
		<p :id="textId" :class="$style['ls-text']">{{ i18n.tsx._hata._uiV.rendererFailed.detail({ message }) }}</p>
		<div :class="$style['ls-acts']">
			<button ref="goEl" type="button" :class="[$style['glass-btn'], $style['ls-switch'], 'glass-btn']" @click="openUiSetup">{{ i18n.ts._hata._uiV.switchUi }}</button>
		</div>
	</div>
</div>
</template>

<script lang="ts">
let uid = 0;
</script>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { openUiSetup } from '../open-ui-setup.js';
import { i18n } from '@/i18n.js';

defineProps<{
	/** 立ち上げられなかった理由（rendererFailed の message。描き手の出した文のまま） */
	message: string;
}>();

const titleId = `ls-title-${++uid}`;
const textId = `${titleId}-text`;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const veilEl = useTemplateRef<HTMLElement>('veilEl');
const goEl = useTemplateRef<HTMLButtonElement>('goEl');

/** 窓の外にあって、窓が押せなくしたもの（外したときに戻す） */
let outside: HTMLElement[] = [];
let before: Element | null = null;

// Tab は窓のボタンの間だけを回る（ボタンは 1 つ）。Esc は何もしない（閉じる先がない）
function onKeydown(ev: KeyboardEvent) {
	ev.stopPropagation();
	if (ev.key !== 'Tab') return;
	ev.preventDefault();
	goEl.value?.focus();
}

onMounted(() => {
	const veil = veilEl.value;
	// 窓の外のもの（UI V の景色の層・起動画面）は押せない・読み上げない
	outside = [...(veil?.parentElement?.children ?? [])].filter((c): c is HTMLElement => c !== veil && c instanceof HTMLElement && !c.inert);
	for (const c of outside) c.inert = true;
	before = window.document.activeElement;
	goEl.value?.focus({ preventScroll: true });
});
onBeforeUnmount(() => {
	for (const c of outside) c.inert = false;
	outside = [];
	if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
});
</script>

<style lang="scss" module>
/* ガラス（焚き火の世界の中の板。後ろの景色がにじんで透ける）。モック index.html の .glass・.glass-btn と、読みやすさの調整（--rd-*）の写し。
   要素には景色の側（world/readability.js）が探す素の class 名（glass・glass-btn）も付ける。部品どうしで共有する形は glass/ の SCSS（Task 16）が受け持つ */
.ls-veil, .ls-veil * { box-sizing: border-box; }
.glass { background: linear-gradient(160deg, rgba(255,255,255,calc(.14 * var(--rd-sheen,1))), rgba(255,255,255,calc(.04 * var(--rd-sheen,1))) 42%, rgba(255,214,170,calc(.05 * var(--rd-sheen,1)))), linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))); -webkit-backdrop-filter: blur(18px) saturate(1.5); backdrop-filter: blur(18px) saturate(1.5); border: 1px solid rgba(255,255,255,.18); box-shadow: inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(255,200,150,.08), 0 12px 32px rgba(0,0,0,.35); color: var(--ink); }
.glass-btn { font: inherit; color: var(--ink); background: linear-gradient(rgba(255,255,255,calc(.08 * var(--rd-sheen,1))), rgba(255,255,255,calc(.08 * var(--rd-sheen,1)))), linear-gradient(rgba(6,10,18,var(--rd-dark-btn,var(--rd-dark,0))), rgba(6,10,18,var(--rd-dark-btn,var(--rd-dark,0)))); border: 1px solid rgba(255,255,255,.16); border-radius: 999px; padding: 7px 12px; cursor: pointer; transition: background .2s, transform .2s; }
.glass-btn:hover { background: linear-gradient(rgba(255,255,255,calc(.16 * var(--rd-sheen,1))), rgba(255,255,255,calc(.16 * var(--rd-sheen,1)))), linear-gradient(rgba(6,10,18,var(--rd-dark-btn,var(--rd-dark,0))), rgba(6,10,18,var(--rd-dark-btn,var(--rd-dark,0)))); }
.glass-btn:active { transform: scale(.96); }
/* 読みやすさの調整（小さなUI 仕様 5.5）。板ごとに --rd-sheen（照り）・--rd-dim（薄い文字）・--rd-dark（暗い層）・--rd-shadow（文字の影）を書く */
.glass, .glass-btn { --ink-dim: rgba(244, 239, 232, var(--rd-dim, .62)); }
.glass { text-shadow: 0 1px calc(var(--rd-shadow, 0) * 7px) rgba(0, 0, 0, calc(var(--rd-shadow, 0) * .6)); }
/* パネルの中のボタンは、パネルの暗い層の上にあるので、自分では重ねない */
.glass .glass-btn { --rd-dark-btn: 0; }
.glass-btn:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
:global(html.no-blur) .glass { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
:global(html.no-blur) .glass { background: linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), linear-gradient(160deg, rgba(40,46,60,.86), rgba(18,22,32,.84)); }

/* 低スペックの警告と同じ形の窓 */
.ls-veil { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: max(20px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(20px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left)); background: rgba(10, 8, 7, .5); animation: ls-veil-in .3s ease; }
.ls-box { width: min(100%, 380px); display: grid; gap: 10px; text-align: center; padding: 22px 22px 18px; border-radius: 22px; color: var(--ink); animation: ls-box-in .4s cubic-bezier(.2, .8, .2, 1); }
.ls-icon { justify-self: center; font-size: 26px; color: #ffcf8a; line-height: 1; }
.ls-title { margin: 2px 0 0; font-size: 16px; font-weight: 700; line-height: 1.5; letter-spacing: .02em; word-break: auto-phrase; line-break: strict; text-wrap: balance; }
.ls-text { margin: 0; font-size: 13px; line-height: 1.75; color: var(--ink-dim); overflow-wrap: anywhere; }
.ls-acts { display: grid; gap: 8px; margin-top: 8px; }
.ls-acts .glass-btn { min-height: 42px; padding: 9px 16px; font-size: 13.5px; }
.ls-switch { font-weight: 700; background: rgba(255, 217, 168, .2); border-color: rgba(255, 217, 168, .5); }
:global(html.no-blur) .ls-box.glass { background: linear-gradient(160deg, rgba(38, 42, 54, .97), rgba(18, 21, 30, .97)); } /* ぼかしのない段では、後ろの字が透けないよう地を濃く */
.ls-acts .glass-btn:focus-visible { outline: 2px solid rgba(255, 217, 168, .8); outline-offset: 2px; }
@keyframes ls-veil-in { from { opacity: 0; } }
@keyframes ls-box-in { from { opacity: 0; transform: translateY(8px) scale(.98); } }
.ls-veil.calm, .ls-veil.calm .ls-box { animation: none; }
@media (prefers-reduced-motion: reduce) { .ls-veil, .ls-box { animation: none; } }
</style>
