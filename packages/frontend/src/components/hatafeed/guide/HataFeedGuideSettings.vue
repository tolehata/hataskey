<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の設定。テーマの色は、持ち主が数秒ごとに替える。
-->
<template>
<span class="hfg-set">
	<b class="hfg-st1">{{ gSetCopy.theme }}</b>
	<span class="hfg-th"><span class="hfg-sw"></span><span class="hfg-rt"><b>{{ themeName }}</b><small>{{ gSetCopy.hataskTheme }}</small></span><span class="hfg-thl">{{ gSetCopy.hataskSettings }} <HataFeedIcon name="arrowRight" :size="12" :stroke="2"/></span></span>
	<b class="hfg-st1">{{ gSetCopy.project }}</b>
	<span class="hfg-sel"><HataFeedIcon name="flag" :size="13" :stroke="2"/>Hataskey<HataFeedIcon name="chevronDown" :size="13" :stroke="2"/></span>
	<span class="hfg-5"><span v-for="item in GUIDE_PROJECT_ACTIONS" :key="item.label" :data-danger="item.icon === 'trash' || undefined"><HataFeedIcon :name="item.icon" :size="16" :stroke="1.9"/><small>{{ item.label }}</small></span></span>
	<b class="hfg-st1">{{ gSetCopy.tutorial }}</b>
	<span class="hfg-5"><span><HataFeedIcon name="book" :size="16" :stroke="1.9"/><small>{{ gSetCopy.howUse }}</small></span><span><span class="hfg-pin" data-pulse="true"><HataFeedIcon name="sparkles" :size="16" :stroke="1.9"/><small>{{ gSetCopy.whatsNew }}</small></span></span></span>
</span>
</template>

<script setup lang="ts">
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { GUIDE_PROJECT_ACTIONS } from '@/utility/hatafeed-guide-samples.js';
import { i18n } from '@/i18n.js';
const gSetCopy = i18n.ts._hata._hatafeed._guideSettings;

defineProps<{ themeName: string }>();
</script>
