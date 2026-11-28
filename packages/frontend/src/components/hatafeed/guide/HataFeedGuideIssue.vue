<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のイシューの1行。
-->
<template>
<span class="hfg-row" :style="{ '--i': index }" :data-sel="selected || undefined"><HataFeedGuidePill :status="issue.status" :line="issue.status === 'resolved'"/><span class="hfg-rt"><b>{{ issue.title }}</b><small><i class="hfg-no">{{ issue.no }}</i> ・ {{ issue.category }}</small></span><span class="hfg-rs"><HataFeedIcon name="reply" :size="12" :stroke="2"/>{{ issue.comments }}<HataFeedIcon name="heart" :size="12" :stroke="2"/>{{ issue.hearts }}</span></span>
</template>

<script setup lang="ts">
import type { HataFeedGuideIssueItem } from '@/utility/hatafeed-guide-samples.js';
import HataFeedGuidePill from '@/components/hatafeed/guide/HataFeedGuidePill.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

withDefaults(defineProps<{ issue: HataFeedGuideIssueItem; index: number; selected?: boolean }>(), { selected: false });
</script>
