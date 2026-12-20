<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- つまみ。動かしている間は、この中の値だけを変える。保存は、離したときの 1 回 -->
<template>
<SetRowTools :def="def" :class="[$style.root, heading === '' && $style.bare]">
	<h3 v-if="heading !== ''" :class="$style.heading">{{ heading }}</h3>
	<div :class="$style.row">
		<span :class="$style.end" aria-hidden="true"><SetArt :art="low"/></span>
		<input
			ref="inputEl"
			type="range"
			:class="$style.input"
			:min="range.min"
			:max="range.max"
			:step="range.step"
			:value="shown"
			:style="{ '--p': `${(shown - range.min) / (range.max - range.min) * 100}%` }"
			:aria-label="def.label"
			:aria-valuetext="text"
			:disabled="disabled"
			@input="onInput"
			@change="onChange"
			@keydown="onKeydown"
			@keyup="release"
			@pointerup="onPointerup"
			@pointercancel="discard"
			@blur="onBlur"
		>
		<span :class="$style.end" aria-hidden="true"><SetArt :art="high"/></span>
		<span v-if="def.resettable === false" :class="$style.value" aria-hidden="true">{{ text }}</span>
		<button v-else type="button" class="_button" :class="[$style.value, $style.reset]" :aria-label="`${i18n.ts.resetToDefaultValue}: ${def.label}`" :title="i18n.ts.resetToDefaultValue" :disabled="disabled" @click="changer.reset(def)">{{ text }}</button>
	</div>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, ref, useTemplateRef } from 'vue';
import SetArt from './SetArt.vue';
import SetRowTools from './SetRowTools.vue';
import type { SettingArt } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	label?: string;
	low: SettingArt;
	high: SettingArt;
}>();

/** つまみを動かすキー */
const MOVES: ReadonlySet<string> = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

const changer = inject(settingChangerKey)!;
const inputEl = useTemplateRef('inputEl');
const heading = computed(() => props.label ?? props.def.label);
const range = computed(() => props.def.range ?? { min: 0, max: 100, step: 1 });
/** 動かしている間の値。離したら null */
const draft = ref<number | null>(null);
const shown = computed(() => draft.value ?? clamp(changer.valueOf(props.def)));
const text = computed(() => range.value.format?.(shown.value) ?? String(shown.value));
const disabled = computed(() => props.def.enabled?.() === false);
/** 動かすキーを押している。押し続けると change が何度も届くので、離すまで保存しない */
let held = false;

function clamp(value: unknown): number {
	const { min, max } = range.value;
	const number = typeof value === 'number' ? value : Number.NaN;
	return Number.isNaN(number) ? min : Math.min(max, Math.max(min, number));
}

function onInput(ev: Event): void {
	draft.value = clamp(Number.parseFloat((ev.target as HTMLInputElement).value));
}

function commit(): void {
	if (draft.value == null) return;
	const value = draft.value;
	draft.value = null;
	void changer.change(props.def, value);
}

/** 動かした分を捨てて、保存先の値に戻す。遅れて change が来ても保存しないように、つまみの値もその場で戻す */
function discard(): void {
	if (draft.value == null) return;
	draft.value = null;
	if (inputEl.value != null) inputEl.value.value = String(shown.value);
}

function onChange(ev: Event): void {
	onInput(ev);
	if (!held) commit();
}

function onKeydown(ev: KeyboardEvent): void {
	if (MOVES.has(ev.key)) held = true;
}

function release(): void {
	if (!held) return;
	held = false;
	commit();
}

/** 初めと同じ値で離すと、change が来ないことがある。来るときは pointerup の直後なので、それを待ってから捨てる */
function onPointerup(): void {
	window.setTimeout(() => {
		if (!held) discard();
	});
}

function onBlur(): void {
	release();
	discard();
}

onBeforeUnmount(release);
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 12px 12px auto auto;
	padding: 14px 18px;
}

.heading {
	@include hub.heading;

	margin-bottom: 4px;
}

@include hub.hover {
	.heading {
		padding-right: 30px;
	}

	.bare {
		--set-tools-inset: calc(50% - 13px) 14px auto auto;
		padding-right: 52px;
	}
}

.row {
	display: flex;
	align-items: center;
	gap: 14px;
	min-height: 40px;
}

.end {
	flex: none;
	display: grid;
	place-items: center;
	min-width: 24px;
	color: var(--hl-muted);
}

@mixin track {
	height: 8px;
	border-radius: 4px;
	background: linear-gradient(90deg, var(--hl-accent) var(--p), var(--hl-line2) var(--p));
}

@mixin thumb {
	box-sizing: border-box;
	width: 28px;
	height: 28px;
	border: 1px solid var(--hl-line2);
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 1px 4px rgba(0, 0, 0, .2);
	transition: scale .2s hub.$spring;
}

.input {
	@include hub.control;

	appearance: none;
	flex: 1;
	min-width: 0;
	height: 32px;
	margin: 0;
	border-radius: 16px;
	background: none;
	cursor: pointer;
	touch-action: pan-y; // 上をなぞって本文を流せるようにする

	&::-webkit-slider-runnable-track {
		@include track;
	}

	&::-webkit-slider-thumb {
		@include thumb;

		appearance: none;
		margin-top: -10px;
	}

	&:active::-webkit-slider-thumb {
		scale: 1.18;
	}

	&::-moz-range-track {
		@include track;
	}

	&::-moz-range-thumb {
		@include thumb;
	}

	&:active::-moz-range-thumb {
		scale: 1.18;
	}
}

.value {
	flex: none;
	min-width: 44px;
	font-size: 14px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	text-align: end;
}

.reset {
	@include hub.control;

	min-height: 40px;
	border-radius: 10px;
}
</style>
