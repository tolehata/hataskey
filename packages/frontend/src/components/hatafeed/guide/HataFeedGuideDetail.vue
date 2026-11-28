<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のイシューの詳細。
-->
<template>
<HataFeedGuidePill status="planned"/>
<b class="hfg-dt">カレンダーを週で見たい</b>
<span class="hfg-by"><HataFeedGuideAvatar name="こまち" :size="20"/><b>こまち</b><small>5時間前</small></span>
<HataFeedGuideSteps :steps="GUIDE_ISSUE_STEPS" :at="1"/>
<span class="hfg-body">月の表示だけなので、1週間をまとめて見られる表示がほしいです</span>
<span class="hfg-like"><HataFeedIcon name="heart" :size="14" :stroke="2"/>いいね <b class="hfg-cnt"><i>21</i><i>22</i></b></span>
<span class="hfg-cm"><HataFeedGuideAvatar name="あおい" :size="22"/><span class="hfg-rt"><span><b>あおい</b> <i class="hfg-mod">モデレーター</i></span><small>カレンダーの作り直しにあわせて入れます</small></span></span>
</template>

<script setup lang="ts">
import HataFeedGuideAvatar from '@/components/hatafeed/guide/HataFeedGuideAvatar.vue';
import HataFeedGuidePill from '@/components/hatafeed/guide/HataFeedGuidePill.vue';
import HataFeedGuideSteps from '@/components/hatafeed/guide/HataFeedGuideSteps.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { GUIDE_ISSUE_STEPS } from '@/utility/hatafeed-guide-samples.js';
</script>
