<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ページの行。出す項目の無い行は描かず、1 つも残らなければ何も描かない -->
<template>
<div v-if="hasShownRows(rows, anyUi)" :class="$style.rows">
	<template v-for="(row, i) in rows" :key="i">
		<!-- 注意書きは、同じ並びに出す項目があるときだけ（外の v-if）、その項目に添えて出す -->
		<template v-if="row.as === 'caution' || (row.as === 'note' ? noteLines(row.items).length > 0 : hasShownRows([row], anyUi))">
			<SetTiles v-if="row.as === 'tiles'" :items="itemsOf(row.items)" :small="row.small"/>
			<SetLinks v-else-if="row.as === 'links'" :items="itemsOf(row.items)"/>
			<SetPictures v-else-if="row.as === 'pictures' && row.art != null" :def="defOf(row.key)" :label="row.label" :art="row.art" :hint="row.hint"/>
			<SetSegment v-else-if="row.as === 'pictures'" :def="defOf(row.key)" :label="row.label" :fonts="row.fonts"/>
			<template v-else-if="row.as === 'fields'">
				<SetField v-for="{ def, icon, label } in itemsOf(row.items)" :key="def.key" :def="def" :icon="icon" :label="label"/>
			</template>
			<SetSelect v-else-if="row.as === 'select'" :key="row.key" :def="defOf(row.key)" :icon="row.icon" :label="row.label"/>
			<SetWords v-else-if="row.as === 'words'" :key="row.key" :def="defOf(row.key)" :icon="row.icon" :label="row.label" :placeholder="row.placeholder" :plain="row.plain"/>
			<SetChoices v-else-if="row.as === 'choices'" :options="row.options" :items="itemsOf(row.items)"/>
			<SetRange v-else-if="row.as === 'range'" :key="row.key" :def="defOf(row.key)" :label="row.label" :low="row.low" :high="row.high"/>
			<SetChips v-else-if="row.as === 'chips'" :key="row.key" :def="defOf(row.key)" :icon="row.icon" :label="row.label" :icons="row.icons"/>
			<SetOrder v-else-if="row.as === 'order'" :key="row.key" :def="defOf(row.key)" :icon="row.icon" :label="row.label" :max="row.max" :fixed="row.fixed" :items="row.items"/>
			<SetColors v-else-if="row.as === 'colors'" :key="row.key" :def="defOf(row.key)" :icons="row.icons" :labels="row.labels"/>
			<SetUis v-else-if="row.as === 'uis'" :key="row.key" :def="defOf(row.key)" :icon="row.icon" :label="row.label" :single="row.single" :art="row.art" :part="row.part"/>
			<SetWhom v-else-if="row.as === 'whom'" :title="row.title" :items="itemsOf(row.items)"/>
			<SetSound v-else-if="row.as === 'sound'" :key="row.key" :def="defOf(row.key)" :icon="row.icon" :label="row.label" :volumeDef="row.volume == null ? undefined : defOf(row.volume)"/>
			<component :is="row.component" v-else-if="row.as === 'custom'" :key="row.key" :def="defOf(row.key)" :icon="row.icon" :label="row.label"/>
			<SetCaution v-else-if="row.as === 'caution'" :lines="row.lines"/>
			<SetCaution v-else-if="row.as === 'note'" tone="note" :lines="noteLines(row.items)"/>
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
import SetCaution from './SetCaution.vue';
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
import SetSound from './SetSound.vue';
import SetTiles from './SetTiles.vue';
import SetUis from './SetUis.vue';
import SetWhom from './SetWhom.vue';
import SetWords from './SetWords.vue';
import type { SettingRow } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';
import { whenReady } from '@/settings/async-store.js';
import { hasShownRows, isRevealOpen, settingDefs, shownItems } from '@/settings/catalog.js';

const props = defineProps<{
	rows: readonly SettingRow[];
	/** 項目の uis を見ない（SettingGroup の ui の中） */
	anyUi?: boolean;
}>();

// 読み込みを待つ保存先の項目は、読み込むまで押せない形で渡す（whenReady）
function defOf(key: string): SettingDef {
	return whenReady(settingDefs.get(key)!);
}

/** 出ている項目の説明。同じ文は 1 行にまとめ、文が 2 つ以上あるときだけ、どの項目の説明かを名前で示す */
function noteLines(items: readonly { key: string; text: string; label?: string }[]): { label?: string; text: string }[] {
	const lines = new Map<string, string[]>();
	for (const { def, text, label } of shownItems(items, props.anyUi)) lines.set(text, [...lines.get(text) ?? [], label ?? def.label]);
	if (lines.size < 2) return [...lines.keys()].map(text => ({ text }));
	return [...lines].map(([text, labels]) => ({ label: labels.join('・'), text }));
}

function itemsOf<T extends { key: string }>(items: readonly T[]): (T & { def: SettingDef })[] {
	return shownItems(items, props.anyUi).map(item => ({ ...item, def: whenReady(item.def) }));
}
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
