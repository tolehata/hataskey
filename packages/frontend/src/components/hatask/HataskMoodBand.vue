<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<div class="band" role="img" :aria-label="description" :title="description">
	<span v-for="(count, index) in dist.counts" :key="index" :style="{ flexGrow: count, backgroundColor: 'var(--mood-' + (index + 1) + ')' }"></span>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { MoodDistribution } from '@/utility/hatask-mood-review.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ dist: Pick<MoodDistribution, 'counts'> }>();
const main = i18n.ts._hata._hatask._main;
const labels = [main.moodLevelHard, main.moodLevelUneasy, main.moodLevelNeutral, main.moodLevelGood, main.moodLevelGreat];
const description = computed(() => props.dist.counts.map((count, i) => labels[i] + ' ' + i18n.tsx._hata._hatask._moodReview.count({ count })).join(' · '));
</script>

<style scoped>
.band { display: flex; min-width: 0; height: 12px; overflow: hidden; border-radius: min(6px, var(--control-radius, 6px)); background: var(--fill-2); }
.band span { flex-basis: 0; }
</style>
