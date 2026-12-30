<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<fieldset :class="$style.root">
	<legend :class="$style.legend">{{ copy.mode }}</legend>
	<label v-for="option in options" :key="option.value" :class="$style.option">
		<input v-model="model" type="radio" :name="name" :value="option.value" :class="$style.input">
		<span><i :class="option.icon" aria-hidden="true"></i> {{ option.label }}</span>
	</label>
</fieldset>
</template>

<script lang="ts" setup>
import { useId } from 'vue';
import type { HataTowerMode } from 'misskey-bubble-game';
import { i18n } from '@/i18n.js';

const model = defineModel<HataTowerMode>({ required: true });

const copy = i18n.ts._hata._games._tower;
const name = useId();
const options: { value: HataTowerMode; label: string; icon: string }[] = [
	{ value: 'hatakyu', label: copy.modeHatakyu, icon: 'ti ti-mood-smile' },
	{ value: 'materials', label: copy.modeMaterials, icon: 'ti ti-photo' },
];
</script>

<style module>
.root {
	display: grid;
	grid-template-columns: 1fr 1fr;
	width: 100%;
	max-width: 360px;
	margin: 0 auto;
	padding: 4px;
	border: none;
	border-radius: 999px;
	box-sizing: border-box;
	background: var(--MI_THEME-buttonBg);
}

.legend {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
}

.option {
	position: relative;
	cursor: pointer;

	span {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 0.4em;
		min-height: 40px;
		padding: 0 10px;
		border-radius: 999px;
		font-weight: 700;
		text-align: center;
	}

	input:checked + span {
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-panel);
	}

	input:focus-visible + span {
		outline: 2px solid var(--MI_THEME-focus);
	}
}

.input {
	position: absolute;
	inset: 0;
	margin: 0;
	opacity: 0;
	cursor: pointer;
}
</style>
