<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の進みぐあい（受付 → 解決、申請 → リジェクト）。
-->
<template>
<span class="hfg-steps"><span v-for="(step, index) in steps" :key="step.label" class="hfg-step" :data-state="index < at ? 'done' : index === at ? 'now' : 'next'"><span class="hfg-dot"><HataFeedIcon :name="step.icon" :size="13" :stroke="2"/></span><small>{{ step.label }}</small></span></span>
</template>

<script setup lang="ts">
import type { HataFeedGuideStep } from '@/utility/hatafeed-guide-samples.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

defineProps<{ steps: readonly HataFeedGuideStep[]; at: number }>();
</script>
