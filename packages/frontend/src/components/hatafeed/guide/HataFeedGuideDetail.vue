<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のイシューの詳細。
-->
<template>
<HataFeedGuidePill status="planned"/>
<b class="hfg-dt">{{ gDetailCopy.sampleTitle }}</b>
<span class="hfg-by"><HataFeedGuideAvatar name="こまち" :size="20"/><b>こまち</b><small>{{ gDetailCopy.sampleTime }}</small></span>
<HataFeedGuideSteps :steps="GUIDE_ISSUE_STEPS" :at="1"/>
<span class="hfg-body">{{ gDetailCopy.sampleBody }}</span>
<span class="hfg-like"><HataFeedIcon name="heart" :size="14" :stroke="2"/>{{ gDetailCopy.likes }} <b class="hfg-cnt"><i>21</i><i>22</i></b></span>
<span class="hfg-cm"><HataFeedGuideAvatar name="あおい" :size="22"/><span class="hfg-rt"><span><b>あおい</b> <i class="hfg-mod">{{ gDetailCopy.moderator }}</i></span><small>{{ gDetailCopy.sampleReply }}</small></span></span>
</template>

<script setup lang="ts">
import HataFeedGuideAvatar from '@/components/hatafeed/guide/HataFeedGuideAvatar.vue';
import HataFeedGuidePill from '@/components/hatafeed/guide/HataFeedGuidePill.vue';
import HataFeedGuideSteps from '@/components/hatafeed/guide/HataFeedGuideSteps.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { GUIDE_ISSUE_STEPS } from '@/utility/hatafeed-guide-samples.js';
import { i18n } from '@/i18n.js';
const gDetailCopy = i18n.ts._hata._hatafeed._guideDetail;
</script>
