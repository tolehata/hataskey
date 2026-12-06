<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): HataFeed のスマホの一覧の送り（キャンバス HataFeedMobile の perOpts と ‹ 1 / 3 ›）。
イシューの列と、やったこと（自分のイシュー・自分の申請）で共通（利用者の指示：やったことも <> で行き来できるように）。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.pager">
	<div role="radiogroup" :aria-label="pagerCopyX.perPage({ label })" :class="$style.per"><button v-for="item in HATAFEED_MOBILE_PAGE_SIZES" :key="item" type="button" role="radio" class="hfl-press" :class="$style.perButton" :aria-checked="size === item" @click="emit('size', item)">{{ pagerCopyX.perPageItem({ item }) }}</button></div>
	<span :class="$style.grow"></span>
	<nav :aria-label="pagerCopyX.pages({ label })" :class="$style.pages">
		<button type="button" class="hfl-press" :class="$style.page" :aria-label="pagerCopy.previousPage" :disabled="page <= 0" @click="emit('page', page - 1)"><HataFeedIcon name="chevronLeft" :size="18" :stroke="2"/></button>
		<span role="status" :aria-label="pagerCopyX.pageOf({ pages, p: page + 1 })" :class="$style.pageText">{{ page + 1 }} / {{ pages }}</span>
		<button type="button" class="hfl-press" :class="$style.page" :aria-label="pagerCopy.nextPage" :disabled="page >= pages - 1" @click="emit('page', page + 1)"><HataFeedIcon name="chevronRight" :size="18" :stroke="2"/></button>
	</nav>
</div>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-look.css';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { HATAFEED_MOBILE_PAGE_SIZES } from '@/utility/hatafeed-issue-list.js';
import { i18n } from '@/i18n.js';
const pagerCopy = i18n.ts._hata._hatafeed._mobilePager;
const pagerCopyX = i18n.tsx._hata._hatafeed._mobilePager;

withDefaults(defineProps<{
	/** 0 から */
	page: number;
	pages: number;
	size: number;
	/** 同じ画面に2つ以上あるときの、読み上げの前置き（「やったことの」など） */
	label?: string;
}>(), { label: '' });
const emit = defineEmits<{ page: [page: number]; size: [size: number] }>();
</script>

<style module>
.pager { margin-top: 2px; display: flex; align-items: center; gap: 8px; }

.grow { flex: 1; min-width: 0; }

.per { flex: none; display: flex; gap: 2px; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }

.perButton {
	height: 34px;
	min-width: 46px;
	padding: 0 10px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font: inherit;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;
	transition: background-color 0.3s, color 0.3s, transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
}

.perButton[aria-checked='true'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.pages { flex: none; display: flex; align-items: center; gap: 8px; }

.page {
	flex: none;
	width: 40px;
	height: 40px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: var(--hl-panel);
	color: var(--hl-text);
	cursor: pointer;
	transition: opacity 0.3s, transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
}

.page:disabled { opacity: 0.35; cursor: default; }

.pageText { min-width: 52px; text-align: center; font-family: Righteous, sans-serif; font-synthesis: none; font-size: 15px; color: var(--hl-sub); }

:is(.perButton, .page):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) :is(.perButton, .page) { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.perButton, .page { transition: none; }
}
</style>
