<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<span class="rc-kicker"><i :class="who === 'server' ? 'ti ti-users' : 'ti ti-user'"></i><span><HataskRecapText :src="src" :values="values"/></span></span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import HataskRecapText from './HataskRecapText.vue';
import type { HataskRecapSceneContext } from './scenes/index.js';
import { i18n } from '@/i18n.js';

// 場面の上の札（「{サーバー名}の 1 年」「{名前}さんの 1 年」）。1 行で、はみ出す分は「…」（hatask-recap.scss の .rc-kicker）。
// 根にコメントを置くとフラグメントになり、場面の動き（querySelector('.rc-kicker')）と親の class が届かないので、説明はここに書く。
const props = defineProps<{
	who: 'server' | 'you';
	ctx: HataskRecapSceneContext;
}>();

const src = computed(() => (props.who === 'server' ? i18n.ts._hata._hatask._recap.serverYear : i18n.ts._hata._hatask._recap.userYear));
const values = computed(() => ({ server: props.ctx.serverName, name: props.ctx.userName }));
</script>
