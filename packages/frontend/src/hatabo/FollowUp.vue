<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<form :class="$style.form" @submit.prevent="submit" @compositionstart="composing = true" @compositionend="composing = false" @focusout="composing = false">
	<div v-if="question.choices?.length" :class="$style.choices">
		<button v-for="(choice, index) in question.choices" :key="index" type="button" class="_button" @click="emit('answer', choice.label, choice.patch)">{{ choice.label }}</button>
	</div>
	<label v-if="question.field">
		<span>{{ copy.fillHere }}</span>
		<textarea v-if="question.inputType === 'textarea'" v-model="text" rows="3" maxlength="3000" @keydown="keydown"></textarea>
		<input v-else v-model="text" :type="question.inputType || 'text'" maxlength="3000" required/>
	</label>
	<p v-if="invalid" role="alert">{{ copy.invalid }}</p>
	<footer>
		<button type="button" class="_button" @click="emit('stop')">{{ i18n.ts.cancel }}</button>
		<button v-if="multiple" type="button" class="_button" @click="emit('skip')">{{ copy.skip }}</button>
		<button v-if="question.field" type="submit" class="_button" :class="$style.submit" :disabled="!String(text).trim()">{{ copy.continue }}</button>
	</footer>
</form>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { copy, patchForAnswer } from './core.js';
import type { Intent, Question } from './types.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ question: Question; multiple: boolean }>();
const emit = defineEmits<{ answer: [text: string, value: Partial<Intent>]; stop: []; skip: [] }>();
const text = ref('');
const invalid = ref(false);
const composing = ref(false);

function keydown(event: KeyboardEvent) {
	if (composing.value || event.isComposing || event.keyCode === 229) return;
	if (event.key === 'Enter' && event.ctrlKey) {
		event.preventDefault();
		submit();
	}
}

function submit() {
	if (composing.value) return;
	const patch = patchForAnswer(props.question, String(text.value));
	invalid.value = !patch;
	if (patch) emit('answer', String(text.value), patch);
}
</script>

<style lang="scss" module>
.form {
	display: grid;
	gap: 12px;
	padding: 14px;
	max-width: 500px;
	margin: 12px 0;
	border: 1px solid var(--hl-line2);
	background: var(--hl-panel);
	border-radius: 18px;
	font-size: 14px;
	label { display: grid; gap: 7px; color: var(--hl-sub); }
	input, textarea { font: inherit; font-size: 16px; color: var(--hl-text); background: var(--hl-bg); min-width: 0; border: 1px solid var(--hl-line); padding: 10px 12px; border-radius: 10px; resize: vertical; }
	input:focus, textarea:focus { outline: 2px solid var(--hl-accent); }
	p { margin: 0; color: var(--MI_THEME-error); }
	footer, .choices { display: flex; gap: 8px; flex-wrap: wrap; }
	footer { justify-content: end; }
	button { padding: 8px 12px; border-radius: 10px; color: var(--hl-text); text-align: start; overflow-wrap: anywhere; &:hover { background: var(--hl-panel2); } }
	.choices button { border: 1px solid var(--hl-line2); }
	.submit, .submit:hover { background: var(--hl-accent-fill); color: var(--hl-on-accent); font-weight: 600; }
}
</style>
