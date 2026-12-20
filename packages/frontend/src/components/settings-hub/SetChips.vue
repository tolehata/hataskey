<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- いくつでも選べる札 -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<h3 :class="$style.heading"><i :class="icon" aria-hidden="true"></i>{{ label ?? def.label }}</h3>
	<div role="group" :aria-label="def.label" :class="$style.chips" :style="{ '--n': options.length }">
		<button
			v-for="option in options"
			:key="option.value"
			type="button"
			class="_button"
			:class="$style.chip"
			:aria-pressed="value.includes(option.value)"
			:disabled="disabled || option.lock != null || isLast(option.value)"
			@click="toggle(option.value)"
		>
			<i :class="icons[option.value]" aria-hidden="true"></i>
			<span><span>{{ option.label }}</span><small v-if="option.lock != null" :class="$style.lock" data-set-lock>{{ option.lock }}</small></span>
		</button>
	</div>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import SetRowTools from './SetRowTools.vue';
import { toggled } from './toggled.js';
import type { SettingDef } from '@/settings/types.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
	/** 選択肢の値ごとの絵 */
	icons: Record<string, string>;
	/** 最後の 1 つは外せない */
	keepOne?: boolean;
}>();

const changer = inject(settingChangerKey)!;
const value = computed<readonly string[]>(() => changer.valueOf(props.def) ?? []);
const options = computed(() => (props.def.options ?? []).map(option => ({ value: option.value as string, label: option.label, lock: props.def.locked?.(option.value) })));
const disabled = computed(() => props.def.enabled?.() === false);

function isLast(id: string): boolean {
	return props.keepOne === true && value.value.length === 1 && value.value[0] === id;
}

function toggle(id: string): void {
	if (isLast(id)) return;
	void changer.change(props.def, toggled(value.value, id, options.value.map(option => option.value)));
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 12px 12px auto auto;
	padding: 14px;
}

.heading {
	@include hub.heading;
}

@include hub.hover {
	.heading {
		padding-right: 34px;
	}
}

.chips {
	display: grid;
	grid-template-columns: repeat(min(var(--n), 6), minmax(0, 1fr));
	gap: 8px;
}

.chip {
	@include hub.control;

	display: grid;
	grid-template-columns: minmax(0, 1fr);
	justify-items: center;
	align-content: center;
	gap: 6px;
	min-height: 78px;
	padding: 8px 4px;
	border-radius: 14px;
	background: var(--hl-panel2);
	color: var(--hl-muted);
	font-size: 11.5px;
	line-height: 1.35;
	font-weight: 700;
	text-align: center;
	transition: background .25s, color .25s, scale .18s;

	&:active {
		scale: .95;
	}

	> i {
		font-size: 23px;
		line-height: 1;
	}

	> span {
		max-width: 100%;
		// 語の途中では折らない。auto-phrase が効かない所では、語のまとまりをそのまま残す
		word-break: auto-phrase;
		text-wrap: balance;

		@supports not (word-break: auto-phrase) {
			word-break: keep-all;
		}
	}

	&[aria-pressed="true"] {
		background: var(--hl-accent-soft);
		color: var(--hl-accent);

		> span {
			@include hub.option-name-on;
		}
	}
}

.lock {
	@include hub.lock;
}

@include hub.phone {
	.chips {
		grid-template-columns: repeat(min(var(--n), 3), minmax(0, 1fr));
	}
}
</style>
