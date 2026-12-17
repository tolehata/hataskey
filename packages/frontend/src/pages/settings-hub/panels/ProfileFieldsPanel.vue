<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 追加情報の行。変えるたびにためる。空の行は送られないが、書きかけとして残す -->
<template>
<div class="_gaps_m">
	<MkInfo>{{ i18n.ts._profile.metadataDescription }} {{ i18n.ts._profile.verifiedLinkDescription }}</MkInfo>
	<Sortable v-model="rows" class="_gaps_s" itemKey="id" :animation="150" :handle="`.${$style.handle}`">
		<template #item="{ element, index }">
			<div v-panel :class="$style.row" data-field-row>
				<span :class="$style.handle" :title="i18n.ts.rearrange"><i class="ti ti-menu" aria-hidden="true"></i></span>
				<FormSplit :minWidth="200" :class="$style.inputs">
					<MkInput v-maxlength="256" :modelValue="element.name" small :placeholder="i18n.ts._profile.metadataLabel" @update:modelValue="value => edit(index, { name: String(value) })"/>
					<MkInput v-maxlength="1500" :modelValue="element.value" small :placeholder="i18n.ts._profile.metadataContent" @update:modelValue="value => edit(index, { value: String(value) })"/>
				</FormSplit>
				<button type="button" class="_button" :class="$style.remove" :disabled="rows.length <= 1" :aria-label="i18n.ts.delete" :title="i18n.ts.delete" @click="remove(index)">
					<i class="ti ti-x" aria-hidden="true"></i>
				</button>
			</div>
		</template>
	</Sortable>
	<MkButton rounded :disabled="rows.length >= MAX_FIELDS" @click="add"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>
</div>
</template>

<script lang="ts" setup>
import { defineAsyncComponent, inject, ref, watch } from 'vue';
import type { Directive } from 'vue';
import type { AccountField } from '@/settings/defs/account.js';
import FormSplit from '@/components/form/split.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import { i18n } from '@/i18n.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { filledFields } from '@/settings/defs/account.js';
import { isSame } from '@/settings/same.js';
import { genId } from '@/utility/id.js';

type Row = AccountField & { id: string };

const Sortable = defineAsyncComponent(() => import('vuedraggable').then(x => x.default));

/** サーバーの上限 */
const MAX_FIELDS = 16;

/** 字数の上限。MkInput は maxlength を受け取らず、max は字の欄に効かない */
const vMaxlength: Directive<HTMLElement, number> = {
	mounted: (el, { value }) => { el.querySelector('input')!.maxLength = value; },
};

const changer = inject(settingChangerKey)!;
const def = settingDefs.get('profileFields')!;

function rowsOf(fields: readonly AccountField[]): Row[] {
	return (fields.length === 0 ? [{ name: '', value: '' }] : fields).map(({ name, value }) => ({ id: genId(), name, value }));
}

const rows = ref(rowsOf(changer.valueOf(def)));

watch(rows, next => { void changer.change(def, next.map(({ name, value }) => ({ name, value }))); });

// 帯で取り消したときと、ほかの端末で変えたとき
watch(() => changer.valueOf(def) as AccountField[], fields => {
	if (!isSame(filledFields(fields), filledFields(rows.value))) rows.value = rowsOf(fields);
});

function edit(index: number, patch: Partial<AccountField>): void {
	rows.value = rows.value.map((row, i) => i === index ? { ...row, ...patch } : row);
}

function remove(index: number): void {
	rows.value = rows.value.filter((_, i) => i !== index);
}

function add(): void {
	rows.value = [...rows.value, ...rowsOf([])];
}
</script>

<style lang="scss" module>
.row {
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 10px 6px;
	border-radius: 14px;
}

.handle {
	flex: none;
	display: grid;
	place-items: center;
	width: 34px;
	height: 42px;
	color: var(--MI_THEME-fgMuted);
	cursor: grab;
	touch-action: none;
}

.inputs {
	flex: 1;
	min-width: 0;
}

.remove {
	flex: none;
	width: 42px;
	height: 42px;
	border-radius: 21px;
	color: var(--MI_THEME-fgMuted);

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-accent);
	}

	&:disabled {
		opacity: .4;
	}
}
</style>
