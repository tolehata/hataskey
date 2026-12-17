<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 1 語ずつ足して消す一覧 -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<span :class="$style.heading"><i :class="icon" aria-hidden="true"></i>{{ label ?? def.label }}</span>
	<ul v-if="lines.length > 0" ref="listEl" :class="$style.list" :aria-label="def.label">
		<li v-for="(line, i) in lines" :key="i" :class="[$style.word, i === added && $style.pop]">
			<span :class="$style.text">{{ line }}</span>
			<button
				type="button"
				class="_button"
				:class="$style.remove"
				:aria-label="i18n.tsx._hata._settingsHub._words.remove({ word: line })"
				:title="i18n.ts.delete"
				:disabled="disabled"
				@click="remove(i)"
			><i class="ti ti-x" aria-hidden="true"></i></button>
		</li>
	</ul>
	<div :class="$style.form">
		<input
			ref="inputEl"
			v-model="text"
			type="text"
			:class="$style.input"
			:aria-label="`${def.label}: ${placeholder}`"
			:aria-invalid="error !== ''"
			:aria-describedby="errorId"
			:placeholder="placeholder"
			:disabled="disabled"
			autocapitalize="off"
			autocomplete="off"
			spellcheck="false"
			data-set-main
			@input="error = ''"
			@keydown.enter="onEnter"
		>
		<button type="button" class="_button" :class="$style.add" :aria-label="i18n.ts.add" :title="i18n.ts.add" :disabled="disabled" @click="add">
			<i class="ti ti-plus" aria-hidden="true"></i>
		</button>
	</div>
	<p :id="errorId" role="alert" :class="$style.error">{{ error }}</p>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, ref, useId, useTemplateRef } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { MutedWords } from '@/settings/muted-words.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { settingChangerKey } from '@/settings/change.js';
import { formatMutedWords, parseMutedWord } from '@/settings/muted-words.js';
import { isSame } from '@/settings/same.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
	placeholder: string;
	/** 空白や / を特別に扱わず、字のままの string[] にする */
	plain?: boolean;
}>();

const changer = inject(settingChangerKey)!;
const listEl = useTemplateRef('listEl');
const inputEl = useTemplateRef('inputEl');
const errorId = useId();
const text = ref('');
const error = ref('');
/** 足したばかりの語の番号。これだけ弾ませる */
const added = ref(-1);
/** 足したり消したりした回数 */
let edits = 0;
const words = computed<MutedWords>(() => changer.valueOf(props.def) ?? []);
const lines = computed(() => formatMutedWords(words.value));
const disabled = computed(() => props.def.enabled?.() === false);

async function add(): Promise<void> {
	inputEl.value?.focus();
	const line = text.value.trim();
	if (line === '') return;
	const parsed = props.plain ? { ok: true as const, word: line } : parseMutedWord(line);
	if (!parsed.ok) {
		error.value = `${i18n.ts.regexpError}: ${parsed.reason}`;
		return;
	}
	if (words.value.some(word => isSame(word, parsed.word))) {
		error.value = i18n.ts._hata._settingsHub._words.duplicate;
		return;
	}
	added.value = words.value.length;
	text.value = '';
	error.value = '';
	const edit = ++edits;
	await changer.change(props.def, [...words.value, parsed.word]);
	// 保存できなければ一覧から消えるので、打った字を戻して、直せるようにする
	if (edit === edits && text.value === '' && !words.value.some(word => isSame(word, parsed.word))) text.value = line;
}

async function remove(index: number): Promise<void> {
	added.value = -1;
	edits++;
	void changer.change(props.def, words.value.filter((_, i) => i !== index));
	await nextTick();
	// 押したボタンは消えるので、次の語（無ければ前の語）へ移す
	const buttons = listEl.value?.querySelectorAll('button') ?? [];
	(buttons[Math.min(index, buttons.length - 1)] ?? inputEl.value)?.focus();
}

function onEnter(ev: KeyboardEvent): void {
	// Safari は、変換を決める Enter を、変換が終わったあとに keyCode 229 で届ける
	if (!ev.isComposing && ev.keyCode !== 229) add();
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 12px 12px auto auto;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 11px;
	padding: 14px;
}

.heading {
	display: flex;
	align-items: center;
	gap: 7px;
	min-height: 20px;
	font-size: 13px;
	font-weight: 700;

	> i {
		color: var(--hl-muted);
		font-size: 17px;
	}
}

.root[data-tools] .heading {
	padding-right: 30px;
}

.list {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin: 0;
	padding: 0;
	list-style: none;
}

.word {
	display: flex;
	align-items: center;
	gap: 2px;
	min-width: 0;
	min-height: 40px;
	padding-left: 15px;
	padding-right: 4px;
	border-radius: 20px;
	background: var(--hl-accent-soft);
	font-size: 13px;
	font-weight: 700;
}

.pop {
	@include hub.pop;
}

.text {
	min-width: 0;
	padding-block: 6px;
	overflow-wrap: anywhere;
	word-break: normal;
}

.remove {
	@include hub.control;

	flex: none;
	display: grid;
	place-items: center;
	width: 32px;
	height: 32px;
	border-radius: 50%;
	font-size: 15px;
}

.form {
	display: flex;
	align-items: center;
	min-height: 40px;
	border-radius: 20px;
	background: var(--hl-panel2);
	box-shadow: inset 0 0 0 2px transparent;
	transition: box-shadow .18s;

	&:has(.input:focus) {
		box-shadow: inset 0 0 0 2px var(--hl-accent);
	}

	&:has(.input[aria-invalid="true"]) {
		box-shadow: inset 0 0 0 2px var(--st-error);
	}
}

.input {
	flex: 1;
	box-sizing: border-box;
	min-width: 0;
	height: 40px;
	margin: 0;
	padding: 0 4px 0 16px;
	border: 0;
	outline: none;
	background: none;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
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

.add {
	@include hub.control;

	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 50%;
	font-size: 17px;
}

.error {
	margin: -3px 0 0;
	padding-inline: 16px;
	color: var(--st-error);
	font-size: 12px;
	font-weight: 700;
	overflow-wrap: anywhere;

	&:empty {
		display: none;
	}
}

// 16px より小さいと、iOS は欄に触れたときに画面を拡大する
@include hub.phone {
	.input {
		font-size: 16px;
	}
}
</style>
