<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のカードの見出し。
-->
<template>
<div class="hfg-sh"><span class="hfg-mark" :data-accent="accent || undefined"><HataFeedIcon :name="icon" :size="14" :stroke="2"/></span><b>{{ label }}</b><slot></slot></div>
</template>

<script setup lang="ts">
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

withDefaults(defineProps<{ icon: HataFeedIconName; label: string; accent?: boolean }>(), { accent: false });
</script>
