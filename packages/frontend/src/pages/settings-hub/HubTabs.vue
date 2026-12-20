<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ページの中の切り替え（SettingPage の tabs）。名前の下に、それぞれの今の状態を出す -->
<template>
<div role="tablist" :aria-label="label" :class="$style.root" @keydown="onKeydown">
	<button
		v-for="{ value, label: name, icon, status } in tabs"
		:id="`${controls}-tab-${value}`"
		:key="value"
		type="button"
		role="tab"
		class="_button"
		:class="$style.tab"
		:aria-selected="value === selected"
		:aria-controls="controls"
		:tabindex="value === selected ? 0 : -1"
		:data-tab="value"
		@click="emit('select', value)"
	>
		<span :class="$style.icon"><i :class="icon" aria-hidden="true"></i></span>
		<span :class="$style.text">
			<b :class="$style.name">{{ name }}</b>
			<span v-if="status != null" :class="$style.status" :data-on="status()?.on">{{ status()?.label }}</span>
		</span>
	</button>
</div>
</template>

<script lang="ts" setup>
import type { SettingTab } from '@/settings/catalog.js';
import '@/components/concrnt/concrnt-icon.css';

const props = defineProps<{
	tabs: readonly SettingTab[];
	label: string;
	selected?: string;
	/** 切り替わる中身の id */
	controls: string;
}>();

const emit = defineEmits<{
	select: [value: string];
}>();

const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

function onKeydown(ev: KeyboardEvent): void {
	const step = STEPS[ev.key];
	if (step == null || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	const buttons = [...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]')];
	const from = buttons.indexOf(ev.target as HTMLButtonElement);
	if (from < 0) return;
	ev.preventDefault();
	const to = (from + step + buttons.length) % buttons.length;
	buttons[to].focus();
	emit('select', props.tabs[to].value);
}
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	display: grid;
	grid-auto-columns: minmax(0, 1fr);
	grid-auto-flow: column;
	gap: 10px;
}

.tab {
	@include hub.card;
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 13px;
	min-width: 0;
	min-height: 76px;
	padding: 12px 16px;
	border-radius: 20px;
	text-align: start;
	transition: background .25s, box-shadow .25s, scale .18s;

	&:active {
		scale: .98;
	}

	&[aria-selected='true'] {
		background: var(--st-soft);
		box-shadow: inset 0 0 0 2px var(--st-color);

		> .icon {
			background: var(--st-color);
			color: var(--hl-on-accent);
		}
	}
}

@include hub.hover {
	.tab:not([aria-selected='true']):hover {
		box-shadow: inset 0 0 0 2px var(--hl-line2);
	}
}

.icon {
	@include hub.icon;

	width: 46px;
	height: 46px;
	border-radius: 15px;
	color: var(--hl-muted);
	font-size: 26px;
	transition: background .25s, color .25s;

	> :global(.concrnt-icon) {
		width: 1em;
		height: 1em;
	}
}

.text {
	display: grid;
	gap: 2px;
	min-width: 0;
}

.name {
	font-size: 15px;
	font-weight: 700;
	line-height: 1.4;
	overflow-wrap: anywhere;
}

.status {
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 1.4em; // 状態が分かるまでも、高さを変えない
	color: var(--hl-sub);
	font-size: 12px;
	font-weight: 600;
	line-height: 1.4;

	&:not(:empty)::before {
		content: '';
		flex: none;
		box-sizing: border-box;
		width: 7px;
		height: 7px;
		border: 1.5px solid var(--hl-muted);
		border-radius: 50%;
	}

	&[data-on='true']::before {
		border-color: var(--st-color);
		background: var(--st-color);
	}
}

@include hub.phone {
	.tab {
		gap: 8px;
		min-height: 66px;
		padding: 10px 9px;
		border-radius: 18px;
	}

	.icon {
		width: 38px;
		height: 38px;
		border-radius: 13px;
		font-size: 22px;
	}

	.name {
		font-size: 13.5px;
	}

	.status {
		font-size: 11.5px;
	}
}

// 横に並べると「コンカレント」が 1 文字だけ折れる幅では、絵を字の上に置く
@container st (width < 356px) {
	.tab {
		flex-direction: column;
		align-items: flex-start;
		padding-inline: 12px;
	}
}
</style>
