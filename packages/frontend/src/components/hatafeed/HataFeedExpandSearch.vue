<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの検索（キャンバス HataFeedPC の searchBoxStyle / hf-grow）。
ボタンだけ置き、押すと伸びる（40px → 280px・.45s）。フォーカスが外れると .12s 後に閉じてボタンに戻る。
言葉が入っているあいだは、絞り込みが隠れないよう閉じない。
-->
<template>
<div ref="root" :class="$style.box" :data-open="expanded">
	<button type="button" :class="$style.button" :aria-label="expanded ? expandCopy.closeSearch : label" :aria-expanded="expanded" @mousedown.prevent @click="toggle"><HataFeedIcon name="search" :size="18" :stroke="2"/></button>
	<input v-if="expanded" ref="input" v-model="text" type="search" :class="$style.input" :aria-label="label" :placeholder="placeholder" @blur="onBlur" @keydown.esc="collapse"/>
</div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const expandCopy = i18n.ts._hata._hatafeed._expandSearch;

const props = withDefaults(defineProps<{
	modelValue: string;
	/** 押したときの名前（読み上げ・開いていないときの名前） */
	label: string;
	placeholder?: string;
	/** 打ち終わってから知らせるまで（ミリ秒） */
	delay?: number;
}>(), { placeholder: '', delay: 300 });
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const root = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いたときの値だけ。あとの変化は下の watch で受け取る
const expanded = ref(!!props.modelValue);
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 同上
const text = ref(props.modelValue);
let timer: number | undefined;
let closeTimer: number | undefined;

watch(text, value => {
	window.clearTimeout(timer);
	timer = window.setTimeout(() => emit('update:modelValue', value), props.delay);
});
watch(() => props.modelValue, value => { if (value !== text.value) text.value = value; });

function onBlur(): void {
	window.clearTimeout(closeTimer);
	if (text.value.trim()) return;
	closeTimer = window.setTimeout(() => { expanded.value = false; }, 120);
}

function collapse(): void {
	text.value = '';
	window.clearTimeout(timer);
	emit('update:modelValue', '');
	expanded.value = false;
}

async function toggle(): Promise<void> {
	window.clearTimeout(closeTimer);
	if (expanded.value) { collapse(); return; }
	expanded.value = true;
	await nextTick();
	input.value?.focus();
}

onBeforeUnmount(() => { window.clearTimeout(timer); window.clearTimeout(closeTimer); });
</script>

<style module>
.box {
	flex: none;
	box-sizing: border-box;
	width: 40px;
	height: 40px;
	display: flex;
	align-items: center;
	overflow: hidden;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: transparent;
	transition: width 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), background-color 0.3s, border-color 0.3s;
}

.box[data-open='true'] { width: 280px; border-color: var(--hl-accent); background: var(--hl-panel2); }

.button {
	flex: none;
	width: 38px;
	height: 38px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	cursor: pointer;
}

.input {
	flex: 1;
	min-width: 0;
	height: 38px;
	padding: 0 14px 0 0;
	border: 0;
	outline: none;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
}

.box:focus-within { border-color: var(--hl-accent); }

:global([data-motion='false']) .box { transition: none; }

@media (prefers-reduced-motion: reduce) { .box { transition: none; } }
</style>
