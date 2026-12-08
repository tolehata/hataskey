<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
描き手の装置を失ったときの窓（眠りからの戻り・GPU の切り替え・GPU プロセスの落ち）。景色は止まっているので、知らせて出口を出す。
形は VRendererFailed と同じで、窓・フォーカス・窓の外の inert は VLsWindow を分け合う（台帳の R30）。
強いボタン（先に並び、最初にフォーカスが当たる）は「読み込み直す」（押せば元に戻る見込みが一番高い）。VLsWindow の primary="stay" で入れ替え、
「ほかの UI に切り替える」は 2 つ目に添える。窓は閉じない（景色は戻らない）。
three の出す理由（英語の開発者向けの文）は窓に出さない（console には three が残す）。
-->

<template>
<VLsWindow :class="$style.lost" :calm="calm" :stayLabel="i18n.ts._hata._uiV.deviceLost.reload" primary="stay" @switch="openUiSetup" @stay="reloadPage">
	<template #title>{{ i18n.ts._hata._uiV.deviceLost.title }}</template>
	<template #text>{{ i18n.ts._hata._uiV.deviceLost.detail }}</template>
</VLsWindow>
</template>

<script lang="ts" setup>
import { openUiSetup } from '../open-ui-setup.js';
import { reloadPage } from '../reload-page.js';
import VLsWindow from './VLsWindow.vue';
import { i18n } from '@/i18n.js';

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<style lang="scss" module>
.lost :global(.ls-title) { word-break: auto-phrase; line-break: strict; text-wrap: balance; }
.lost :global(.ls-text) { overflow-wrap: anywhere; }
</style>
