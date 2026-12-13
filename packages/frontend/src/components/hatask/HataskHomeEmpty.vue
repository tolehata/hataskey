<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask 統合の段階⑥。統合ホームのカードが空のときの表示（キャンバス MergedPC の「空のとき（Nothing）」）。
犬のアイコン（Tabler の dog）を丸い淡い地に置き、その下に「Nothing …」。色は統合ホームの --hl-*。
-->
<template>
<div :class="$style.empty" role="status" data-home-empty>
	<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、犬の記号のかわりに前足を上げるハタキュ -->
	<HataKyuArt name="dogPawUp" spot="empty" size="76px"><span :class="$style.icon" aria-hidden="true" data-home-empty-icon><i class="ti ti-dog"></i></span></HataKyuArt>
	<span :class="$style.label">{{ label }}</span>
</div>
</template>

<script lang="ts" setup>
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';

defineProps<{ label: string }>();
</script>

<style lang="scss" module>
.empty {
	flex: 1;
	min-height: 72px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 6px;
	color: var(--hl-muted);
}

.icon {
	width: 44px;
	height: 44px;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 24px;
}

.label {
	font-family: 'Righteous', sans-serif;
	font-size: 14px;
	letter-spacing: 0.04em;
}
</style>
