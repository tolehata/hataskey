<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- UI を選ぶ項目。single なら 1 つだけ -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<h3 :class="$style.heading"><i :class="icon" aria-hidden="true"></i>{{ label ?? def.label }}</h3>
	<SetUiCards :label="def.label" :mode="single ? 'radio' : 'toggle'" :options="options" :selected="selected" :disabled="def.enabled?.() === false" :art="art" :part="part" @select="select"/>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import SetRowTools from './SetRowTools.vue';
import SetUiCards from './SetUiCards.vue';
import { toggled } from './toggled.js';
import type { Component } from 'vue';
import type { SettingDef, UiId } from '@/settings/types.js';
import { allUis, uiName } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
	/** 値は UiId。無ければ UiId[] */
	single?: boolean;
	art?: Component;
	part?: string;
}>();

const changer = inject(settingChangerKey)!;
/** 定義に選択肢が無ければ、すべての UI を並べる */
const options = computed(() => (props.def.options ?? allUis.map(value => ({ value, label: uiName(value) }))).map(({ value, label }) => ({ value: value as UiId, label, lock: props.def.locked?.(value) })));
const selected = computed<readonly UiId[]>(() => {
	const value = changer.valueOf(props.def);
	return props.single ? [value] : value ?? [];
});

function select(ui: UiId): void {
	if (props.def.choose != null) void props.def.choose(ui);
	else void changer.change(props.def, props.single ? ui : toggled(selected.value, ui, options.value.map(option => option.value)));
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 12px 12px auto auto;
	padding: 14px;
}

.heading {
	@include hub.heading;
}

@include hub.hover {
	.heading {
		padding-right: 34px;
	}
}
</style>
