<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の「やれること」のタイル。
-->
<template>
<span v-for="(item, index) in items" :key="item.label" class="hfg-can" :style="{ '--i': index }"><span class="hfg-canbg"><HataFeedIcon :name="item.icon" :size="size" :stroke="1.1"/></span><span class="hfg-en" lang="en">{{ item.en }}</span><b>{{ item.label }}</b></span>
</template>

<script setup lang="ts">
import type { HataFeedGuideCanItem } from '@/utility/hatafeed-guide-samples.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

defineProps<{ items: readonly HataFeedGuideCanItem[]; size: number }>();
</script>
