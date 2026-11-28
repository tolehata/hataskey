<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のアクティビティ・通知の行。
-->
<template>
<span v-for="(item, index) in items" :key="index" class="hfg-act" :style="{ '--i': index }" :data-unread="item.unread || undefined"><span class="hfg-chip"><HataFeedIcon :name="item.icon" :size="13" :stroke="2"/></span><span class="hfg-rt"><span><b>{{ item.who }}</b> {{ item.verb }}</span><small>{{ item.what }}</small></span><small class="hfg-at">{{ item.at }}<i v-if="item.unread"></i></small></span>
</template>

<script setup lang="ts">
import type { HataFeedGuideActivityItem } from '@/utility/hatafeed-guide-samples.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

defineProps<{ items: readonly HataFeedGuideActivityItem[] }>();
</script>
