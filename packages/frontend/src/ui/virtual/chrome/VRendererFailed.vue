<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
描き手を立ち上げられない・景色を組めないときの窓（設計 6.2）。形は低スペックの警告と同じで、窓・フォーカス・窓の外の inert・強いボタンは
VLsWindow を分け合う（台帳の R30）。画面の真ん中のガラスの窓に、注意の絵（真ん中）と、モックの文「この端末では表示できませんでした（…）」、
ボタン「ほかの UI に切り替える」。UI V を選んだ人が ?ui= を知らなくても出られるように、押すと UI の選択画面（MkUISetup）を開く。
窓は閉じない（景色は止まったまま）。起動画面（z-index 50）の上に出す（z-index 60）。窓の外（景色の層と起動画面）は押せない・読み上げない。
共通の層（XCommon）は窓の外に置かれていないので、開いた UI の選択画面は押せる。
モックとの違い：文は題（「この端末では表示できませんでした」）と、その下の理由（「（…）」）に分けて出す（つなげるとモックの文と一字一句同じ）。
題の折り返しは、文節の span（.ls-ph）の代わりに word-break: auto-phrase に任せる（文が言語ファイルにあるため）。理由は描き手の出した文のままなので、どこでも折り返す。
-->

<template>
<VLsWindow :class="$style.failed" :calm="calm" @switch="openUiSetup">
	<template #title>{{ i18n.ts._hata._uiV.rendererFailed.title }}</template>
	<template #text>{{ i18n.tsx._hata._uiV.rendererFailed.detail({ message }) }}</template>
</VLsWindow>
</template>

<script lang="ts" setup>
import { openUiSetup } from '../open-ui-setup.js';
import VLsWindow from './VLsWindow.vue';
import { i18n } from '@/i18n.js';

defineProps<{
	/** 立ち上げられなかった理由（rendererFailed の message。描き手の出した文のまま） */
	message: string;
}>();

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<style lang="scss" module>
/* 題と理由の折り返し（VLsWindow の .ls-title・.ls-text に足す。素の class 名で当てる） */
.failed :global(.ls-title) { word-break: auto-phrase; line-break: strict; text-wrap: balance; }
.failed :global(.ls-text) { overflow-wrap: anywhere; }
</style>
