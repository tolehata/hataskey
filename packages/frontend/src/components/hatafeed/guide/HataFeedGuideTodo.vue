<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の「対応が必要」の1件。
-->
<template>
<span class="hfg-todo"><span class="hfg-chip"><HataFeedIcon :name="icon" :size="15" :stroke="2"/></span><span class="hfg-rt"><b>{{ label }}</b><small v-if="sub">{{ sub }}</small></span><span class="hfg-btn"><HataFeedIcon v-if="buttonIcon" :name="buttonIcon" :size="12" :stroke="2"/>{{ button }}</span></span>
</template>

<script setup lang="ts">
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

withDefaults(defineProps<{ icon: HataFeedIconName; label: string; sub?: string; button: string; buttonIcon?: HataFeedIconName | null }>(), { sub: '', buttonIcon: null });
</script>
