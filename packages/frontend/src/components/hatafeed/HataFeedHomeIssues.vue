<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのホームの「イシュー」。状態の札・題名・番号・カテゴリ・時刻・返信といいねの数。
-->
<template>
<HataFeedHomeCard :labelId="labelId" :title="hIssuesCopy.issues" icon="issue" kind="issues" delay=".1s" :count="total" countTone="line">
	<template #actions>
		<button type="button" class="hfl-press" :class="$style.all" @click="emit('all')">{{ hIssuesCopy.all }}<HataFeedIcon name="chevronRight" :size="14" :stroke="2"/></button>
	</template>
	<div class="hfl-scroll" :class="$style.list">
		<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、イシューが無いときにハートを抱くハタキュ -->
		<p v-if="!issues.length" :class="$style.empty"><HataKyuArt name="heartHug" spot="empty" size="128px" :when="!loading"/>{{ loading ? hIssuesCopy.loading : hIssuesCopy.noIssues }}</p>
		<button v-for="issue in issues" :key="issue.id" type="button" class="hfl-press hfl-row" :class="$style.row" @click="emit('open', issue.id)">
			<HataFeedStatusPill :status="issue.status"/>
			<span :class="$style.text"><span class="hfl-ell">{{ issue.title }}</span><span class="hfl-ell" :class="$style.meta"><span :class="$style.no">#{{ issue.number }}</span> ・ {{ categoryLabel[issue.category] }} ・ <MkTime :time="issue.createdAt" mode="relative"/></span></span>
			<span :class="$style.side"><span><HataFeedIcon name="reply" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="hIssuesCopy.comments"/>{{ issue.commentsCount }}</span><span><HataFeedIcon name="heart" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="hIssuesCopy.likes"/>{{ issue.agreementsCount }}</span></span>
		</button>
	</div>
</HataFeedHomeCard>
</template>

<script setup lang="ts">
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import HataFeedHomeCard from '@/components/hatafeed/HataFeedHomeCard.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedStatusPill from '@/components/hatafeed/HataFeedStatusPill.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import { categoryLabel } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const hIssuesCopy = i18n.ts._hata._hatafeed._homeIssues;

defineProps<{
	labelId: string;
	issues: HataFeedHomeIssue[];
	total: number;
	loading: boolean;
}>();

const emit = defineEmits<{ all: []; open: [id: string] }>();
</script>

<style module>
.all {
	flex: none;
	height: 36px;
	padding: 0 10px 0 14px;
	display: flex;
	align-items: center;
	gap: 4px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
	cursor: pointer;
}

.list {
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

.empty {
	margin: 0;
	padding: 24px 0;
	text-align: center;
	color: var(--hl-muted);
	font-size: 13px;
}

.row {
	flex: none;
	width: 100%;
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 2px;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.text {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.text > span:first-child { font-size: 14px; font-weight: 500; }

.meta { font-size: 12px; color: var(--hl-muted); }

.no { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; }

.side {
	flex: none;
	display: flex;
	gap: 12px;
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 13px;
	color: var(--hl-sub);
}

.side > span {
	display: flex;
	align-items: center;
	gap: 3px;
}

:is(.all, .row):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
