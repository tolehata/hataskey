<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の絵文字の申請（選択 → 名前と分類 → 出典 → 最終確認）。
-->
<template>
<span class="hfg-wz">
	<span class="hfg-wzs"><span v-for="(label, index) in GUIDE_WIZARD_STEPS" :key="label" class="hfg-wzd" :data-step="index" :style="{ '--k': index }"><i>{{ index + 1 }}</i><small>{{ label }}</small></span></span>
	<span class="hfg-wzb">
		<span class="hfg-wzp" data-step="0" :style="{ '--k': 0 }"><span class="hfg-2"><span class="hfg-pick" data-on="true"><HataFeedIcon name="photo" :size="20" :stroke="1.8"/><b>{{ wizardCopy.ownImage }}</b></span><span class="hfg-pick"><HataFeedIcon name="globe" :size="20" :stroke="1.8"/><b>{{ wizardCopy.otherServer }}</b></span></span><span class="hfg-drop"><HataFeedGuideEmoji name="yatta" :size="phone ? 52 : 60"/><small>yatta.png</small></span></span>
		<span class="hfg-wzp" data-step="1" :style="{ '--k': 1 }"><HataFeedGuideField :label="wizardCopy.name" value=":yatta:"/><HataFeedGuideField :label="wizardCopy.category" :value="wizardCopy.sampleCategory"/><HataFeedGuideField :label="wizardCopy.tags"><i class="hfg-tagx">{{ wizardCopy.sampleTag1 }}</i><i class="hfg-tagx">{{ wizardCopy.sampleTag2 }}</i></HataFeedGuideField></span>
		<span class="hfg-wzp" data-step="2" :style="{ '--k': 2 }"><HataFeedGuideField :label="wizardCopy.authorSourceTerms" :value="wizardCopy.sampleSource" tall/><HataFeedGuideSwitch :label="wizardCopy.useServerOnly"/><HataFeedGuideSwitch :label="wizardCopy.sensitive"/></span>
		<span class="hfg-wzp" data-step="3" :style="{ '--k': 3 }"><span class="hfg-sum"><HataFeedGuideEmoji name="yatta" :size="44"/><span class="hfg-rt"><b>:yatta:</b><small>{{ wizardCopy.sampleMeta }}</small></span></span><HataFeedGuideField :label="wizardCopy.source" :value="wizardCopy.sampleSource"/><HataFeedGuideField :label="wizardCopy.visibility" :value="wizardCopy.sampleFederated"/></span>
	</span>
	<span class="hfg-wzf"><span class="hfg-sec">{{ wizardCopy.back }}</span><span class="hfg-pri">{{ wizardCopy.next }}</span></span>
</span>
</template>

<script setup lang="ts">
import HataFeedGuideEmoji from '@/components/hatafeed/guide/HataFeedGuideEmoji.vue';
import HataFeedGuideField from '@/components/hatafeed/guide/HataFeedGuideField.vue';
import HataFeedGuideSwitch from '@/components/hatafeed/guide/HataFeedGuideSwitch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { GUIDE_WIZARD_STEPS } from '@/utility/hatafeed-guide-samples.js';
import { i18n } from '@/i18n.js';
const wizardCopy = i18n.ts._hata._hatafeed._guideWizard;

withDefaults(defineProps<{ phone?: boolean }>(), { phone: false });
</script>
