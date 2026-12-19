<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- HataGoes と Hatask のナビゲーションに出す画面。Hatask の分は PC とスマートフォンで別に並べる（hataskPinsDesktop・hataskPins）。先頭の「今日」は外せない -->
<template>
<div class="_gaps_m">
	<SetOrder :def="hatagoes" icon="ti ti-layout-navbar" :max="HATAGOES_PIN_LIMIT" :items="hatagoesNavItems"/>
	<div :class="$style.device" role="group" :aria-label="copy.device">
		<button
			v-for="choice in devices"
			:key="choice.id"
			type="button"
			class="_button"
			:class="$style.choice"
			:aria-pressed="device === choice.id"
			@click="device = choice.id"
		><i :class="choice.icon" aria-hidden="true"></i>{{ choice.label }}</button>
	</div>
	<SetOrder v-if="device === 'pc'" :key="'pc'" :def="hataskDesktop" icon="ti ti-device-desktop" :max="HATAGOES_HATASK_DESKTOP_PIN_LIMIT" :fixed="HATASK_NAV_FIXED" :items="hataskNavItems"/>
	<SetOrder v-else :key="'phone'" :def="hatask" icon="ti ti-device-mobile" :max="HATAGOES_HATASK_PIN_LIMIT" :fixed="HATASK_NAV_FIXED" :items="hataskNavItems"/>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import SetOrder from '@/components/settings-hub/SetOrder.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { whenReady } from '@/settings/async-store.js';
import { canRearrangeHatagoesHome } from '@/settings/defs/hatagoes-home.js';
import { HATAGOES_HATASK_DESKTOP_PIN_LIMIT, HATAGOES_HATASK_PIN_LIMIT, HATAGOES_PIN_LIMIT, HATASK_NAV_FIXED, hatagoesHataskDesktopPinsDef, hatagoesHataskPinsDef, hatagoesNavDef, hatagoesNavItems, hataskNavItems, loadHatagoesPins } from '@/settings/defs/hatagoes-pins.js';

const copy = i18n.ts._hata._settingsHub._apps._pins;
const hatagoes = whenReady(hatagoesNavDef);
const hatask = whenReady(hatagoesHataskPinsDef);
const hataskDesktop = whenReady(hatagoesHataskDesktopPinsDef);

const devices = [
	{ id: 'pc', label: i18n.ts._hata._settingsHub._apps.pc, icon: 'ti ti-device-desktop' },
	{ id: 'phone', label: i18n.ts.smartphone, icon: 'ti ti-device-mobile' },
] as const;
/** はじめは、いま見ている画面の幅に合う方（HataGoes が PC の並びを使う幅と同じ） */
const device = ref<'pc' | 'phone'>(canRearrangeHatagoesHome() ? 'pc' : 'phone');

onMounted(() => {
	loadHatagoesPins().catch(error => {
		console.error(error);
		os.toast(i18n.ts._hata._settingsHub._notify._load.failed);
	});
});
</script>

<style lang="scss" module>
.device {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 4px;
	padding: 4px;
	border-radius: 999px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
}

.choice {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	padding: 8px 12px;
	border-radius: 999px;
	color: var(--MI_THEME-fgMuted);

	&[aria-pressed="true"] {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-weight: bold;
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
		outline-offset: 2px;
	}
}
</style>
