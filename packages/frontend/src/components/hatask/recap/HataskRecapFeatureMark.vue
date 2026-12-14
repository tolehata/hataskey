<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<span v-if="app" class="rc-ficon mark" aria-hidden="true"><HataAppMark :app="app" cut="var(--hfi-cut)"/></span>
<span v-else-if="icon" class="rc-ficon" aria-hidden="true"><HataFeatureIcon :feature="icon" mode="theme"/></span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import type { HataFeature } from '@/utility/hata-feature-icon.js';
import type { HataskRecapFeatureKey } from '@/utility/hatask-recap.js';

// 機能の絵（モックの featureIcon）。根にコメントを置くとフラグメントになり、場面の動きと親の class が届かないので、説明はここに書く。
// Hatask の機能（todo・cal・mood・meal・garden・recipe）は HataFeatureIcon をテーマの色（mode="theme"）で出す。
// Hatady と HataFeed は、本体のナビの印（HataAppMark。モックの MARKS と同じ形）をタイルに載せる。
// 色は --hfi-*（hatask-recap.scss がテーマの --hl-* から決める）。大きさは置き場所の .rc-ficon の幅で決まる。
const props = defineProps<{
	feature: HataskRecapFeatureKey;
}>();

const app = computed(() => (props.feature === 'hatady' || props.feature === 'hatafeed' ? props.feature : null));
const icon = computed((): HataFeature | null => (props.feature === 'hatady' || props.feature === 'hatafeed' ? null : props.feature));
</script>
