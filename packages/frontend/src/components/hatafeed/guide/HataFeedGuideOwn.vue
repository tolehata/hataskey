<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の、申請した絵文字の1行。
-->
<template>
<span class="hfg-own" :data-sel="selected || undefined"><HataFeedGuideEmoji :name="emoji.name" :size="30"/><span class="hfg-rt"><b>:{{ emoji.name }}:</b><small><HataFeedGuidePill :status="emoji.status" :line="emoji.status === 'rejected'"/></small></span></span>
</template>

<script setup lang="ts">
import type { HataFeedGuideOwnItem } from '@/utility/hatafeed-guide-samples.js';
import HataFeedGuideEmoji from '@/components/hatafeed/guide/HataFeedGuideEmoji.vue';
import HataFeedGuidePill from '@/components/hatafeed/guide/HataFeedGuidePill.vue';

withDefaults(defineProps<{ emoji: HataFeedGuideOwnItem; selected?: boolean }>(), { selected: false });
</script>
