<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8): Hatady の新しいデザインのアイコン（キャンバス HatadyPC / HatadyMobile の IC）。色は currentColor。
星（star）だけはボードどおり塗りで描く（fill）。
-->
<template>
<svg :width="size" :height="size" viewBox="0 0 24 24" :fill="fill ? 'currentColor' : 'none'" :stroke="fill ? 'none' : 'currentColor'" :stroke-width="stroke" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path :d="HATADY_ICONS[name]"/></svg>
</template>

<script setup lang="ts">
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import { HATADY_ICONS } from '@/utility/hatady-look-icons.js';

withDefaults(defineProps<{
	name: HatadyIconName;
	size?: number;
	stroke?: number;
	fill?: boolean;
}>(), { size: 20, stroke: 1.9, fill: false });
</script>
