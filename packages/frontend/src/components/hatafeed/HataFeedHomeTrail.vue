<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのホームの「軌跡」。絵文字とイシューの、3つの件数と内訳の帯。
PC は名前の右に件数、デッキの窓（compact）は名前の下に件数（キャンバス HataFeedDeck）。
-->
<template>
<HataFeedHomeCard :labelId="labelId" :title="i18n.ts._hata._hatafeed._homeTrail.title" icon="route" kind="tight" delay=".08s">
	<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、見出しの右に集計を眺めるハタキュ（カードの角に貼る） -->
	<HataKyuArt name="rankingView" spot="sticker" :size="compact ? '56px' : '62px'" :top="compact ? '4px' : '6px'" :right="compact ? '12px' : '14px'"/>
	<div :class="$style.trail">
		<div v-for="group in groups" :key="group.label" :class="$style.box">
			<div :class="$style.row" :data-compact="compact || undefined">
				<span :class="$style.name"><HataFeedIcon :class="$style.icon" :name="group.icon" :size="18" :stroke="2"/>{{ group.label }}</span>
				<dl :class="$style.stats"><div v-for="stat in group.stats" :key="stat.label"><dt class="hfl-ell">{{ stat.label }}</dt><dd :data-tone="stat.tone"><b>{{ stat.count }}</b><span v-if="i18n.ts._hata._hatafeed._homeTrail.unit.trim()">{{ i18n.ts._hata._hatafeed._homeTrail.unit }}</span></dd></div></dl>
			</div>
			<span role="img" :aria-label="group.barLabel" :class="$style.bar"><span v-for="(segment, index) in group.bar" :key="index" :data-tone="segment.tone" :style="{ width: `${segment.percent}%` }"></span></span>
		</div>
	</div>
</HataFeedHomeCard>
</template>

<script setup lang="ts">
import type { HataFeedTrailGroup } from '@/utility/hatafeed-home-data.js';
import HataFeedHomeCard from '@/components/hatafeed/HataFeedHomeCard.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import { i18n } from '@/i18n.js';

defineProps<{ labelId: string; groups: HataFeedTrailGroup[]; compact: boolean }>();
</script>

<style module>
.trail { flex: 1 0 auto; display: flex; flex-direction: column; gap: 8px; }

.box {
	flex: 1 0 auto;
	padding: 8px 14px 10px;
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: 8px;
	border-radius: 16px;
	background: var(--hl-panel2);
}

.row { display: flex; align-items: center; gap: 10px; }

.row[data-compact='true'] { flex-direction: column; align-items: stretch; gap: 4px; }

.name {
	flex: none;
	width: 78px;
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 13px;
	font-weight: 700;
}

.row[data-compact='true'] > .name { width: auto; }

.icon { flex: none; color: var(--hl-accent); }

.stats {
	flex: 1;
	min-width: 0;
	margin: 0;
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
}

.stats > div {
	min-width: 0;
	display: flex;
	flex-direction: column-reverse;
	gap: 1px;
}

.stats dt { font-size: 12px; color: var(--hl-muted); }

.stats dd {
	margin: 0;
	display: flex;
	align-items: baseline;
	gap: 2px;
	color: var(--hl-text);
}

.stats dd[data-tone='accent'] { color: var(--hl-accent); }

.stats dd[data-tone='sub'] { color: var(--hl-sub); }

.stats dd > b {
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 24px;
	line-height: 1.1;
}

.stats dd > span { font-size: 12px; }

.bar {
	display: flex;
	height: 6px;
	border-radius: 999px;
	overflow: hidden;
	background: var(--hl-accent-soft);
}

.bar > span { flex: none; }

.bar > span + span { margin-left: 2px; }

.bar > span[data-tone='accent'] { background: var(--hl-accent); }

.bar > span[data-tone='sub'] { background: var(--hl-sub); }
</style>
