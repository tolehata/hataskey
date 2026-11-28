<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の人の絵。
-->
<template>
<span class="hfg-av" :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.46)}px`, background: GUIDE_PEOPLE[name] }">{{ name[0] }}</span>
</template>

<script setup lang="ts">
import type { HataFeedGuidePerson } from '@/utility/hatafeed-guide-samples.js';
import { GUIDE_PEOPLE } from '@/utility/hatafeed-guide-samples.js';

withDefaults(defineProps<{ name: HataFeedGuidePerson; size?: number }>(), { size: 24 });
</script>
