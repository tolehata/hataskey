<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: HataFeed の新しいデザインのアイコン（キャンバス HataFeedPC の IC）。色は currentColor。
-->
<template>
<svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="name === 'dots' ? Math.max(stroke, 2.6) : stroke" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path :d="HATAFEED_ICONS[name]"/></svg>
</template>

<script setup lang="ts">
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { HATAFEED_ICONS } from '@/utility/hatafeed-icons.js';

withDefaults(defineProps<{
	name: HataFeedIconName;
	size?: number;
	stroke?: number;
}>(), { size: 20, stroke: 1.8 });
</script>
