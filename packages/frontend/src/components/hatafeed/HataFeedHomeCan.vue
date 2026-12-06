<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのホームの「やれること」。2列×3段のタイル。
PC は高さ92px・右下に矢印。デッキの窓（compact）は高さ96px・名前 13.5px・矢印なし（キャンバス HataFeedDeck）。
-->
<template>
<HataFeedHomeCard :labelId="labelId" :title="canCopy.whatCanDo" icon="sparkles" kind="tight" delay=".06s">
	<div :class="$style.grid" :data-compact="compact || undefined">
		<button v-for="item in items" :key="item.label" type="button" class="hfl-press hfl-card hfl-can" :class="$style.can" @click="item.run()">
			<span class="hfl-can-glow" :class="$style.canGlow" aria-hidden="true"></span>
			<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、薄い線画のかわりにそのことをしているハタキュが角からのぞく -->
			<span class="hfl-can-bg" :class="$style.canBg" aria-hidden="true"><HataKyuArt :name="hataKyuTileArt(item.en) ?? 'searching'" :when="hataKyuTileArt(item.en) != null" spot="tile" :size="compact ? '84px' : '88px'"><span class="hfl-can-float"><HataFeedIcon :name="item.icon" :size="150" :stroke="1.1"/></span></HataKyuArt></span>
			<span :class="$style.canEn">{{ item.en }}</span>
			<span :class="$style.canRow"><b>{{ item.label }}</b><span v-if="!compact" class="hfl-can-go" :class="$style.canGo" aria-hidden="true"><HataFeedIcon name="arrowRight" :size="15" :stroke="2.4"/></span></span>
		</button>
	</div>
</HataFeedHomeCard>
</template>

<script setup lang="ts">
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedHomeCard from '@/components/hatafeed/HataFeedHomeCard.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import { hataKyuTileArt } from '@/utility/hata-kyu-look.js';
import { i18n } from '@/i18n.js';
const canCopy = i18n.ts._hata._hatafeed._homeCan;

defineProps<{
	labelId: string;
	items: readonly { label: string; en: string; icon: HataFeedIconName; run: () => void }[];
	compact: boolean;
}>();
</script>

<style module>
/* 札が伸びたぶん（高い窓）だけ、タイルも伸びる。伸びないときは92px */
.grid {
	flex: 1 0 auto;
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	grid-auto-rows: minmax(92px, 1fr);
	gap: 10px;
}

.grid[data-compact='true'] { flex: none; grid-auto-rows: 96px; }

.can {
	--hfl-can-line: var(--hl-line2);

	box-sizing: border-box;
	min-width: 0;
	/* 名前が2行になっても、段の高さ（92px）を押し広げない */
	height: 0;
	min-height: 100%;
	padding: 16px 16px 14px 18px;
	display: flex;
	flex-direction: column;
	justify-content: space-between;
	gap: 8px;
	border: 1px solid var(--hl-line);
	border-radius: 18px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.grid[data-compact='true'] > .can { padding: 14px 12px 12px 14px; }

.canGlow { background: radial-gradient(130% 110% at 100% 100%, var(--hl-accent-soft), transparent 62%); }

.canBg { color: var(--hl-accent); }

.canBg svg { display: block; }

.canEn {
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-size: 12px;
	letter-spacing: 0.08em;
	color: var(--hl-muted);
}

.canRow {
	display: flex;
	align-items: flex-end;
	gap: 8px;
}

.canRow > b {
	flex: 1;
	min-width: 0;
	font-size: 15px;
	line-height: 1.4;
}

.grid[data-compact='true'] .canRow > b { font-size: 13.5px; }

.canGo {
	flex: none;
	width: 30px;
	height: 30px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
	background: var(--hl-accent-fill, var(--hl-accent));
	color: var(--hl-on-accent);
}

/* キャンバス（1440px）より狭い PC では、名前が3行にならないように矢印を外す */
@container (max-width: 1340px) {
	.canGo { display: none; }
}

.can:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
