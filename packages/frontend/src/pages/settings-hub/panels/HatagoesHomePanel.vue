<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- HataGoes のホーム（Hatask のホーム）に出すカード・ウィジェットと、ダークの連動。値は HataGoes の設定と同じ homeV4 で、カードの並びはここでは変えない -->
<template>
<div class="_gaps_m">
	<div :class="$style.rearrange">
		<MkButton v-if="canRearrange" rounded primary data-hatagoes-rearrange @click="rearrange"><i class="ti ti-arrows-move" aria-hidden="true"></i> {{ goes.rearrangeScreen }}</MkButton>
		<p :class="$style.note">{{ canRearrange ? copy.rearrangeHint : copy.rearrangeOnPc }}</p>
	</div>
	<FormSection first>
		<template #label>{{ copy.cards }}</template>
		<SetTiles :items="cards" small/>
	</FormSection>
	<SetChips :def="widgets" icon="ti ti-layout-dashboard" :icons="widgetIcons"/>
	<SetTiles :items="[{ def: darkSync, icon: 'ti ti-moon', label: goes.darkSyncLabel }]"/>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted } from 'vue';
import FormSection from '@/components/form/section.vue';
import MkButton from '@/components/MkButton.vue';
import SetChips from '@/components/settings-hub/SetChips.vue';
import SetTiles from '@/components/settings-hub/SetTiles.vue';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { whenReady } from '@/settings/async-store.js';
import { canRearrangeHatagoesHome, hatagoesHomeCardDefs, hatagoesHomeDarkSyncDef, hatagoesHomeWidgetsDef, loadHatagoesHome, openHatagoesHomeEditor } from '@/settings/defs/hatagoes-home.js';
import * as os from '@/os.js';

const goes = i18n.ts._hata._hatask._goesSettings;
const copy = i18n.ts._hata._settingsHub._apps._home;
const router = useRouter();

/** カードごとの絵。並びは HATASK_HOME_CARDS（HataGoes の設定と同じ） */
const CARD_ICONS: Record<string, string> = {
	carousel: 'ti ti-carousel-horizontal',
	quick: 'ti ti-apps',
	calendar: 'ti ti-calendar',
	plan: 'ti ti-list-check',
	focus: 'ti ti-target',
	todo: 'ti ti-checkbox',
	feed: 'ti ti-message-report',
	support: 'ti ti-heart-handshake',
	login: 'ti ti-calendar-check',
	feeling: 'ti ti-mood-happy',
	flowers: 'ti ti-flower',
	meal: 'ti ti-tools-kitchen-2',
	reading: 'ti ti-book',
	notices: 'ti ti-bell',
	timeline: 'ti ti-home',
};
const widgetIcons: Record<string, string> = {
	digitalClock: 'ti ti-clock',
	memo: 'ti ti-note',
	calendar: 'ti ti-calendar',
	onlineUsers: 'ti ti-users',
	rss: 'ti ti-rss',
	trends: 'ti ti-hash',
	photos: 'ti ti-photo',
	birthdayFollowings: 'ti ti-cake',
	instanceInfo: 'ti ti-server',
};

// 読み込むまでは押せない
const cards = hatagoesHomeCardDefs.map(def => ({ def: whenReady(def), icon: CARD_ICONS[def.key.slice('hgHome.'.length)] ?? 'ti ti-square' }));
const widgets = whenReady(hatagoesHomeWidgetsDef);
const darkSync = whenReady(hatagoesHomeDarkSyncDef);
const canRearrange = computed(canRearrangeHatagoesHome);

function rearrange(): void {
	void openHatagoesHomeEditor(router);
}

onMounted(() => {
	loadHatagoesHome().catch(error => {
		console.error(error);
		os.toast(i18n.ts._hata._settingsHub._notify._load.failed);
	});
});
</script>

<style lang="scss" module>
.rearrange {
	display: grid;
	justify-items: center;
	gap: 8px;
	text-align: center;
}

.note {
	margin: 0;
	color: var(--MI_THEME-fgMuted);
	font-size: 0.85em;
	word-break: auto-phrase;
	line-break: strict;
	text-wrap: pretty;
}
</style>
