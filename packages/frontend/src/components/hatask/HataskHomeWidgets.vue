<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask 統合の段階⑥。統合ホームのウィジェット（既存のウィジェットから2つまで。キャンバス MergedPC の Focus の下）。
既存のウィジェット（src/widgets の `widget-*`）をそのまま置き、本体のテーマの変数（--MI_THEME-*）を統合ホームの色（--hl-*）で
上書きして溶け込ませる。ウィジェットの設定（updateProps）はホームの配置（homeV4 の widgetData）に保存する。
-->
<template>
<div v-if="widgets.length" :class="$style.root" role="group" :aria-label="miscCopy.widgets" :data-count="widgets.length" :data-tile="widgets.includes('onlineUsers') || undefined" data-home-widgets>
	<div v-for="id in widgets" :key="id" data-kyu-card="after" data-kyu-static :class="$style.slot" :data-widget="id">
		<!-- 旗鯖fork(2026-11-26 利用者の指摘): オンラインユーザーは、横長の帯に小さい文だけだったので、ホームの札の形（大きな数字）にする -->
		<HataskHomeOnlineUsers v-if="id === 'onlineUsers'"/>
		<component :is="`widget-${id}`" v-else :widget="{ id: `hatask-home-${id}`, name: id, data: layout.widgetData[id] ?? {} }" @updateProps="data => saveData(id, data)"/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { HataskHomeLayout, HataskHomeWidgetId } from '@/utility/hatask-home-layout.js';
import HataskHomeOnlineUsers from '@/components/hatask/HataskHomeOnlineUsers.vue';
import { i18n } from '@/i18n.js';
const miscCopy = i18n.ts._hata._hatask._misc;

const props = defineProps<{ layout: HataskHomeLayout; save?: (layout: HataskHomeLayout) => Promise<void> }>();
const widgets = computed(() => props.layout.widgets);

function saveData(id: HataskHomeWidgetId, data: Record<string, unknown>): void {
	// 保存できなくてもウィジェットの表示はそのまま（シェルが保存の失敗を知らせる）
	void props.save?.({ ...props.layout, widgetData: { ...props.layout.widgetData, [id]: data } }).catch(() => {});
}
</script>

<style lang="scss" module>
.root {
	flex: none;
	display: grid;
	// 1つ 150px 未満になる細い列では縦に並べる（時計の数字が折り返さないように。実機で確認 2026-11-18）
	grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
	gap: 12px;
	// 既存のウィジェットが使う本体のテーマの色を、統合ホームの色に差し替える（ライト・ダークどちらのテーマでも溶け込む）
	--MI_THEME-panel: var(--hl-panel);
	--MI_THEME-panelHeaderBg: var(--hl-panel);
	--MI_THEME-panelHeaderFg: var(--hl-sub);
	--MI_THEME-panelHeaderDivider: transparent;
	--MI_THEME-panelHighlight: var(--hl-panel2);
	--MI_THEME-panelBorder: var(--hl-line);
	--MI_THEME-bg: var(--hl-bg);
	--MI_THEME-fg: var(--hl-text);
	--MI_THEME-fgTransparentWeak: var(--hl-muted);
	--MI_THEME-divider: var(--hl-line);
	--MI_THEME-accent: var(--hl-accent);
	--MI_THEME-accentedBg: var(--hl-accent-soft);
	--MI_THEME-fgOnAccent: var(--hl-on-accent);
	--MI_THEME-buttonBg: var(--hl-panel2);
	--MI_THEME-buttonHoverBg: var(--hl-line);
	--MI_THEME-inputBorder: var(--hl-line2);
	--MI_THEME-link: var(--hl-accent);
	--MI-radius: 20px;
	color: var(--hl-text);
}

// 1つだけのときは幅いっぱい
.root[data-count='1'] { grid-template-columns: minmax(0, 1fr); }

// 旗鯖fork(2026-11-27 利用者の指摘「拡大率が低いとカラムが縦にすんごく伸びる」): オンライン人数の札（高さ 64px の横長の札）は、
// 広い列で隣に並ぶと同じ行のウィジェット（RSS など）の高さまで枠が伸びて中が空く。札があるときは1列に積む
.root[data-tile] { grid-template-columns: minmax(0, 1fr); }

.slot {
	min-width: 0;
	border: 1px solid var(--hl-line);
	border-radius: 20px;
	overflow: hidden;
	background: var(--hl-panel);

	// ウィジェットの外枠の影・角は統合ホームのカードに合わせる
	> :global(*) { box-shadow: none !important; border-radius: 0 !important; }
}
</style>
