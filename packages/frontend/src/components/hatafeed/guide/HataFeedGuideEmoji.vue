<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の絵文字（キャンバスの FACES）。実在の絵文字は使わない。
-->
<template>
<svg :width="size" :height="size" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" :fill="GUIDE_EMOJI[name].color"/><g fill="none" stroke="#2B2118" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path v-for="(path, index) in GUIDE_FACES[GUIDE_EMOJI[name].face]" :key="index" :d="path"/></g></svg>
</template>

<script setup lang="ts">
import type { HataFeedGuideEmojiName } from '@/utility/hatafeed-guide-samples.js';
import { GUIDE_EMOJI, GUIDE_FACES } from '@/utility/hatafeed-guide-samples.js';

withDefaults(defineProps<{ name: HataFeedGuideEmojiName; size?: number }>(), { size: 32 });
</script>
