<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 登録された絵文字の、画像の更新・取り下げの履歴（自分の申請の詳細・スマホのシート・審査で使う）。
-->
<template>
<div :class="$style.history">
	<b :class="$style.title"><HataFeedIcon name="history" :size="15" :stroke="2"/>{{ historyCopy.changeHistory }}</b>
	<p v-if="failed" role="alert" :class="$style.empty">{{ historyCopy.couldNotLoadHistory }}</p>
	<p v-else-if="!changes" :class="$style.empty">{{ historyCopy.loading }}</p>
	<p v-else-if="!changes.length" :class="$style.empty">{{ historyCopy.noChangeHistory }}</p>
	<div v-for="change in changes ?? []" :key="change.id" :class="$style.change">
		<div :class="$style.head"><b>{{ change.kind === 'withdraw' ? historyCopy.withdrawal : historyCopy.imageUpdate }}</b><span :class="$style.state">{{ LABEL[change.status] }}</span></div>
		<p :class="$style.reason">{{ change.reason }}</p>
		<div v-for="(event, index) in change.events" :key="index" :class="$style.event"><b>{{ index === 0 ? historyCopy.requested : LABEL[event.status] }}</b><span>{{ formatEmojiTime(event.at) }}</span><p v-if="event.comment">{{ event.comment }}</p></div>
	</div>
</div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { HataFeedEmojiChangeRequest } from '@/utility/hatafeed.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';
import { i18n } from '@/i18n.js';
const historyCopy = i18n.ts._hata._hatafeed._changeHistory;

const LABEL: Record<HataFeedEmojiChangeRequest['status'], string> = { pending: historyCopy.awaitingReview, held: historyCopy.hold, approved: historyCopy.approved, rejected: historyCopy.rejected };

const props = defineProps<{ requestId: string }>();
const changes = ref<HataFeedEmojiChangeRequest[] | null>(null);
const failed = ref(false);

onMounted(async () => {
	try {
		changes.value = await misskeyApi('hata/feedback/emoji-change-requests', { originalRequestId: props.requestId, limit: 30 }) as unknown as HataFeedEmojiChangeRequest[];
	} catch {
		failed.value = true;
	}
});
</script>

<style module>
.history { display: flex; flex-direction: column; gap: 8px; }

.title { display: flex; align-items: center; gap: 6px; font-size: 13px; }

.empty { margin: 0; font-size: 12px; color: var(--hl-muted); }

.change { padding: 10px 14px; display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--hl-line); border-radius: 14px; }

.head { display: flex; align-items: center; gap: 8px; font-size: 13px; }

.head > b { flex: 1; }

.state { font-size: 12px; color: var(--hl-accent); }

.reason { margin: 0; font-size: 13px; color: var(--hl-sub); overflow-wrap: anywhere; }

.event { padding: 6px 0 0; display: flex; flex-wrap: wrap; gap: 2px 10px; border-top: 1px solid var(--hl-line); font-size: 12px; }

.event > b { flex: none; width: 64px; }

.event > span { flex: 1; font-family: Righteous, sans-serif; font-synthesis: none; color: var(--hl-muted); }

.event > p { flex: 1 0 100%; margin: 0; color: var(--hl-sub); overflow-wrap: anywhere; }
</style>
