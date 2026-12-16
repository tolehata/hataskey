<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<HatagoesDialog :open="open" preferType="dialog" @close="emit('close')">
	<section :class="$style.themeModal" class="hg-new-home" :style="themeModalStyle" :aria-label="settingsCopy.chooseTheme" data-theme-modal>
		<header :class="$style.themeModalHead"><h2>{{ settingsCopy.chooseTheme }}</h2><button type="button" :aria-label="settingsCopy.close" @click="emit('close')"><i class="ti ti-x" aria-hidden="true"></i></button></header>
		<HataLookPicker :class="$style.lookPicker" :modelValue="look" compact :label="settingsCopy.newDesignTheme" :disabled="disabled" :motion="motion" @update:modelValue="emit('saveLook', $event)"/>
	</section>
</HatagoesDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HataLookPicker from './HataLookPicker.vue';
import HatagoesDialog from './HatagoesDialog.vue';
import { hataLookVars } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{ open: boolean; look: HataLookTheme; disabled?: boolean; motion?: boolean }>(), { motion: true });
const emit = defineEmits<{ close: []; saveLook: [theme: HataLookTheme] }>();
const settingsCopy = i18n.ts._hata._hatask._goesSettings;
// 窓は body に出るので、今のテーマの色を窓の中に置く。
const themeModalStyle = computed(() => hataLookVars(props.look));
</script>

<style lang="scss" module>
.lookPicker { margin-top: 12px; }
.themeModal { box-sizing: border-box; width: min(760px, calc(100vw - 32px)); max-height: min(80dvh, 820px); overflow-y: auto; padding: 0 20px 22px; border-radius: 24px; background: var(--hl-panel); color: var(--hl-text); }
/* 旗鯖fork(2026-11-20 利用者の指摘): スマホ（600px 以下）は、上の見出しと下のナビの両方を避けた高さに収め（中はスクロール）、画面の真ん中に出す */
@media (max-width: 600px) {
	.themeModal { width: calc(100vw - 32px); max-height: calc(100dvh - 200px); margin-bottom: 20px; padding: 0 14px 18px; }
}
/* 旗鯖fork(2026-11-21 利用者の指摘): スクロールしても見出しと ✕ が窓の上に残るように貼り付ける */
.themeModalHead { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 -20px; padding: 18px 20px 10px; background: var(--hl-panel); }
.themeModalHead h2 { margin: 0; font-size: 18px; }
.themeModalHead button { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font-size: 20px; cursor: pointer; }
.themeModalHead button:hover { background: var(--hl-accent-soft); color: var(--hl-text); }
@media (max-width: 600px) {
	.themeModalHead { margin: 0 -14px; padding: 16px 14px 10px; }
}
</style>
