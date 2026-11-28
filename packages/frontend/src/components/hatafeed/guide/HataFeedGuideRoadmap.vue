<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のロードマップの札。
-->
<template>
<span class="hfg-rms"><span v-for="(item, index) in items" :key="item.no" class="hfg-rm" :style="{ '--i': index }"><HataFeedGuidePill :status="item.status"/><b>{{ item.title }}</b><small><i class="hfg-no">{{ item.no }}</i><span><HataFeedIcon name="heart" :size="12" :stroke="2"/>{{ item.hearts }}</span></small></span></span>
</template>

<script setup lang="ts">
import type { HataFeedGuideRoadmapItem } from '@/utility/hatafeed-guide-samples.js';
import HataFeedGuidePill from '@/components/hatafeed/guide/HataFeedGuidePill.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

defineProps<{ items: readonly HataFeedGuideRoadmapItem[] }>();
</script>
