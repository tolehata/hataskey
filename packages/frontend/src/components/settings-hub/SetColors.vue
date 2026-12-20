<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 色の組。それぞれの札の枠が、今の色 -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<div role="group" :aria-label="def.label" :class="$style.colors" :style="{ '--n': icons.length }">
		<label v-for="(icon, i) in icons" :key="i" :class="$style.color" :style="{ '--c': drafts[i] ?? (COLOR.test(value[i]) ? value[i] : undefined) }">
			<input type="color" :value="value[i]" :aria-label="`${def.label}: ${labels[i]}`" :disabled="disabled" @input="onInput(i, $event)" @change="onChange(i, $event)">
			<i :class="icon" aria-hidden="true"></i>
			<span>{{ labels[i] }}</span>
		</label>
	</div>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, ref, watch } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { SettingDef } from '@/settings/types.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	icons: readonly string[];
	labels: readonly string[];
}>();

const COLOR = /^#[0-9a-f]{6}$/i;

const changer = inject(settingChangerKey)!;
/** 保存した値が短いとき（色の数が増えたあとなど）は、欠けた所を初期値で埋める */
const value = computed<readonly string[]>(() => {
	const stored = changer.valueOf(props.def);
	const initial = props.def.store?.initial() as readonly string[] | undefined;
	return props.icons.map((_, i) => stored?.[i] ?? initial?.[i] ?? '#000000');
});
/** 選んでいる途中の色。枠にだけ出す */
const drafts = ref<Record<number, string>>({});
const disabled = computed(() => props.def.enabled?.() === false);

watch(value, () => { drafts.value = {}; });

function onInput(index: number, ev: Event): void {
	const color = (ev.target as HTMLInputElement).value;
	if (COLOR.test(color)) drafts.value = { ...drafts.value, [index]: color };
}

function onChange(index: number, ev: Event): void {
	const color = (ev.target as HTMLInputElement).value;
	drafts.value = {};
	if (COLOR.test(color)) void changer.change(props.def, value.value.map((other, i) => i === index ? color : other));
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: -8px 8px auto auto;
	padding: 12px;
}

.colors {
	display: grid;
	grid-template-columns: repeat(var(--n), minmax(0, 1fr));
	gap: 8px;
}

.color {
	position: relative;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	justify-items: center;
	align-content: center;
	gap: 6px;
	padding: 12px 4px 10px;
	border: 3px solid var(--c, var(--hl-line2));
	border-radius: 14px;
	font-size: 11.5px;
	line-height: 1.35;
	font-weight: 700;
	text-align: center;
	transition: border-color .25s;

	&:has(:focus-visible) {
		outline: 2.5px solid var(--hl-accent);
		outline-offset: 2px;
	}

	&:has(:disabled) {
		opacity: .45;
	}

	> i {
		font-size: 23px;
		line-height: 1;
	}

	> span {
		max-width: 100%;
		overflow-wrap: anywhere;
		text-wrap: balance;
	}

	> input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
}

@include hub.phone {
	.colors {
		grid-template-columns: repeat(min(var(--n), 4), minmax(0, 1fr));
	}
}
</style>
