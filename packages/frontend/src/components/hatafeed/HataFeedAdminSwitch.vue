<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の管理の画面の、横いっぱいのスイッチ（キャンバス HataFeedIssueAdmin の role=switch。つまみは .3 秒で動く）。
-->
<template>
<button type="button" role="switch" class="hfl-press" :class="$style.row" :data-phone="phone || undefined" :aria-checked="on" :disabled="disabled" @click="emit('toggle')">
	<HataFeedIcon v-if="icon" :name="icon" :size="18" :stroke="2"/>
	<span :class="$style.label">{{ label }}</span>
	<span :class="$style.track" :data-on="on" aria-hidden="true"><span :class="$style.knob"></span></span>
</button>
</template>

<script setup lang="ts">
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

withDefaults(defineProps<{ on: boolean; label: string; icon?: HataFeedIconName; phone?: boolean; disabled?: boolean }>(), { icon: undefined, phone: false, disabled: false });
const emit = defineEmits<{ toggle: [] }>();
</script>

<style module>
.row {
	flex: none;
	width: 100%;
	box-sizing: border-box;
	min-height: 48px;
	padding: 0 12px;
	display: flex;
	align-items: center;
	gap: 10px;
	border: 1px solid var(--hl-line);
	border-radius: 14px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font: inherit;
	font-size: 14px;
	cursor: pointer;
}

.row[data-phone='true'] { min-height: 52px; padding: 0 14px; background: var(--hl-panel); font-size: 15px; }

.row:disabled { opacity: 0.6; cursor: default; }

.label { flex: 1; min-width: 0; text-align: left; }

.track {
	flex: none;
	box-sizing: border-box;
	width: 40px;
	height: 24px;
	padding: 3px;
	display: flex;
	border-radius: 999px;
	background: var(--hl-line2);
	transition: background-color 0.3s;
}

.track[data-on='true'] { background: var(--hl-accent); }

.knob {
	width: 18px;
	height: 18px;
	border-radius: 999px;
	background: var(--hl-panel);
	transition: transform 0.3s cubic-bezier(0.2, 0.75, 0.2, 1);
}

.track[data-on='true'] > .knob { background: var(--hl-on-accent); transform: translateX(16px); }

.row:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.track, .knob) { transition: none; }

@media (prefers-reduced-motion: reduce) { .track, .knob { transition: none; } }
</style>
