<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- UI を画面の縮図で並べる。SetUis（項目の値）と「設定する UI」の切り替え（HubPage）で使う -->
<template>
<div :role="roles[mode].group" :aria-label="label" :class="$style.cards" @keydown="onKeydown">
	<button
		v-for="(option, i) in options"
		:id="mode === 'tab' && controls != null ? `${controls}-tab-${option.value}` : undefined"
		:key="option.value"
		type="button"
		class="_button"
		:class="[$style.card, selected.includes(option.value) && $style.on]"
		:role="roles[mode].item"
		v-bind="{ [roles[mode].state]: selected.includes(option.value) }"
		:aria-controls="controls"
		:tabindex="mode === 'toggle' || i === tabStop ? 0 : -1"
		:disabled="isOff(option)"
		:data-ui="option.value"
		@click="emit('select', option.value)"
	>
		<span :class="$style.art" aria-hidden="true">
			<component :is="art" v-if="art != null" :ui="option.value" :part="part"/>
			<SetArt v-else :art="{ icon: icons[option.value] }"/>
		</span>
		<span :class="$style.name">
			<span>{{ option.label }}</span>
			<em v-if="option.badge != null" :class="$style.badge">{{ option.badge }}</em>
			<small v-if="option.lock != null" :class="$style.lock" data-set-lock>{{ option.lock }}</small>
		</span>
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import SetArt from './SetArt.vue';
import type { Component } from 'vue';
import type { UiId } from '@/settings/types.js';

/** badge は名前に添える状態、lock は選べない理由 */
type Option = { value: UiId; label: string; badge?: string; lock?: string | null };

const props = defineProps<{
	label: string;
	/** tab は選ぶと中身が替わる、radio は 1 つ、toggle はいくつでも */
	mode: 'tab' | 'radio' | 'toggle';
	options: readonly Option[];
	selected: readonly UiId[];
	disabled?: boolean;
	/** tab で切り替わる中身の id */
	controls?: string;
	/** 縮図。ui（UiId）と part を渡す。無ければアイコン */
	art?: Component;
	part?: string;
}>();

const emit = defineEmits<{
	select: [ui: UiId];
}>();

const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

const roles = {
	tab: { group: 'tablist', item: 'tab', state: 'aria-selected' },
	radio: { group: 'radiogroup', item: 'radio', state: 'aria-checked' },
	toggle: { group: 'group', item: undefined, state: 'aria-pressed' },
} as const;

const icons: Readonly<Record<UiId, string>> = {
	simple: 'ti ti-layout',
	s: 'ti ti-layout-dashboard',
	c: 'ti ti-messages',
	v: 'ti ti-campfire',
	misskey: 'ti ti-layout-list',
};

function isOff(option: Option): boolean {
	return props.disabled || option.lock != null;
}

/** Tab で止まる物。選んでいる物に触れなければ、選べる物の先頭 */
const tabStop = computed(() => {
	const open = props.options.filter(option => !isOff(option));
	return props.options.indexOf(open.find(option => props.selected.includes(option.value)) ?? open[0]);
});

function onKeydown(ev: KeyboardEvent): void {
	const step = STEPS[ev.key];
	if (props.mode === 'toggle' || step == null || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	const buttons = [...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[data-ui]:not(:disabled)')];
	const from = buttons.indexOf(ev.target as HTMLButtonElement);
	if (from < 0) return;
	ev.preventDefault();
	const next = buttons[(from + step + buttons.length) % buttons.length];
	next.focus();
	// 使用する UI を選ぶと確認が出るので、radio は Space か Enter で選ぶ
	if (props.mode === 'tab') emit('select', next.dataset.ui as UiId);
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.cards {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 10px;
}

.card {
	@include hub.option;
}

.art {
	@include hub.art;

	overflow: hidden;
	aspect-ratio: 1280 / 860;
}

@include hub.hover {
	.card:hover > .art {
		box-shadow: 0 0 0 2px var(--hl-line2);
	}
}

.name {
	@include hub.option-name;
}

.on {
	> .art {
		@include hub.art-on;
	}

	> .name {
		@include hub.option-name-on;
	}
}

.badge {
	display: inline-block;
	padding: 1px 7px;
	border-radius: 8px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-size: 10.5px;
	line-height: 1.5;
	font-style: normal;
	font-weight: 700;
	white-space: nowrap;
}

.lock {
	@include hub.lock;
}

@include hub.phone {
	.cards {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
}
</style>
