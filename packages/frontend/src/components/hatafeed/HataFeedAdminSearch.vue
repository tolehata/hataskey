<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の管理の画面の検索（キャンバス HataFeedIssueAdmin の searchWrap）。
ボタンだけ置き、押すと左へ伸びる（PC 36px → 190px、スマホ 44px → 220px・.45 秒）。開いているあいだはボタンが × になる。
空のままフォーカスが外れると .12 秒後に閉じる。閉じると言葉も消える。
-->
<template>
<form role="search" :class="$style.box" :data-open="open" :data-phone="phone || undefined" @submit.prevent>
	<input v-if="open" ref="input" v-model="text" type="search" :class="$style.input" :aria-label="label" :placeholder="placeholder" @blur="onBlur" @keydown.esc.stop="close">
	<button type="button" class="hfl-press" :class="$style.button" :aria-label="open ? aSearchCopy.closeSearch : label" :aria-expanded="open" @mousedown.prevent @click="toggle"><HataFeedIcon :name="open ? 'x' : 'search'" :size="phone ? 20 : 18" :stroke="2"/></button>
</form>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const aSearchCopy = i18n.ts._hata._hatafeed._adminSearch;

const props = withDefaults(defineProps<{ modelValue: string; label: string; placeholder?: string; phone?: boolean; delay?: number }>(), { placeholder: '', phone: false, delay: 300 });
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const input = ref<HTMLInputElement>();
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いたときの値だけ。あとの変化は下の watch で受け取る
const text = ref(props.modelValue);
const open = ref(text.value !== '');
let timer: number | undefined;
let closeTimer: number | undefined;

watch(text, value => {
	window.clearTimeout(timer);
	timer = window.setTimeout(() => emit('update:modelValue', value), props.delay);
});
watch(() => props.modelValue, value => { if (value !== text.value) text.value = value; });

function onBlur(): void {
	window.clearTimeout(closeTimer);
	closeTimer = window.setTimeout(() => { if (text.value === '') open.value = false; }, 120);
}

function close(): void {
	window.clearTimeout(timer);
	text.value = '';
	emit('update:modelValue', '');
	open.value = false;
}

async function toggle(): Promise<void> {
	window.clearTimeout(closeTimer);
	if (open.value) { close(); return; }
	open.value = true;
	await nextTick();
	input.value?.focus();
}

onBeforeUnmount(() => { window.clearTimeout(timer); window.clearTimeout(closeTimer); });
</script>

<style module>
.box {
	flex: none;
	box-sizing: border-box;
	width: 36px;
	height: 36px;
	display: flex;
	align-items: center;
	justify-content: flex-end;
	overflow: hidden;
	border: 1px solid transparent;
	border-radius: 999px;
	background: transparent;
	transition: width 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), background-color 0.3s, border-color 0.3s;
}

.box[data-open='true'] { width: 190px; border-color: var(--hl-accent); background: var(--hl-bg); }

.box[data-phone='true'] { width: 44px; height: 44px; }

.box[data-phone='true'][data-open='true'] { width: 220px; }

.input {
	flex: 1;
	min-width: 0;
	height: 32px;
	padding: 0 0 0 12px;
	border: 0;
	outline: none;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
}

.box[data-phone='true'] > .input { height: 40px; padding-left: 14px; font-size: 15px; }

.button {
	flex: none;
	width: 34px;
	height: 34px;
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

.box[data-phone='true'] > .button { width: 42px; height: 42px; }

.button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) .box { transition: none; }

@media (prefers-reduced-motion: reduce) { .box { transition: none; } }
</style>
