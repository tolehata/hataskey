<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- SetChoices の 1 行 -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<i :class="[$style.icon, icon]" aria-hidden="true"></i>
	<span :class="$style.name">{{ label ?? def.label }}</span>
	<div role="radiogroup" :aria-label="def.label" :class="$style.options" :style="{ '--n': choices.length, '--i': selected }" @keydown="onKeydown">
		<span v-if="selected >= 0" :class="$style.knob"></span>
		<button
			v-for="(choice, i) in choices"
			:key="i"
			type="button"
			role="radio"
			class="_button"
			:class="$style.option"
			:aria-checked="i === selected"
			:tabindex="i === tabStop ? 0 : -1"
			:disabled="disabled || locks[i] != null"
			@click="choose(i)"
		>
			<i :class="choice.icon" aria-hidden="true"></i><span><span>{{ choice.label }}</span><small v-if="locks[i] != null" :class="$style.lock" data-set-lock>{{ locks[i] }}</small></span>
		</button>
	</div>
</SetRowTools>
</template>

<script lang="ts" setup>
import SetRowTools from './SetRowTools.vue';
import { useSettingRadio } from './use-setting-radio.js';
import type { SettingChoice } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
	options: readonly SettingChoice[];
	map?: Record<string, unknown>;
}>();

const { options: choices, selected, locks, tabStop, disabled, choose, onKeydown } = useSettingRadio(() => props.def, () => props.options.flatMap(({ value, icon }) => {
	if (props.map != null && !Object.hasOwn(props.map, value)) return [];
	const saved = props.map == null ? value : props.map[value];
	const option = props.def.options?.find(o => o.value === saved);
	return option == null ? [] : [{ value: saved, label: option.label, icon }];
}));
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	--set-tools-inset: calc(50% - 13px) 0 auto auto;
	--set-pending-inset: 7px auto auto -7px;
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 56px;
	padding-block: 5px;
}

.icon {
	flex: none;
	color: var(--hl-muted);
	font-size: 20px;
	line-height: 1;
}

.name {
	flex: 1;
	min-width: 0;
	font-size: 13.5px;
	font-weight: 700;
	text-wrap: balance;
}

.options {
	position: relative;
	flex: none;
	display: grid;
	box-sizing: border-box;
	grid-template-columns: repeat(var(--n), 104px);
	padding: 3px;
	border-radius: 23px;
	background: var(--hl-panel2);
}

.knob {
	position: absolute;
	inset: 3px auto 3px 3px;
	width: calc((100% - 6px) / var(--n));
	border-radius: 20px;
	background: var(--hl-accent);
	transform: translateX(calc(var(--i) * 100%));
	transition: transform .38s hub.$ease;
}

.option {
	@include hub.control;

	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 5px;
	min-width: 0;
	min-height: 40px;
	padding: 2px 6px;
	border-radius: 20px;
	color: var(--hl-sub);
	font-size: 12.5px;
	font-weight: 700;
	line-height: 1.25;
	text-wrap: balance;
	transition: color .2s;

	> i {
		flex: none;
		font-size: 16px;
	}

	&[aria-checked="true"] {
		color: var(--hl-on-accent);

		.lock {
			color: inherit;
		}
	}
}

.lock {
	@include hub.lock;
}

// 名前の下に、選択肢を幅いっぱいに置く
@include hub.phone {
	.root {
		--set-tools-inset: 8px 0 auto auto;
		flex-wrap: wrap;
		gap: 8px;
		padding-block: 10px;
	}

	.name {
		flex: 1 0 60%;
	}

	.options {
		width: 100%;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
	}
}
</style>
