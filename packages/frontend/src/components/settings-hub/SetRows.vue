<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ページの行。出す項目の無い行は描かず、1 つも残らなければ何も描かない -->
<template>
<div v-if="hasShownRows(rows)" :class="$style.rows">
	<template v-for="(row, i) in rows" :key="i">
		<template v-if="hasShownRows([row])">
			<SetTiles v-if="row.as === 'tiles'" :items="shownItems(row.items)" :small="row.small"/>
			<SetLinks v-else-if="row.as === 'links'" :items="shownItems(row.items)"/>
			<SetPictures v-else-if="row.as === 'pictures' && row.art != null" :def="settingDefs.get(row.key)!" :label="row.label" :art="row.art"/>
			<SetSegment v-else-if="row.as === 'pictures'" :def="settingDefs.get(row.key)!" :label="row.label"/>
			<SetReveal v-else-if="row.as === 'reveal'" :expanded="settingDefs.get(row.when)?.store?.get() === true">
				<SetRows :rows="row.rows"/>
			</SetReveal>
			<div v-else :class="$style.two">
				<SetRows v-for="(child, j) in row.rows" :key="j" :rows="[child]"/>
			</div>
		</template>
	</template>
</div>
</template>

<script lang="ts" setup>
import SetLinks from './SetLinks.vue';
import SetPictures from './SetPictures.vue';
import SetReveal from './SetReveal.vue';
import SetSegment from './SetSegment.vue';
import SetTiles from './SetTiles.vue';
import type { SettingRow } from '@/settings/catalog.js';
import { hasShownRows, settingDefs, shownItems } from '@/settings/catalog.js';

defineProps<{
	rows: readonly SettingRow[];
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
	align-items: start;
	gap: 10px;
}

@include hub.phone {
	.two {
		grid-auto-flow: row;
	}
}
</style>
