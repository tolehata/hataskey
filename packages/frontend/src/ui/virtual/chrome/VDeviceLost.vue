<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
描き手の装置を失ったときの窓（眠りからの戻り・GPU の切り替え・GPU プロセスの落ち）。景色は止まっているので、知らせて出口を出す。
形は VRendererFailed と同じで、窓・フォーカス・窓の外の inert は VLsWindow を分け合う（台帳の R30）。
VLsWindow の強いボタンは「ほかの UI に切り替える」で、2 つ目のボタン（stay）を「読み込み直す」にする。窓は閉じない（景色は戻らない）。
理由（描き手の出した文）は、あれば題の下に出す。
-->

<template>
<VLsWindow :class="$style.lost" :calm="calm" :stayLabel="i18n.ts._hata._uiV.deviceLost.reload" @switch="openUiSetup" @stay="reloadPage">
	<template #title>{{ i18n.ts._hata._uiV.deviceLost.title }}</template>
	<template #text>{{ text }}</template>
</VLsWindow>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { openUiSetup } from '../open-ui-setup.js';
import { reloadPage } from '../reload-page.js';
import VLsWindow from './VLsWindow.vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 失った理由（描き手の出した文のまま。空なら出さない） */
	message: string;
}>();

const text = computed(() => props.message === ''
	? i18n.ts._hata._uiV.deviceLost.detail
	: `${i18n.ts._hata._uiV.deviceLost.detail} ${i18n.tsx._hata._uiV.rendererFailed.detail({ message: props.message })}`);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<style lang="scss" module>
.lost :global(.ls-title) { word-break: auto-phrase; line-break: strict; text-wrap: balance; }
.lost :global(.ls-text) { overflow-wrap: anywhere; }
</style>
