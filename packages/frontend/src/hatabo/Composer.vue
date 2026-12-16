<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.dock">
	<div v-if="editing" :class="$style.context">
		<Pencil :size="15"/><span>{{ copy.editing }}</span>
		<button type="button" class="_button" :aria-label="i18n.ts.cancel" @click="cancelEdit"><X :size="16"/></button>
	</div>
	<div v-if="queued.length" :class="$style.queue">
		<div v-for="(item, index) in queued" :key="index" :class="$style.context">
			<Clock3 :size="14"/><span class="_ellipsis">{{ item.text }}</span>
			<button type="button" class="_button" :aria-label="i18n.ts.cancel" @click="queued.splice(index, 1)"><X :size="15"/></button>
		</div>
	</div>
	<form :class="$style.compose" @submit.prevent="submit">
		<div :class="$style.input">
			<textarea ref="area" v-model="value" maxlength="3000" rows="1" :aria-label="copy.input" :placeholder="waiting ? copy.newInstead : ' '"
				@compositionstart="composing = true" @compositionend="composing = false" @blur="composing = false"
				@keydown="keydown" @input="size"
			></textarea>
			<div v-if="!value && !waiting && !composing" aria-hidden="true" :class="$style.prompt" :data-motion="animated">
				<span v-for="(example, index) in displayed" :key="index" :style="{ '--delay': index * 4 - .5 + 's' }">{{ example }}</span>
			</div>
		</div>
		<div :class="$style.tools">
			<button class="_button" type="button" :class="$style.mode" :disabled="busy || saving" :aria-label="copy.mode + ' ' + copy[mode]" @click="emit('mode')">
				<Sparkles v-if="mode === 'auto'" :size="16"/><SlidersHorizontal v-else :size="16"/>
				{{ mode === 'auto' ? copy.auto : copy.approval }} <ChevronDown :size="13"/>
			</button>
			<button v-if="showExamples" class="_button" type="button" :aria-label="copy.examples" :title="copy.examples" @click="emit('examples')">
				<Lightbulb :size="16"/><span :class="$style.label">{{ copy.examples }}</span>
			</button>
			<button type="button" class="_button" :aria-label="i18n.ts.emoji" :title="i18n.ts.emoji" @click="emoji"><Smile :size="17"/></button>
			<span :class="$style.space"></span>
			<small v-if="!busy || !value" :class="$style.count">{{ 3000 - value.length }}</small>
			<button v-if="!busy || value.trim()" type="submit" class="_button" :class="$style.submit" :disabled="!value.trim() || saving" :aria-label="busy && !interrupt ? copy.queue : i18n.ts.send" :title="busy && !interrupt ? copy.queue : i18n.ts.send">
				<CornerDownLeft v-if="busy && !interrupt" :size="18"/><ArrowUp v-else :size="20" :strokeWidth="2.5"/>
			</button>
			<button v-if="busy" type="button" class="_button" :class="$style.submit" :aria-label="copy.stop" :title="copy.stop" @click="stop"><Square :size="13" fill="currentColor"/></button>
		</div>
	</form>
	<div :class="$style.disclosure">
		<div><strong>{{ copy.notAI }}</strong> {{ copy.limitedScope }}</div>
		<div>{{ copy.warning }}</div>
		<div>{{ reviewers }} <button type="button" class="_button" @click="emit('about')">{{ copy.about }}</button></div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { ArrowUp, ChevronDown, Clock3, CornerDownLeft, Lightbulb, Pencil, SlidersHorizontal, Smile, Sparkles, Square, X } from '@lucide/vue';
import type { Line } from './conversation.js';
import { control, copy } from './core.js';
import { recentCancellation } from './ja/commands.js';
import type { Mode } from './types.js';
import { motion, workspace } from '@/ui/chat/workspace.js';
import { focusEditable } from '@/utility/focus-editable.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

const props = defineProps<{ busy: boolean; waiting: boolean; saving: boolean; mode: Mode; examples: string[]; reviewers: string }>();
const emit = defineEmits<{
	send: [text: string, edit: Line | undefined, accepted: () => void]; stop: []; mode: []; examples: []; about: [];
}>();
const value = ref('');
// 日本語の変換中は v-model が未確定のままでも、入力欄には文字が出る。
const composing = ref(false);
const area = useTemplateRef('area');
const queued = ref<{ text: string; edit?: Line }[]>([]);
const editing = ref<Line | null>(null);
const showExamples = computed(() => workspace.value?.showExamples !== false);
const animated = computed(() => motion.value && showExamples.value);
const displayed = computed(() => !showExamples.value ? [copy.input] : props.examples.slice(0, animated.value ? 6 : 1));
const interrupt = computed(() => control(value.value) || recentCancellation(value.value));
const size = () => {
	const input = area.value;
	if (!input) return;
	input.style.height = 'auto';
	input.style.height = Math.min(158, input.scrollHeight) + 'px';
};

let replacing = false;

async function fill(text: string, edit?: Line) {
	const input = area.value;
	if (!input || composing.value || replacing) return;
	const previous = value.value;
	const original = editing.value;
	if ((previous || original) && (previous !== text || original !== (edit ?? null))) {
		replacing = true;
		try {
			const { canceled } = await os.confirm({ type: 'question', title: copy.replaceInput, text });
			if (canceled || area.value !== input || composing.value || value.value !== previous || editing.value !== original) return;
		} finally {
			replacing = false;
		}
	}
	editing.value = edit ?? null;
	value.value = text;
	await nextTick();
	size();
	area.value?.focus();
	area.value?.setSelectionRange(text.length, text.length);
}

function cancelEdit() {
	editing.value = null;
	value.value = '';
	void nextTick(size);
}

function focus() {
	focusEditable(area.value);
}

function canLeaveInput() {
	return area.value === window.document.activeElement && !value.value && !composing.value && !editing.value;
}

function stop() {
	focus();
	queued.value = [];
	emit('stop');
}

function submit() {
	const text = value.value.trim();
	if (!text || composing.value || props.saving) return;
	if (props.busy && !interrupt.value) {
		queued.value.push({ text, edit: editing.value ?? undefined });
		cancelEdit();
	} else {
		emit('send', text, editing.value ?? undefined, () => {
			if (interrupt.value) queued.value = [];
			cancelEdit();
		});
	}
	focusEditable(area.value);
}

function keydown(event: KeyboardEvent) {
	if (composing.value || event.isComposing || event.keyCode === 229) return;
	if (event.key === 'Enter' && !event.shiftKey && !event.altKey && (!window.matchMedia('(pointer: coarse)').matches || event.ctrlKey || event.metaKey)) {
		event.preventDefault();
		submit();
	}
	if (event.key === 'Escape' && editing.value) cancelEdit();
}

async function emoji(event: MouseEvent) {
	const input = area.value;
	if (!input) return;
	const selected = await os.pickEmoji(event.currentTarget as HTMLElement, { asReactionPicker: false });
	if (!selected || !input.isConnected || input.value.length + selected.length - (input.selectionEnd - input.selectionStart) > 3000) return;
	input.setRangeText(selected, input.selectionStart, input.selectionEnd, 'end');
	value.value = input.value;
	input.focus();
	size();
}

watch(() => [props.busy, props.waiting, props.saving], () => {
	if (props.busy || props.waiting || props.saving || !queued.value.length) return;
	const next = queued.value[0];
	if (next) emit('send', next.text, next.edit, () => queued.value.shift());
}, { flush: 'post' });

defineExpose({ fill, focus, canLeaveInput, stop, clear: () => { cancelEdit(); queued.value = []; } });
</script>

<style lang="scss" module>
.dock { --space-below: max(16px, env(safe-area-inset-bottom)); pointer-events: auto; width: min(648px, 84cqi); margin: 0 auto; padding: 8px 0 var(--space-below); position: relative; flex-shrink: 0; }
.context { display: flex; align-items: center; gap: 8px; padding: 5px 12px; margin-bottom: 4px; font-size: 13px; color: var(--hl-sub); > span { flex: 1; } button { display: grid; place-items: center; width: 27px; height: 27px; } }
.queue { max-height: 88px; overflow: auto; }
.compose {
	background: var(--hl-panel);
	border: 1px solid color-mix(in srgb, var(--hl-text) 14%, var(--hl-panel));
	border-radius: 26px;
	padding: 8px 11px 11px 13px;
	box-shadow: 0 1px 3px #11182709, 0 6px 20px -5px #1118271a, 0 13px 38px -12px #11182714;
	&:focus-within { border-color: color-mix(in srgb, var(--hl-text) 34%, var(--hl-panel)); }
	&:has(textarea:focus-visible) { border-color: color-mix(in srgb, var(--hl-text) 56%, var(--hl-panel)); }
}
.input { min-width: 0; position: relative; }
.input textarea, .prompt > span { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; line-height: 1.55; padding: 10px 6px 6px 8px; }
.input textarea {
	min-height: 47px;
	max-height: min(158px, 26dvh);
	border: none;
	background: transparent;
	color: var(--hl-text);
	resize: none;
	outline: none;
	scrollbar-width: thin;
	&::placeholder { color: var(--hl-sub); }
}
.prompt { position: absolute; inset: 0; overflow: hidden; pointer-events: none; color: var(--hl-sub); user-select: none; }
// DOM の更新から Vue の反映までの間や、入力の自動補完でも重ならないようにする。
.input textarea:not(:placeholder-shown) + .prompt { display: none; }
.prompt > span { position: absolute; inset: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0; &:first-child { opacity: 1; } }
@media (prefers-reduced-motion: no-preference) {
	.prompt[data-motion=true] > span { animation: example 24s cubic-bezier(.32,0,.22,1) infinite both; animation-delay: var(--delay); }
}
@keyframes example {
	0% { opacity: 0; transform: translateY(6px); }
	2.08%, 14.58% { opacity: 1; transform: translateY(0); }
	16.666%, 100% { opacity: 0; transform: translateY(-5px); }
}
.tools { display: flex; align-items: center; gap: 4px; min-height: 40px; font-size: 13px; color: var(--hl-sub); }
.tools button { display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 18px; min-width: 34px; height: 34px; padding-inline: 8px; white-space: nowrap; &:hover { color: var(--hl-text); background: var(--hl-panel2); } }
.tools .mode { background: color-mix(in srgb, var(--hl-text) 5%, transparent); color: var(--hl-text); padding-inline: 11px; }
.tools .submit { min-width: 40px; width: 40px; height: 40px; border-radius: 50%; background: var(--hl-accent-fill); color: var(--hl-on-accent); &:disabled { opacity: 1; color: var(--hl-muted); background: var(--hl-panel2); } }
.tools .submit:not(:disabled):hover { opacity: .86; color: var(--hl-on-accent); background: var(--hl-accent-fill); }
.space { flex: 1; }
.count { font-size: 11px; font-variant-numeric: tabular-nums; margin-right: 6px; }
.disclosure {
	position: relative;
	isolation: isolate;
	&::before {
		content: '';
		position: absolute;
		pointer-events: none;
		z-index: -1;
		inset: -26px calc(50% - 50cqi) calc(-1 * var(--space-below));
		background: linear-gradient(transparent, var(--hl-bg) 24px);
	}
	text-align: center; font-size: 11.5px; color: var(--hl-sub); margin-top: 10px; line-height: 1.6; text-wrap: pretty; strong { color: var(--hl-text); } button { text-decoration: underline; text-underline-offset: 3px; } }
@container (max-width: 635px) { .dock { width: calc(100% - 36px); } }
@container (max-width: 445px) {
	.label { display: none; }
	.dock { --space-below: max(8px, env(safe-area-inset-bottom)); width: calc(100% - 24px); }
	.compose { padding: 4px 8px 7px; border-radius: 23px; }
	.tools { gap: 1px; }
	.count { margin-right: 4px; }
	.disclosure { margin-top: 7px; font-size: 10.5px; }
}
@container (max-width: 340px) { .tools .count { display: none; } .tools .mode { padding-inline: 6px; } }
@media (max-height: 540px) { .disclosure { line-height: 1.4; max-height: 3em; overflow: auto; margin-top: 4px; } }
@media (forced-colors: active) { .compose:focus-within { outline: 2px solid Highlight; } }
</style>
