<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
連合なしにする前の確認（モック ui/post-form.js 75〜126 行の openConfirm と、index.html 1111〜1123 行の .pf-confirm の写し）。
投稿欄の中に開く小さなガラスの板。文言は本物の確認のまま（見出し・文・「連合なしにする」）で、文は文の区切りで改行する。
選ぶと choose を出す（'ok'・'neverShow'・やめるは null）。閉じる・ほかの所を押せなくする・ロケットへフォーカスを戻すのは、
埋め込んだ側（chrome/local-only-confirm.ts を使う VInputBar など）が受け持つ。Esc はこの板だけを閉じる（ページのキーには伝えない）。
-->

<template>
<div :class="c('pf-confirm', 'glass')" role="alertdialog" :aria-labelledby="titleId" :aria-describedby="textId" @keydown.stop="onKeydown">
	<div :class="c('pf-confirm-head')">
		<div :id="titleId" :class="c('pf-confirm-title')"><i class="ti ti-rocket-off" aria-hidden="true"></i><span>{{ i18n.ts.disableFederationConfirm }}</span></div>
		<button type="button" :class="c('glass-btn', 'icon-btn', 'small')" :aria-label="T.confirmCancel" :title="T.confirmCancel" @click="emit('choose', null)"><i class="ti ti-x" aria-hidden="true"></i></button>
	</div>
	<p :id="textId" :class="c('pf-confirm-text')"><template v-for="(s, i) in sentences" :key="i"><br v-if="i > 0">{{ s }}</template></p>
	<div :class="c('pf-confirm-acts')">
		<button ref="okEl" type="button" :class="c('glass-btn', 'pf-confirm-ok')" @click="emit('choose', 'ok')">{{ i18n.ts.disableFederationOk }}</button>
		<button type="button" :class="c('glass-btn', 'pf-confirm-never')" @click="emit('choose', 'neverShow')">{{ T.confirmNeverShow }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, useCssModule, useId, useTemplateRef } from 'vue';
import type { LocalOnlyChoice } from './local-only-confirm.js';
import { i18n } from '@/i18n.js';

const emit = defineEmits<{
	(ev: 'choose', choice: LocalOnlyChoice | null): void;
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const T = computed(() => i18n.ts._hata._uiV.postForm);
const titleId = `pf-confirm-title-${useId()}`;
const textId = `${titleId}-text`;
const okEl = useTemplateRef<HTMLButtonElement>('okEl');

/** 本物の確認の文を、文の区切り（。！？ と、英語などの . ! ? のあとの空白）で分ける。1 文目が行の途中で折り返されないように */
const sentences = computed(() => i18n.ts.disableFederationConfirmWarn.split(/(?<=[。！？])|(?<=[.!?])\s+/).filter(s => s !== ''));

function onKeydown(ev: KeyboardEvent) {
	if (ev.key !== 'Escape') return;
	ev.preventDefault();
	emit('choose', null);
}

onMounted(() => {
	okEl.value?.focus({ preventScroll: true });
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

.glass { @include g.glass; }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* 確認の板（モック 1113〜1122 行） */
.pf-confirm { display: grid; gap: 10px; padding: 14px 14px 12px; border-radius: 18px; background: linear-gradient(160deg, rgba(255,154,138,.16), rgba(255,255,255,.05) 55%, rgba(255,214,170,.04)); border-color: rgba(255,154,138,.3); animation: pf-confirm-in .36s cubic-bezier(.2,.8,.2,1); }
.pf-confirm-head { display: flex; align-items: center; gap: 8px; }
.pf-confirm-title { flex: 1; display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; }
.pf-confirm-title :global(.ti) { color: #ff9a8a; font-size: 18px; }
.pf-confirm-text { margin: 0; font-size: 13px; line-height: 1.7; color: var(--ink-dim); }
.pf-confirm-acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.pf-confirm-acts .glass-btn { flex: 1 1 auto; min-height: 40px; padding: 8px 14px; font-size: 13px; }
.pf-confirm-ok { font-weight: 700; background: rgba(255,217,168,.2); border-color: rgba(255,217,168,.5); }
.pf-confirm-never { color: #ff9a8a; border-color: rgba(255,154,138,.38); }
@keyframes pf-confirm-in { from { opacity: 0; transform: translateY(-6px) scale(.98); } }
@media (prefers-reduced-motion: reduce) { .pf-confirm { animation: none; } }
</style>
