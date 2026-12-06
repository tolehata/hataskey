<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 再申請の前回の結果（キャンバス HataFeedEmojiAdmin* の role=note）。「再申請 前回 11/18 に見送り」と、そのときの理由。
-->
<template>
<div v-if="request.isResubmission" role="note" :class="$style.note"><HataFeedIcon name="refresh" :size="17" :stroke="2"/><span :class="$style.text"><span><b>{{ i18n.ts._hata._hatafeed._reviewBefore.resubmission }}</b><span v-if="before" :class="$style.when">{{ before.at ? (before.status === 'held' ? i18n.tsx._hata._hatafeed._reviewBefore.heldOn : i18n.tsx._hata._hatafeed._reviewBefore.declinedOn)({ day: formatEmojiDay(before.at) }) : before.status === 'held' ? i18n.ts._hata._hatafeed._reviewBefore.held : i18n.ts._hata._hatafeed._reviewBefore.declined }}</span></span><span v-if="before?.comment" :class="$style.reason">{{ before.comment }}</span></span></div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { formatEmojiDay } from '@/utility/hatafeed-emoji-format.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ request: HataFeedEmojiRequest }>();
const before = computed(() => props.request.resubmitOf ?? null);
</script>

<style module>
.note { padding: 10px 14px; display: flex; gap: 10px; border: 1px solid var(--hl-accent); border-radius: 14px; background: var(--hl-accent-soft); font-size: 13px; line-height: 1.6; }

.note > svg { flex: none; margin-top: 2px; color: var(--hl-accent); }

.text { flex: 1; min-width: 0; display: flex; flex-direction: column; }

.when { margin-left: 8px; font-size: 12px; color: var(--hl-muted); }

.reason { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
