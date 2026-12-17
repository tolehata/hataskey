<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- Hataskey UI V の画質を、項目ごとに決める。項目と範囲は UI V のメニュー（chrome/VMenu.vue）と同じ -->
<template>
<div class="_gaps_m">
	<p v-if="liveV == null" :class="$style.note">{{ copy._quality.later }}</p>
	<div :class="$style.rows">
		<SetRange :def="defs.pixelRatio" :low="{ icon: 'ti ti-grid-4x4' }" :high="{ icon: 'ti ti-photo' }"/>
		<SetPictures :def="defs.sea" :art="{ 0: { icon: 'ti ti-circle-off' }, 1: { icon: 'ti ti-ripple' }, 2: { icon: 'ti ti-sparkles' } }"/>
		<SetPictures :def="defs.sunShadow" :art="{ 512: { icon: 'ti ti-layout-grid' }, 1024: { icon: 'ti ti-grid-3x3' }, 2048: { icon: 'ti ti-grid-4x4' } }"/>
		<SetTiles :items="switches"/>
		<SetRange v-for="{ def: amount } in amounts" :key="amount.key" :def="amount" :low="{ icon: 'ti ti-circle-dotted' }" :high="{ icon: 'ti ti-sparkles' }"/>
		<SetPictures :def="defs.fpsCap" :art="{ 30: { icon: 'ti ti-feather' }, 60: { icon: 'ti ti-wind' }, 0: { icon: 'ti ti-infinity' } }"/>
	</div>
	<div class="_buttonsCenter">
		<MkButton rounded :disabled="changer.valueOf(def) == null" data-quality-reset @click="changer.reset(def)"><i class="ti ti-refresh"></i> {{ menu.reset }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { inject } from 'vue';
import type { SettingDef } from '@/settings/types.js';
import type { VQualityValues, VSavedQuality } from '@/ui/virtual/world-types.js';
import MkButton from '@/components/MkButton.vue';
import SetPictures from '@/components/settings-hub/SetPictures.vue';
import SetRange from '@/components/settings-hub/SetRange.vue';
import SetTiles from '@/components/settings-hub/SetTiles.vue';
import { i18n } from '@/i18n.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { setting } from '@/settings/defs/define.js';
import { percent } from '@/settings/defs/ui-each.js';
import { currentVQuality, vSavedQuality } from '@/settings/v-store.js';
import { liveV } from '@/ui/virtual/data/live.js';
import { customize } from '@/ui/virtual/logic/quality.js';

type Item = keyof VQualityValues;

const copy = i18n.ts._hata._settingsHub._ui;
const menu = i18n.ts._hata._uiV.menu;
const changer = inject(settingChangerKey)!;
const def = settingDefs.get('vDetail')!;

/** 画質の 1 つの項目。変えると、残りの項目は今の値のまま、全体が「項目ごとに決めた画質」になる */
function itemDef<T extends number | boolean>(item: Item, label: string, rest: Pick<SettingDef<T>, 'kind' | 'options' | 'range'>): SettingDef {
	const get = () => {
		const { q } = currentVQuality();
		// 量は、項目ごとに決めるまで 1 つの値（particles）を使う
		return (q[item] ?? q.particles) as T;
	};
	return setting<any>({
		key: `vDetail.${item}`, page: def.page, label, resettable: false, ...rest,
		store: {
			get,
			set: value => vSavedQuality.set(customize(currentVQuality(), item, value) as VSavedQuality),
			reset: async () => {},
			initial: get,
			snapshot: () => vSavedQuality.snapshot(),
			showSaved: () => vSavedQuality.showSaved?.(),
			prefKeys: [],
		},
	});
}

const defs = {
	pixelRatio: itemDef<number>('pixelRatio', menu.resolution, { kind: 'range', range: { min: .5, max: 1, step: .05, format: percent } }),
	sea: itemDef<number>('sea', menu.sea, { kind: 'segment', options: [{ value: 0, label: menu.seaNone }, { value: 1, label: menu.seaSimple }, { value: 2, label: menu.seaFine }] }),
	sunShadow: itemDef<number>('sunShadow', menu.sunShadow, { kind: 'segment', options: [{ value: 512, label: menu.tierLow }, { value: 1024, label: menu.tierMedium }, { value: 2048, label: menu.tierHigh }] }),
	fpsCap: itemDef<number>('fpsCap', menu.fpsCap, { kind: 'segment', options: [{ value: 30, label: '30 fps' }, { value: 60, label: '60 fps' }, { value: 0, label: menu.fpsUnlimited }] }),
};

const switches = ([
	['bloom', 'ti ti-sun-high'],
	['lensFlare', 'ti ti-aperture'],
	['dof', 'ti ti-focus-2'],
	['shadows', 'ti ti-shadow'],
	['plantSway', 'ti ti-plant'],
	['glassBlur', 'ti ti-blur'],
] as const).map(([item, icon]) => ({ def: itemDef<boolean>(item, menu[item], { kind: 'switch' }), icon }));

const amounts = (['particlesWeather', 'particlesFire', 'particlesPlants', 'particlesMotes'] as const).map(item => ({
	def: itemDef<number>(item, menu[item], { kind: 'range', range: { min: .2, max: 1, step: .05, format: percent } }),
}));
</script>

<style lang="scss" module>
.note {
	margin: 0;
	color: var(--MI_THEME-fgMuted);
	font-size: 13px;
	line-height: 1.6;
}

.rows {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 10px;
}
</style>
