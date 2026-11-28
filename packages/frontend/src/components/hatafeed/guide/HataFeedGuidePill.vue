<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の状態の札。
-->
<template>
<span class="hfg-pill" :data-tone="line ? 'line' : undefined"><HataFeedIcon :name="GUIDE_STATUS[status].icon" :size="12" :stroke="2"/>{{ GUIDE_STATUS[status].label }}</span>
</template>

<script setup lang="ts">
import type { HataFeedGuideStatus } from '@/utility/hatafeed-guide-samples.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { GUIDE_STATUS } from '@/utility/hatafeed-guide-samples.js';

withDefaults(defineProps<{ status: HataFeedGuideStatus; line?: boolean }>(), { line: false });
</script>
