<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのホームの「アクティビティ」（HataFeed の通知）。
-->
<template>
<HataFeedHomeCard :labelId="labelId" :title="hActCopy.activity" icon="monitoring" kind="activity" delay=".14s" :count="unread > 0 ? (unread > 99 ? '99+' : unread) : null">
	<template #actions>
		<button type="button" class="hfl-press" :class="$style.iconButton" :aria-label="hActCopy.markAllAsRead" :title="hActCopy.markAllShort" :disabled="unread === 0" @click="emit('readAll')"><HataFeedIcon name="checks" :size="18" :stroke="2"/></button>
		<button type="button" class="hfl-press" :class="$style.iconButton" :aria-label="hActCopy.showAllNotifications" :title="hActCopy.showAllNotifications" @click="emit('all')"><HataFeedIcon name="chevronRight" :size="18" :stroke="2"/></button>
	</template>
	<div class="hfl-scroll" :class="$style.list">
		<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、まだ何も無いときに時計を見るハタキュ（夜は星を見る） -->
		<p v-if="!items.length" :class="$style.empty"><HataKyuArt name="checkingTime" night="stargazing" spot="empty" size="112px" :when="!loading"/>{{ loading ? hActCopy.loading : hActCopy.noNotificationsYet }}</p>
		<button v-for="item in items" :key="item.key" type="button" class="hfl-press hfl-row" :class="$style.row" @click="emit('open', item)">
			<span :class="$style.badge" :data-unread="item.unread"><HataFeedIcon :name="item.icon" :size="16" :stroke="2"/></span>
			<span :class="$style.text"><span><b><template v-if="item.user"><MkUserName :user="item.user as never"/></template><template v-else>{{ item.lead }}</template></b>{{ item.verb }}</span><span v-if="item.what" class="hfl-ell" :class="$style.what">{{ item.what }}</span></span>
			<span :class="$style.side"><MkTime :time="item.time" mode="relative"/><span v-if="item.unread" role="img" :aria-label="hActCopy.unread" :class="$style.unreadDot"></span></span>
		</button>
	</div>
</HataFeedHomeCard>
</template>

<script setup lang="ts">
import type { HataFeedActivityItem } from '@/utility/hatafeed-activity.js';
import HataFeedHomeCard from '@/components/hatafeed/HataFeedHomeCard.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import { i18n } from '@/i18n.js';
const hActCopy = i18n.ts._hata._hatafeed._homeActivity;

defineProps<{ labelId: string; items: HataFeedActivityItem[]; unread: number; loading: boolean }>();

const emit = defineEmits<{ readAll: []; all: []; open: [item: HataFeedActivityItem] }>();
</script>

<style module>
.iconButton {
	flex: none;
	width: 36px;
	height: 36px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	cursor: pointer;
}

.iconButton:disabled { cursor: default; }

.list {
	flex: 1;
	min-height: 0;
	padding-right: 4px;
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
	align-items: flex-start;
	gap: 10px;
	padding: 10px 2px;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.badge {
	flex: none;
	width: 34px;
	height: 34px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 12px;
	background: var(--hl-panel2);
	color: var(--hl-sub);
}

.badge[data-unread='true'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.text {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.text > span:first-child { font-size: 13px; line-height: 1.5; }

.what { font-size: 12px; color: var(--hl-muted); }

.side {
	flex: none;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 6px;
	font-size: 11px;
	color: var(--hl-muted);
}

.unreadDot {
	width: 8px;
	height: 8px;
	border-radius: 999px;
	background: var(--hl-accent);
}

:is(.iconButton, .row):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
