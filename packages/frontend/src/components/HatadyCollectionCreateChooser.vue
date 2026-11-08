<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<HyDialog ref="dialog" :title="pageCopy.addMedia" :anchorElement="props.anchorElement" :floating="!!props.anchorElement" centerTitle @close="requestClose" @closed="onClosed">
	<div :class="$style.choices" data-collection-create-grid>
		<button
			v-for="option in choices"
			:key="option.value"
			type="button"
			:class="$style.choice"
			:aria-label="i18n.tsx._hata._hatady._page.addKind({ kind: option.label })"
			:disabled="closing"
			@click="choose(option.value)"
		>
			<i :class="option.icon" aria-hidden="true"></i>
			<span>{{ option.label }}</span>
		</button>
	</div>
</HyDialog>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, useTemplateRef } from 'vue';
import HyDialog from '@/components/HyDialog.vue';
import { i18n } from '@/i18n.js';

type CollectionKind = 'book' | 'movie' | 'game' | 'work';
const props = defineProps<{ anchorElement?: HTMLElement | null }>();
const emit = defineEmits<{ choose: [kind: CollectionKind]; closed: [] }>();
const pageCopy = i18n.ts._hata._hatady._page;
const choices: ReadonlyArray<{ value: CollectionKind; label: string; icon: string }> = [
	{ value: 'book', label: i18n.ts._hata._hatady._home.books, icon: 'ti ti-books' },
	{ value: 'movie', label: pageCopy.movie, icon: 'ti ti-movie' },
	{ value: 'game', label: pageCopy.game, icon: 'ti ti-device-gamepad-2' },
	{ value: 'work', label: pageCopy.work, icon: 'ti ti-briefcase' },
];
const dialog = useTemplateRef('dialog');
const closing = ref(false);
let pendingKind: CollectionKind | null = null;
let finished = false;
let alive = true;

function choose(kind: CollectionKind): void {
	if (closing.value) return;
	pendingKind = kind;
	requestClose();
}

function requestClose(): void {
	if (closing.value) return;
	closing.value = true;
	dialog.value?.close();
}

function onClosed(): void {
	if (finished || !alive) return;
	finished = true;
	if (pendingKind) emit('choose', pendingKind);
	emit('closed');
}

onBeforeUnmount(() => { alive = false; });
</script>

<style lang="scss" module>
.choices[data-collection-create-grid] {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;
}
.choice {
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 12px;
	min-width: 0;
	min-height: 116px;
	padding: 18px 12px;
	border: 1px solid var(--hy-border);
	border-radius: 20px;
	background: var(--hy-surface);
	color: var(--hy-ink);
	font: inherit;
	font-size: 16px;
	font-weight: 600;
	line-height: 1.5;
	text-align: center;
	overflow-wrap: anywhere;
	cursor: pointer;
}
.choice > i {
	display: grid;
	place-items: center;
	flex: none;
	width: 48px;
	height: 48px;
	border-radius: 16px;
	background: var(--hy-soft);
	color: var(--hy-accent);
	font-size: 26px;
}
.choice:hover,
.choice:active {
	border-color: var(--hy-accent);
	background: var(--hy-soft);
}
.choice:focus-visible {
	outline: 3px solid var(--hy-accent);
	outline-offset: 3px;
}
.choice:disabled { cursor: default; }
@container hy-dialog (max-width: 400px) {
	.choice { gap: 10px; min-height: 108px; padding: 14px 10px; font-size: 14px; }
}
</style>
