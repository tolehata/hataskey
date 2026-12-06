<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 今週の申請枠（キャンバス HataFeedEmoji* の「あと◯件」・バー・右寄せの「11/30 復活」）。枠が多いときはバーを1本にする。
-->
<template>
<div :class="$style.card">
	<div :class="$style.head"><span :class="$style.label">{{ quotaCopy.weeksRequestQuota }}</span><I18n :src="quotaCopy.left" tag="span" :class="$style.left"><template #n><b>{{ quota.remaining }}</b></template></I18n></div>
	<span role="img" :aria-label="quotaCopyX.usedOf({ limit: quota.limit, used })" :class="$style.bars" :style="{ '--hfe-segments': segments.length }"><span v-for="(segment, index) in segments" :key="index" :class="$style.bar"><span :style="{ width: `${segment * 100}%` }"></span></span></span>
	<span v-if="quota.resetAt" :class="$style.reset"><HataFeedIcon name="clock" :size="13" :stroke="2"/>{{ quotaCopyX.backOn({ p: formatEmojiDay(quota.resetAt) }) }}</span>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { formatEmojiDay } from '@/utility/hatafeed-emoji-format.js';
import { i18n } from '@/i18n.js';
import I18n from '@/components/global/I18n.vue';
const quotaCopy = i18n.ts._hata._hatafeed._quotaCard;
const quotaCopyX = i18n.tsx._hata._hatafeed._quotaCard;

/** これより多い枠は、1本のバーで割合を見せる */
const MAX_SEGMENTS = 10;

const props = defineProps<{ quota: { limit: number; remaining: number; resetAt?: string | null } }>();

const used = computed(() => Math.max(0, props.quota.limit - props.quota.remaining));
const segments = computed(() => props.quota.limit <= 0 ? [] : props.quota.limit > MAX_SEGMENTS ? [Math.min(1, used.value / props.quota.limit)] : Array.from({ length: props.quota.limit }, (_, index) => index < used.value ? 1 : 0));
</script>

<style module>
.card { padding: 14px; display: flex; flex-direction: column; gap: 8px; border-radius: 16px; background: var(--hfe-card, var(--hl-panel2)); text-align: left; }

.head { display: flex; align-items: center; gap: 6px; }

.label { flex: 1; font-size: 12px; color: var(--hl-muted); }

.left { font-size: 13px; }

.left > b { margin: 0 3px; font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 20px; }

.bars { display: grid; grid-template-columns: repeat(var(--hfe-segments), minmax(0, 1fr)); gap: 4px; }

.bar { height: 6px; overflow: hidden; border-radius: 999px; background: var(--hl-line2); }

.bar > span { display: block; height: 100%; background: var(--hl-accent); }

.reset { display: flex; align-items: center; justify-content: flex-end; gap: 5px; font-size: 12px; color: var(--hl-muted); }
</style>
