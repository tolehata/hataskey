<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 字の入力欄。離れるか Enter で保存する。ほかのサーバーに送信される項目は「反映」までためるだけなので、打つたびに受け渡す -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<label :class="$style.label">
		<span :class="$style.name"><i :class="icon" aria-hidden="true"></i>{{ label ?? def.label }}</span>
		<span v-if="def.kind === 'area'" :class="$style.area" :data-text="text">
			<textarea
				ref="inputEl"
				rows="1"
				:class="$style.input"
				:value="text"
				:aria-label="def.label"
				:maxlength="def.field?.maxLength"
				:placeholder="def.field?.placeholder"
				:disabled="disabled"
				@input="onInput"
				@compositionend="onCompositionend"
				@blur="onBlur"
			></textarea>
		</span>
		<span v-else :class="$style.box">
			<input
				ref="inputEl"
				:type="def.field?.type ?? 'text'"
				:class="$style.input"
				:value="text"
				:aria-label="def.label"
				:maxlength="def.field?.maxLength"
				:placeholder="def.field?.placeholder"
				:inputmode="isNumber ? 'numeric' : undefined"
				:min="isNumber ? def.range?.min : undefined"
				:max="isNumber ? def.range?.max : undefined"
				:step="isNumber ? def.range?.step : undefined"
				:disabled="disabled"
				@input="onInput"
				@compositionend="onCompositionend"
				@keydown.enter="onEnter"
				@blur="onBlur"
			>
			<span v-if="def.field?.unit != null" :class="$style.unit" aria-hidden="true">{{ def.field.unit }}</span>
		</span>
	</label>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onDeactivated, ref, useTemplateRef } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { SettingDef } from '@/settings/types.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
}>();

const changer = inject(settingChangerKey)!;
const inputEl = useTemplateRef<HTMLInputElement | HTMLTextAreaElement>('inputEl');
/** 打っている途中の、まだ受け渡していない字 */
const draft = ref<string | null>(null);
const text = computed(() => draft.value ?? textOf(changer.valueOf(props.def)));
const disabled = computed(() => props.def.enabled?.() === false);
const isNumber = computed(() => props.def.field?.type === 'number');

function textOf(value: unknown): string {
	return value == null ? '' : String(value);
}

/** 数の欄の字を、範囲と刻みに寄せた数にする。数でなければ null */
function numberOf(value: string): number | null {
	const n = value.trim() === '' ? NaN : Number(value);
	if (!Number.isFinite(n)) return null;
	const range = props.def.range;
	if (range == null) return n;
	const stepped = range.min + Math.round((n - range.min) / range.step) * range.step;
	const digits = (String(range.step).split('.')[1] ?? '').length;
	return Math.min(range.max, Math.max(range.min, Number(stepped.toFixed(digits))));
}

function commitNumber(next: string): void {
	const n = numberOf(next);
	// 数でない・空の字は保存せず、元の値を出す。寄せた値が今と同じでも、欄の字は寄せた値にする
	if (n != null && n !== changer.valueOf(props.def)) void changer.change(props.def, n);
	if (inputEl.value != null) inputEl.value.value = textOf(n ?? changer.valueOf(props.def));
}

function commit(): void {
	const next = draft.value;
	draft.value = null;
	if (next == null) return;
	if (isNumber.value) {
		commitNumber(next);
		return;
	}
	// 保存先によって、空は null のことも '' のこともある。元の字に戻しただけなら、元の値のまま渡す
	const stored = props.def.store?.get();
	void changer.change(props.def, next === textOf(stored) ? stored : next === '' ? null : next);
}

function onInput(ev: Event): void {
	const el = ev.target as HTMLInputElement | HTMLTextAreaElement;
	draft.value = el.value;
	// 打ちかけの日付は、空の字として届く
	if (props.def.federated != null && !isNumber.value && !(ev as InputEvent).isComposing && !el.validity.badInput) commit();
}

function onCompositionend(ev: CompositionEvent): void {
	draft.value = (ev.target as HTMLInputElement | HTMLTextAreaElement).value;
	if (props.def.federated != null) commit();
}

function onEnter(ev: KeyboardEvent): void {
	// Safari は、変換を決める Enter を、変換が終わったあとに keyCode 229 で届ける
	if (!ev.isComposing && ev.keyCode !== 229) finish();
}

function onBlur(): void {
	finish();
}

function finish(): void {
	const el = inputEl.value;
	if (el?.validity.badInput) {
		draft.value = null;
		el.value = text.value;
	} else {
		commit();
	}
}

onDeactivated(finish);
onBeforeUnmount(finish);
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 8px 12px auto auto;
	box-shadow: inset 0 0 0 2px transparent;
	transition: box-shadow .18s;

	&:has(.input:focus) {
		box-shadow: inset 0 0 0 2px var(--hl-accent);
	}
}

.label {
	display: grid;
	align-content: start;
	gap: 2px;
	box-sizing: border-box;
	height: 100%;
	padding: 11px 16px 9px;
	cursor: text;
}

.name {
	display: flex;
	align-items: center;
	gap: 6px;
	color: var(--hl-muted);
	font-size: 11.5px;
	font-weight: 700;

	> i {
		font-size: 15px;
	}
}

.root[data-tools] .name {
	padding-right: 30px;
}

.input {
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	min-height: 28px;
	margin: 0;
	padding: 2px 0;
	border: 0;
	outline: none;
	background: none;
	color: var(--hl-text);
	font: inherit;
	font-size: 15px;
	font-weight: 600;
	line-height: 1.6;
	user-select: text;
	-webkit-user-select: text;

	&::placeholder {
		color: var(--hl-muted);
		opacity: 1;
	}

	&:disabled {
		opacity: .45;
	}
}

.box {
	display: flex;
	align-items: baseline;
	gap: 4px;
	min-width: 0;
}

// 数の欄の上下の矢印は出さない。打つか、範囲の外は端に寄せる
.input[type='number'] {
	appearance: textfield;

	&::-webkit-inner-spin-button,
	&::-webkit-outer-spin-button {
		appearance: none;
		margin: 0;
	}
}

.unit {
	flex: none;
	color: var(--hl-muted);
	font-size: 13px;
	font-weight: 600;
}

// 同じ字を重ねて高さを決め、欄の中でスクロールさせない
.area {
	display: grid;
	min-width: 0;

	&::after {
		content: attr(data-text) ' ';
		visibility: hidden;
		min-width: 0;
		min-height: 72px;
		box-sizing: border-box;
		padding: 2px 0;
		font-size: 15px;
		font-weight: 600;
		line-height: 1.6;
	}

	&::after,
	> .input {
		grid-area: 1 / 1;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		word-break: normal;
	}

	> .input {
		overflow: hidden;
		resize: none;
	}
}

// 16px より小さいと、iOS は欄に触れたときに画面を拡大する
@include hub.phone {
	.input,
	.area::after {
		font-size: 16px;
	}
}
</style>
