<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ページの行。出す項目の無い行は描かず、1 つも残らなければ何も描かない -->
<template>
<div v-if="hasShownRows(rows, anyUi)" :class="$style.rows">
	<template v-for="(row, i) in rows" :key="i">
		<template v-if="hasShownRows([row], anyUi)">
			<SetTiles v-if="row.as === 'tiles'" :items="shownItems(row.items, anyUi)" :small="row.small"/>
			<SetLinks v-else-if="row.as === 'links'" :items="shownItems(row.items, anyUi)"/>
			<SetPictures v-else-if="row.as === 'pictures' && row.art != null" :def="settingDefs.get(row.key)!" :label="row.label" :art="row.art"/>
			<SetSegment v-else-if="row.as === 'pictures'" :def="settingDefs.get(row.key)!" :label="row.label" :fonts="row.fonts"/>
			<template v-else-if="row.as === 'fields'">
				<SetField v-for="{ def, icon, label } in shownItems(row.items, anyUi)" :key="def.key" :def="def" :icon="icon" :label="label"/>
			</template>
			<SetSelect v-else-if="row.as === 'select'" :key="row.key" :def="settingDefs.get(row.key)!" :icon="row.icon" :label="row.label"/>
			<SetWords v-else-if="row.as === 'words'" :key="row.key" :def="settingDefs.get(row.key)!" :icon="row.icon" :label="row.label" :placeholder="row.placeholder" :plain="row.plain"/>
			<SetChoices v-else-if="row.as === 'choices'" :options="row.options" :items="shownItems(row.items, anyUi)"/>
			<SetRange v-else-if="row.as === 'range'" :key="row.key" :def="settingDefs.get(row.key)!" :label="row.label" :low="row.low" :high="row.high"/>
			<SetChips v-else-if="row.as === 'chips'" :key="row.key" :def="settingDefs.get(row.key)!" :icon="row.icon" :label="row.label" :icons="row.icons"/>
			<SetOrder v-else-if="row.as === 'order'" :key="row.key" :def="settingDefs.get(row.key)!" :icon="row.icon" :label="row.label" :max="row.max" :fixed="row.fixed" :items="row.items"/>
			<SetColors v-else-if="row.as === 'colors'" :key="row.key" :def="settingDefs.get(row.key)!" :icons="row.icons" :labels="row.labels"/>
			<SetUis v-else-if="row.as === 'uis'" :key="row.key" :def="settingDefs.get(row.key)!" :icon="row.icon" :label="row.label" :single="row.single" :art="row.art" :part="row.part"/>
			<component :is="row.component" v-else-if="row.as === 'custom'" :key="row.key" :def="settingDefs.get(row.key)!" :icon="row.icon" :label="row.label"/>
			<SetReveal v-else-if="row.as === 'reveal'" :expanded="isRevealOpen(row.when, row.equals)">
				<SetRows :rows="row.rows" :anyUi="anyUi"/>
			</SetReveal>
			<div v-else :class="$style.two">
				<SetRows v-for="(child, j) in row.rows" :key="j" :rows="[child]" :anyUi="anyUi"/>
			</div>
		</template>
	</template>
</div>
</template>

<script lang="ts" setup>
import SetChips from './SetChips.vue';
import SetChoices from './SetChoices.vue';
import SetColors from './SetColors.vue';
import SetField from './SetField.vue';
import SetLinks from './SetLinks.vue';
import SetOrder from './SetOrder.vue';
import SetPictures from './SetPictures.vue';
import SetRange from './SetRange.vue';
import SetReveal from './SetReveal.vue';
import SetSegment from './SetSegment.vue';
import SetSelect from './SetSelect.vue';
import SetTiles from './SetTiles.vue';
import SetUis from './SetUis.vue';
import SetWords from './SetWords.vue';
import type { SettingRow } from '@/settings/catalog.js';
import { hasShownRows, isRevealOpen, settingDefs, shownItems } from '@/settings/catalog.js';

defineProps<{
	rows: readonly SettingRow[];
	/** 項目の uis を見ない（SettingGroup の ui の中） */
	anyUi?: boolean;
}>();
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

// grid だと、閉じた SetReveal が負の余白で間を詰められない
.rows {
	display: flex;
	flex-direction: column;
	gap: 10px;
	min-width: 0;
}

// 片方しか出ないときは、1 つで幅いっぱいに広がる
.two {
	display: grid;
	grid-auto-columns: minmax(0, 1fr);
	grid-auto-flow: column;
	gap: 10px;

	// 複数行の欄は、隣の列の高さまで伸ばす
	> .rows > :has(textarea) {
		flex: 1;
	}
}

@include hub.phone {
	.two {
		grid-auto-flow: row;
	}
}
</style>
