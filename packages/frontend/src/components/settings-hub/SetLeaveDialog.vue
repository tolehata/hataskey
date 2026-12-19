<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	編集の途中で離れるときの確認。編集中のテーマの縮図と、「編集を続ける」「保存せずに移動」「保存して使用」の 3 つ。
	最初のフォーカスは「編集を続ける」。Esc と外側を押したときも「編集を続ける」。
-->
<template>
<MkModal ref="modal" :preferType="'dialog'" :zPriority="'high'" @click="answer('keep')" @closed="emit('closed')" @esc="answer('keep')">
	<div :class="$style.root" role="alertdialog" aria-modal="true" :aria-labelledby="titleId" :aria-describedby="textId">
		<MkThemePreview :theme="theme" :class="$style.preview"/>
		<h2 :id="titleId" :class="$style.title">{{ title }}</h2>
		<p :id="textId" :class="$style.text">{{ text }}</p>
		<div :class="$style.buttons">
			<button ref="keepEl" type="button" class="_button" :class="$style.secondary" @click="answer('keep')">{{ keepText }}</button>
			<button type="button" class="_button" :class="$style.secondary" @click="answer('discard')">{{ discardText }}</button>
			<button type="button" class="_button" :class="$style.primary" @click="answer('save')">{{ saveText }}</button>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { nextTick, onMounted, useId, useTemplateRef } from 'vue';
import type { Theme } from '@/theme.js';
import MkModal from '@/components/MkModal.vue';
import MkThemePreview from '@/components/MkThemePreview.vue';

export type LeaveAnswer = 'save' | 'discard' | 'keep';

defineProps<{
	title: string;
	text: string;
	theme: Theme;
	saveText: string;
	discardText: string;
	keepText: string;
}>();

const emit = defineEmits<{
	done: [answer: LeaveAnswer];
	closed: [];
}>();

const titleId = useId();
const textId = useId();
const modal = useTemplateRef('modal');
const keepEl = useTemplateRef('keepEl');
let answered = false;

function answer(a: LeaveAnswer): void {
	if (answered) return;
	answered = true;
	emit('done', a);
	modal.value?.close();
}

onMounted(() => {
	void nextTick(() => keepEl.value?.focus());
});
</script>

<style lang="scss" module>
.root {
	// MkModal の中は flex。MkDialog と同じく margin: auto で真ん中に置き、縦に伸ばさない
	position: relative;
	margin: auto;
	box-sizing: border-box;
	width: min(400px, calc(100vw - 32px));
	padding: 24px;
	border-radius: 22px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	text-align: center;
	word-break: auto-phrase;
	line-break: strict;
}

.preview {
	display: block;
	width: 120px;
	height: 76px;
	margin: 0 auto 14px;
	border-radius: 12px;
}

.title {
	margin: 0;
	font-size: 16px;
	font-weight: 700;
	text-wrap: balance;
}

.text {
	margin: 8px 0 0;
	font-size: 13.5px;
	opacity: 0.8;
	text-wrap: pretty;
}

.buttons {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
	margin-top: 20px;
}

.primary,
.secondary {
	min-height: 40px;
	padding: 0 18px;
	border-radius: 20px;
	font-size: 13px;
	font-weight: 700;

	&:focus-visible {
		outline: 2.5px solid var(--MI_THEME-accent);
		outline-offset: 2px;
	}
}

.primary {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
}

.secondary {
	background: var(--MI_THEME-buttonBg);
}
</style>
