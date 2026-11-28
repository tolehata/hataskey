<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の絵文字の申請（選択 → 名前と分類 → 出典 → 最終確認）。
-->
<template>
<span class="hfg-wz">
	<span class="hfg-wzs"><span v-for="(label, index) in GUIDE_WIZARD_STEPS" :key="label" class="hfg-wzd" :data-step="index" :style="{ '--k': index }"><i>{{ index + 1 }}</i><small>{{ label }}</small></span></span>
	<span class="hfg-wzb">
		<span class="hfg-wzp" data-step="0" :style="{ '--k': 0 }"><span class="hfg-2"><span class="hfg-pick" data-on="true"><HataFeedIcon name="photo" :size="20" :stroke="1.8"/><b>自分の画像</b></span><span class="hfg-pick"><HataFeedIcon name="globe" :size="20" :stroke="1.8"/><b>ほかのサーバー</b></span></span><span class="hfg-drop"><HataFeedGuideEmoji name="yatta" :size="phone ? 52 : 60"/><small>yatta.png</small></span></span>
		<span class="hfg-wzp" data-step="1" :style="{ '--k': 1 }"><HataFeedGuideField label="名前" value=":yatta:"/><HataFeedGuideField label="カテゴリ" value="きもち"/><HataFeedGuideField label="タグ"><i class="hfg-tagx">やった</i><i class="hfg-tagx">うれしい</i></HataFeedGuideField></span>
		<span class="hfg-wzp" data-step="2" :style="{ '--k': 2 }"><HataFeedGuideField label="作者・出典・利用条件" value="自分で描いたもの" tall/><HataFeedGuideSwitch label="このサーバーのみで使用"/><HataFeedGuideSwitch label="センシティブ"/></span>
		<span class="hfg-wzp" data-step="3" :style="{ '--k': 3 }"><span class="hfg-sum"><HataFeedGuideEmoji name="yatta" :size="44"/><span class="hfg-rt"><b>:yatta:</b><small>きもち ・ やった うれしい</small></span></span><HataFeedGuideField label="出典" value="自分で描いたもの"/><HataFeedGuideField label="公開範囲" value="連合あり"/></span>
	</span>
	<span class="hfg-wzf"><span class="hfg-sec">もどる</span><span class="hfg-pri">次へ</span></span>
</span>
</template>

<script setup lang="ts">
import HataFeedGuideEmoji from '@/components/hatafeed/guide/HataFeedGuideEmoji.vue';
import HataFeedGuideField from '@/components/hatafeed/guide/HataFeedGuideField.vue';
import HataFeedGuideSwitch from '@/components/hatafeed/guide/HataFeedGuideSwitch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { GUIDE_WIZARD_STEPS } from '@/utility/hatafeed-guide-samples.js';

withDefaults(defineProps<{ phone?: boolean }>(), { phone: false });
</script>
