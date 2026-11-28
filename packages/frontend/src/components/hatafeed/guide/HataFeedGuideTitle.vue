<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の題。アプリの名前だけ Righteous にする（利用者の指示）。
-->
<template>
<template v-for="(part, index) in parts" :key="index"><span v-if="part.app" class="hfg-name" lang="en">{{ part.text }}</span><template v-else>{{ part.text }}</template></template>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import '@/components/hatafeed/guide/hatafeed-guide.css';

const props = defineProps<{ text: string }>();
const parts = computed(() => props.text.split(/(HataFeed(?: v3)?|Hatask|Hatady)/u).map((text, index) => ({ text, app: index % 2 === 1 })).filter(part => part.text !== ''));
</script>
