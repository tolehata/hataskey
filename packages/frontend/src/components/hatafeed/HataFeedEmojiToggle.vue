<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の申請・審査の小さなスイッチ（キャンバス HataFeedEmoji* の role=switch。つまみは .25 秒で動く）。
-->
<template>
<button type="button" role="switch" :class="$style.toggle" :data-phone="phone || undefined" :aria-checked="on" :aria-label="label" :disabled="disabled" @click="emit('toggle')"><span :class="$style.knob"></span></button>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ on: boolean; label: string; phone?: boolean; disabled?: boolean }>(), { phone: false, disabled: false });
const emit = defineEmits<{ toggle: [] }>();
</script>

<style module>
.toggle { position: relative; flex: none; width: 46px; height: 28px; padding: 0; border: 0; border-radius: 999px; background: var(--hl-line2); cursor: pointer; transition: background-color 0.25s; }

.toggle[data-phone='true'] { width: 50px; height: 30px; }

.toggle[aria-checked='true'] { background: var(--hl-accent); }

.toggle:disabled { opacity: 0.6; cursor: default; }

.knob { position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 999px; background: #fff; transition: left 0.25s; }

.toggle[data-phone='true'] > .knob { width: 24px; height: 24px; }

.toggle[aria-checked='true'] > .knob { left: 21px; }

.toggle[data-phone='true'][aria-checked='true'] > .knob { left: 23px; }

.toggle:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.toggle, .knob) { transition: none; }

@media (prefers-reduced-motion: reduce) { .toggle, .knob { transition: none; } }
</style>
