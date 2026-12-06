<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 審査一覧の1件の詳細（キャンバス HataFeedEmojiAdmin* の ld）。PC は右の列、スマホは下から出るシート。
-->
<template>
<div :class="$style.detail">
	<HataFeedEmojiPair :url="row.imageUrl" :alt="`:${row.name}:`" :height="phone ? 104 : 130" :image="phone ? 56 : 72" :radius="18"/>
	<div :class="$style.head"><h2 class="hfl-ell">:{{ row.name }}:</h2><HataFeedEmojiReviewPill accent :tone="row.result" :label="EMOJI_REVIEW_RESULT[row.result].label" :icon="EMOJI_REVIEW_RESULT[row.result].icon"/></div>
	<dl :class="$style.list">
		<div><dt>{{ logDetailCopy.type }}</dt><dd>{{ EMOJI_REVIEW_LOG_KIND[row.kind].label }}</dd></div>
		<div><dt>{{ logDetailCopy.requester }}</dt><dd><MkUserName v-if="row.applicant" :user="row.applicant"/><template v-else>{{ logDetailCopy.unknown }}</template></dd></div>
		<div><dt>{{ logDetailCopy.reviewer }}</dt><dd><MkUserName v-if="row.reviewer" :user="row.reviewer"/><template v-else>{{ logDetailCopy.unknown }}</template></dd></div>
		<div><dt>{{ logDetailCopy.dateTime }}</dt><dd :class="$style.number">{{ formatEmojiDayHeading(row.at) }} {{ formatEmojiClock(row.at) }}</dd></div>
		<div><dt>{{ logDetailCopy.source }}</dt><dd>{{ emojiReviewSource(row) }}</dd></div>
	</dl>
	<div v-if="row.reason" :class="$style.reason"><span>{{ logDetailCopy.reason }}</span><span>{{ row.reason }}</span></div>
	<h3>{{ logDetailCopy.timeline }}</h3>
	<ol :class="$style.events"><li v-for="(event, index) in row.events" :key="index" :data-last="index === row.events.length - 1 || undefined"><span :class="$style.dot" aria-hidden="true"></span><span><b>{{ emojiReviewEventLabel(event.status) }}</b><span :class="$style.who"><span :class="$style.number">{{ formatEmojiTime(event.at) }}</span><template v-if="event.actor"> ・ <MkUserName :user="event.actor"/></template></span></span></li></ol>
</div>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-look.css';
import type { EmojiReviewLogRow } from '@/utility/hatafeed-emoji-review.js';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedEmojiReviewPill from '@/components/hatafeed/HataFeedEmojiReviewPill.vue';
import { EMOJI_REVIEW_LOG_KIND, EMOJI_REVIEW_RESULT, emojiReviewEventLabel, emojiReviewSource } from '@/utility/hatafeed-emoji-review.js';
import { formatEmojiClock, formatEmojiDayHeading, formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';
import { i18n } from '@/i18n.js';
const logDetailCopy = i18n.ts._hata._hatafeed._reviewLogDetail;

withDefaults(defineProps<{ row: EmojiReviewLogRow; phone?: boolean }>(), { phone: false });
</script>

<style module>
.detail { display: flex; flex-direction: column; gap: 14px; }

.head { display: flex; align-items: center; gap: 10px; }

.head > h2 { flex: 1; min-width: 0; margin: 0; font-size: 20px; }

.list { margin: 0; display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 16px; }

.list > div { padding: 9px 14px; display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 10px; }

.list > div + div { border-top: 1px solid var(--hl-line); }

.list dt { font-size: 12px; color: var(--hl-muted); }

.list dd { margin: 0; font-size: 13px; overflow-wrap: anywhere; }

.number { font-family: Righteous, 'Zen Kaku Gothic New', sans-serif; font-synthesis: none; }

.reason { padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; border-radius: 14px; background: var(--hl-panel2); }

.reason > span:first-child { font-size: 12px; color: var(--hl-muted); }

.reason > span:last-child { font-size: 13px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }

.detail > h3 { margin: 2px 0 0; font-size: 13px; color: var(--hl-muted); }

.events { margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; list-style: none; }

.events > li { position: relative; display: flex; gap: 12px; }

.events > li::before { content: ''; position: absolute; top: 18px; bottom: -6px; left: 5px; width: 2px; background: var(--hl-line); }

.events > li[data-last='true']::before { background: transparent; }

.dot { flex: none; box-sizing: border-box; width: 12px; height: 12px; margin-top: 4px; border: 2px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel); }

.events > li[data-last='true'] > .dot { border: 0; background: var(--hl-accent); }

.events > li > span:last-child { flex: 1; min-width: 0; display: flex; flex-direction: column; font-size: 13px; }

.who { font-size: 12px; color: var(--hl-muted); }
</style>
