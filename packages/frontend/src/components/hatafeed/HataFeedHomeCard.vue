<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのホームの1枚（見出しのアイコン・名前・件数・右のボタン＋中身）。
余白はキャンバス HataFeedPC / HataFeedDeck のセクションごとの値（kind）。
-->
<template>
<!-- 旗鯖fork(2026-12-02): data-kyu-* はハタキュテーマの手描きの線・丸ゴシックの見出し・記号・件数の印（components/hatakyu/hata-kyu-look.scss） -->
<section class="hfl-rise" :class="$style.card" data-kyu-card="after" data-kyu-static :data-kind="kind" :style="delay ? { animationDelay: delay } : undefined" :aria-labelledby="labelId">
	<div :class="$style.head">
		<h2 :id="labelId" :class="$style.title" data-kyu-heading><span :class="$style.mark" data-kyu-mark :data-accent="accent || undefined"><HataFeedIcon :name="icon" :size="18" :stroke="2"/></span>{{ title }}<span v-if="count != null" :class="$style.count" data-kyu-count :data-tone="countTone">{{ count }}</span></h2>
		<slot name="actions"></slot>
	</div>
	<slot></slot>
</section>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

withDefaults(defineProps<{
	labelId: string;
	title: string;
	icon: HataFeedIconName;
	/** 余白の組。todo＝対応が必要／tight＝やれること・軌跡／issues／activity */
	kind: 'todo' | 'tight' | 'issues' | 'activity';
	/** 見出しのアイコンを塗る（対応が必要） */
	accent?: boolean;
	count?: string | number | null;
	countTone?: 'fill' | 'line';
	delay?: string;
}>(), { accent: false, count: null, countTone: 'fill', delay: undefined });
</script>

<style module>
.card {
	flex: none;
	min-width: 0;
	box-sizing: border-box;
	padding: 16px 18px;
	display: flex;
	flex-direction: column;
	gap: 12px;
	border: 1px solid var(--hl-line);
	border-radius: 22px;
	background: var(--hl-panel);
	color: var(--hl-text);
}

.card[data-kind='tight'] { padding: 14px 18px; }

.card[data-kind='issues'] { min-height: 0; padding: 16px 18px 8px; gap: 8px; }

.card[data-kind='activity'] { min-height: 0; padding: 16px 12px 8px 18px; gap: 8px; }

.head { display: flex; align-items: center; gap: 10px; }

.card[data-kind='activity'] > .head { gap: 6px; }

.title {
	flex: 1;
	min-width: 0;
	margin: 0;
	display: flex;
	align-items: center;
	gap: 10px;
	font-size: 17px;
	font-weight: 700;
}

.mark {
	flex: none;
	width: 32px;
	height: 32px;
	border-radius: 10px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
}

.mark[data-accent='true'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.count {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 22px;
	height: 22px;
	border-radius: 999px;
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 12px;
	line-height: 1;
}

.count[data-tone='fill'] { padding: 0 6px; background: var(--hl-accent); color: var(--hl-on-accent); }

.count[data-tone='line'] { padding: 0 5px; border: 1.5px solid var(--hl-accent); color: var(--hl-text); }
</style>
