<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- HataGoes の＋メニューに出す項目と並び。値は HataGoes の設定と同じ appPins。候補は、その人が開けるアプリだけ -->
<template>
<div class="_gaps_m">
	<p :class="$style.note">{{ goes.plusMenuDescription }}</p>
	<SetOrder :def="def" icon="ti ti-plus" :max="HATAGOES_APP_PIN_LIMIT" :items="hatagoesPlusItems"/>
</div>
</template>

<script lang="ts" setup>
import { onMounted } from 'vue';
import SetOrder from '@/components/settings-hub/SetOrder.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { whenReady } from '@/settings/async-store.js';
import { HATAGOES_APP_PIN_LIMIT, hatagoesPlusDef, hatagoesPlusItems, loadHatagoesPins } from '@/settings/defs/hatagoes-pins.js';

const goes = i18n.ts._hata._hatask._goesSettings;
const def = whenReady(hatagoesPlusDef);

onMounted(() => {
	loadHatagoesPins().catch(error => {
		console.error(error);
		os.toast(i18n.ts._hata._settingsHub._notify._load.failed);
	});
});
</script>

<style lang="scss" module>
.note {
	margin: 0;
	color: var(--MI_THEME-fgMuted);
	font-size: 0.85em;
	text-wrap: pretty;
}
</style>
