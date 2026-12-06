<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 利用者の指摘・裁定「人数を大きく見せる札にする」): 統合ホームのウィジェット「オンラインユーザー」。
本体のウィジェット（widgets/WidgetOnlineUsers.vue）は横長の帯に小さく「1人がオンライン」と出すだけで、帯の大半が空いていた。
ホームの「〇日ログイン」の札と同じ形（左に丸い絵・大きな数字・後ろに短い文）にする。数え方は本体と同じ（15秒ごとに get-online-users-count）。
-->
<template>
<div :class="$style.root" data-home-online-users>
	<span :class="$style.icon" aria-hidden="true">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0-3-3.85"/></svg>
		<span :class="$style.live"></span>
	</span>
	<span :class="$style.line" role="status" :aria-label="count == null ? onlineCopy.loading : onlineCopyX.count({ count })">
		<span :class="$style.count" data-online-count>{{ count == null ? '–' : number(count) }}</span><span>{{ onlineCopy.suffix }}</span>
	</span>
</div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useInterval } from '@@/js/use-interval.js';
import { misskeyApiGet } from '@/utility/misskey-api.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';
const onlineCopy = i18n.ts._hata._hatask._onlineUsers;
const onlineCopyX = i18n.tsx._hata._hatask._onlineUsers;

const count = ref<number | null>(null);

function tick(): void {
	// 読めなかったときは前の数のまま（次の 15 秒でまた数える）
	misskeyApiGet('get-online-users-count').then(res => { count.value = res.count; }).catch(() => {});
}

useInterval(tick, 1000 * 15, { immediate: true, afterMounted: true });
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 12px 14px;
	color: var(--hl-text);
}

.icon {
	position: relative;
	flex: none;
	width: 40px;
	height: 40px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	color: var(--hl-sub);
}

// いまオンラインの印（緑の点。点滅はしない）
.live {
	position: absolute;
	right: 1px;
	bottom: 1px;
	width: 10px;
	height: 10px;
	border: 2px solid var(--hl-panel);
	border-radius: 999px;
	background: #41b781;
}

.line {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: 2px 6px;
	color: var(--hl-sub);
	font-size: 13px;
}

.count {
	flex: none;
	white-space: nowrap;
	color: var(--hl-text);
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-variant-numeric: tabular-nums;
	font-size: 24px;
	line-height: 1;
}
</style>
