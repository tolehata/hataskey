<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ドライブの使用量（メーターと容量）と、日ごとの統計。表示だけ -->
<template>
<div class="_gaps_m">
	<div v-if="usage != null && capacity != null" class="_gaps_m">
		<div :class="$style.meter" role="meter" :aria-valuemin="0" :aria-valuemax="capacity" :aria-valuenow="usage" :aria-label="i18n.ts.usageAmount"><div :class="$style.meterValue" :style="meterStyle"></div></div>
		<FormSplit>
			<MkKeyValue>
				<template #key>{{ i18n.ts.capacity }}</template>
				<template #value>{{ bytes(capacity, 1) }}</template>
			</MkKeyValue>
			<MkKeyValue>
				<template #key>{{ i18n.ts.inUse }}</template>
				<template #value>{{ bytes(usage, 1) }}</template>
			</MkKeyValue>
		</FormSplit>
	</div>
	<MkLoading v-else-if="!failed"/>
	<section class="_gaps_s">
		<h3 :class="$style.heading">{{ i18n.ts.statistics }}</h3>
		<MkChart src="per-user-drive" :args="{ user: $i }" span="day" :limit="7 * 5" :bar="true" :stacked="true" :detailed="false" :aspectRatio="6"/>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import tinycolor from 'tinycolor2';
import { keepPanelTitle } from './panel-router.js';
import FormSplit from '@/components/form/split.vue';
import MkChart from '@/components/MkChart.vue';
import MkKeyValue from '@/components/MkKeyValue.vue';
import bytes from '@/filters/bytes.js';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { driveSummary, loadDriveSummary } from '@/settings/drive-summary.js';

keepPanelTitle();

const $i = ensureSignin();
const failed = ref(false);
const usage = computed(() => driveSummary.value.usage);
const capacity = computed(() => driveSummary.value.capacity);

const meterStyle = computed(() => {
	if (!capacity.value || !usage.value) return {};
	const rate = usage.value / capacity.value;
	return { width: `${rate * 100}%`, background: tinycolor({ h: 180 - rate * 180, s: 0.7, l: 0.5 }).toHslString() };
});

// ページで聞いた値が無ければ（このパネルから開いたとき）、ここで聞く
onMounted(async () => {
	if (usage.value == null) {
		await loadDriveSummary();
		failed.value = usage.value == null;
	}
});
</script>

<style lang="scss" module>
.meter {
	height: 10px;
	border-radius: 999px;
	background: rgba(0, 0, 0, .1);
	overflow: clip;
}

.meterValue {
	height: 100%;
	border-radius: 999px;
}

.heading {
	margin: 0;
	font-size: 13px;
	font-weight: 700;
}
</style>
