<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 審査の状態・結果の印（キャンバス HataFeedEmojiAdmin* の pill・badgeIcon・resPill）。
未処理＝薄い色、保留＝枠、承認済み＝落ち着いた面、リジェクト＝点線。審査一覧の「承認」は薄い色（accent）。
-->
<template>
<span v-if="iconOnly" role="img" :aria-label="label" :class="$style.badge" :data-tone="tone"><HataFeedIcon :name="icon" :size="15" :stroke="2"/></span>
<span v-else :class="$style.pill" :data-tone="accent && tone === 'approved' ? 'pending' : tone" :data-small="small || undefined"><HataFeedIcon :name="icon" :size="13" :stroke="2.2"/>{{ label }}</span>
</template>

<script setup lang="ts">
import type { EmojiReviewStatus } from '@/utility/hatafeed-emoji-review.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

withDefaults(defineProps<{
	tone: EmojiReviewStatus;
	label: string;
	icon: HataFeedIconName;
	/** 一覧の丸（28px） */
	iconOnly?: boolean;
	small?: boolean;
	/** 承認を目立つ色にする（審査一覧） */
	accent?: boolean;
}>(), { iconOnly: false, small: false, accent: false });
</script>

<style module>
.pill { flex: none; box-sizing: border-box; width: max-content; padding: 3px 10px 3px 8px; display: inline-flex; align-items: center; gap: 5px; border: 1px solid transparent; border-radius: 999px; font-size: 12px; font-weight: 700; }

.pill[data-small='true'] { padding: 2px 9px 2px 7px; gap: 4px; font-size: 11px; }

.badge { flex: none; box-sizing: border-box; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border: 1px solid transparent; border-radius: 999px; }

:is(.pill, .badge)[data-tone='pending'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

:is(.pill, .badge)[data-tone='held'] { border-color: var(--hl-accent); color: var(--hl-accent); }

:is(.pill, .badge)[data-tone='approved'] { background: var(--hl-panel2); color: var(--hl-sub); }

.pill[data-tone='approved'] { border-color: var(--hl-line2); }

:is(.pill, .badge):is([data-tone='rejected'], [data-tone='cancelled']) { border: 1px dashed var(--hl-line2); color: var(--hl-muted); }
</style>
