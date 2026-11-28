<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 登録された絵文字の、画像の更新・取り下げの履歴（自分の申請の詳細・スマホのシート・審査で使う）。
-->
<template>
<div :class="$style.history">
	<b :class="$style.title"><HataFeedIcon name="history" :size="15" :stroke="2"/>変更の履歴</b>
	<p v-if="failed" role="alert" :class="$style.empty">履歴を読み込めませんでした</p>
	<p v-else-if="!changes" :class="$style.empty">読み込み中</p>
	<p v-else-if="!changes.length" :class="$style.empty">変更の履歴はありません</p>
	<div v-for="change in changes ?? []" :key="change.id" :class="$style.change">
		<div :class="$style.head"><b>{{ change.kind === 'withdraw' ? '取り下げ' : '画像の更新' }}</b><span :class="$style.state">{{ LABEL[change.status] }}</span></div>
		<p :class="$style.reason">{{ change.reason }}</p>
		<div v-for="(event, index) in change.events" :key="index" :class="$style.event"><b>{{ index === 0 ? '申請' : LABEL[event.status] }}</b><span>{{ formatEmojiTime(event.at) }}</span><p v-if="event.comment">{{ event.comment }}</p></div>
	</div>
</div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { HataFeedEmojiChangeRequest } from '@/utility/hatafeed.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';

const LABEL: Record<HataFeedEmojiChangeRequest['status'], string> = { pending: '確認待ち', held: '保留', approved: '承認', rejected: 'リジェクト' };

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
