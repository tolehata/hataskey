<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の＋メニュー。見出しは本物と同じ「作成」（2026-11-26 利用者の指示で「Create」から置き換え）。
-->
<template>
<span class="hfg-mt" data-ja>作成</span>
<small class="hfg-ml">HataFeed ・ 作成と移動</small>
<span class="hfg-cg"><span v-for="(item, index) in items" :key="item.label" class="hfg-ct" :style="{ '--i': index }"><HataFeedIcon :name="item.icon" :size="18" :stroke="1.8"/><small>{{ item.label }}</small></span></span>
<small class="hfg-ml">他のアプリ</small>
<span class="hfg-oa"><span><HataAppMark app="hatask" :size="18" cut="var(--hl-panel)"/><b lang="en">Hatask</b><HataFeedIcon name="chevronDown" :size="13" :stroke="2"/></span><span><HataAppMark app="hatady" :size="18" cut="var(--hl-panel)"/><b lang="en">Hatady</b><HataFeedIcon name="chevronDown" :size="13" :stroke="2"/></span></span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { guideCreateItems } from '@/utility/hatafeed-guide-samples.js';

const props = defineProps<{ canManage: boolean }>();
const items = computed(() => guideCreateItems(props.canManage));
</script>
