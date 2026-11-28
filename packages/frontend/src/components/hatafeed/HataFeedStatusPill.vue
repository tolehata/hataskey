<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの状態のピル（キャンバス HataFeedPC の pillFor）。
受付中から対応中まで＝アクセントの薄い地、解決済み＝細い線、見送り・用途不明・受付終了＝点線。アイコンは状態ごと。
-->
<template>
<span :class="$style.pill" :data-tone="hataFeedTone(status)" :data-big="big || undefined" :data-small="small || undefined"><HataFeedIcon :name="HATAFEED_STATUS_ICON[status]" :size="small ? 12 : 13" :stroke="small ? 2.3 : 2.2"/>{{ statusLabel[status] }}</span>
</template>

<script setup lang="ts">
import type { HataFeedStatus } from '@/utility/hatafeed.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { HATAFEED_STATUS_ICON, hataFeedTone } from '@/utility/hatafeed-look.js';
import { statusLabel } from '@/utility/hatafeed.js';

withDefaults(defineProps<{
	status: HataFeedStatus;
	/** 詳細の見出しなどの少し大きいもの */
	big?: boolean;
	/** スマホのカードの小さいもの */
	small?: boolean;
}>(), { big: false, small: false });
</script>

<style module>
.pill {
	flex: none;
	display: inline-flex;
	align-items: center;
	gap: 5px;
	width: max-content;
	box-sizing: border-box;
	padding: 2px 9px 2px 7px;
	border-radius: 999px;
	font-size: 11px;
	font-weight: 700;
}

.pill[data-big='true'] { padding: 3px 10px 3px 8px; font-size: 12px; }

.pill[data-small='true'] { gap: 4px; padding: 1px 8px 1px 6px; }

.pill[data-tone='active'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.pill[data-tone='done'] { border: 1px solid var(--hl-line2); background: var(--hl-panel2); color: var(--hl-sub); }

.pill[data-tone='off'] { border: 1px dashed var(--hl-line2); color: var(--hl-muted); }
</style>
