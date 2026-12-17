<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 小さな絵から 1 つを選ぶ -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<h3 :class="$style.heading">{{ label ?? def.label }}</h3>
	<div role="radiogroup" :aria-label="def.label" :class="$style.options" :style="{ '--n': options.length }" @keydown="onKeydown">
		<button
			v-for="(option, i) in options"
			:key="i"
			type="button"
			role="radio"
			class="_button"
			:class="$style.option"
			:aria-checked="i === selected"
			:tabindex="i === tabStop ? 0 : -1"
			:disabled="disabled"
			@click="choose(i)"
		>
			<span :class="$style.art" aria-hidden="true"><SetArt v-if="art[String(option.value)]" :art="art[String(option.value)]"/></span>
			<span :class="$style.name">{{ option.label }}</span>
		</button>
	</div>
</SetRowTools>
</template>

<script lang="ts" setup>
import SetArt from './SetArt.vue';
import SetRowTools from './SetRowTools.vue';
import { useSettingRadio } from './use-setting-radio.js';
import type { SettingArt } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';

const props = defineProps<{
	def: SettingDef;
	label?: string;
	/** 選択肢の値ごとの絵 */
	art: Record<string, SettingArt>;
}>();

const { options, selected, tabStop, disabled, choose, onKeydown } = useSettingRadio(() => props.def);
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 12px 12px auto auto;
	padding: 14px;
}

.heading {
	min-height: 20px;
	margin: 0 0 11px;
	font-size: 13px;
	line-height: 1.5;
	font-weight: 700;
}

@include hub.hover {
	.heading {
		padding-right: 34px;
	}
}

.options {
	display: grid;
	grid-template-columns: repeat(var(--n), minmax(0, 1fr));
	gap: 8px;
}

.option {
	@include hub.control;

	display: grid;
	grid-template-columns: minmax(0, 1fr);
	justify-items: center;
	align-content: start;
	gap: 7px;
	min-width: 0;
	border-radius: 14px;
	transition: scale .18s;

	&:active {
		scale: .97;
	}
}

.art {
	display: grid;
	place-items: center;
	width: 100%;
	height: 70px;
	border-radius: 14px;
	background: var(--hl-panel2);
	color: var(--hl-muted);
	transition: background .25s, color .25s, box-shadow .25s;
}

@include hub.hover {
	.option:hover > .art {
		box-shadow: 0 0 0 2px var(--hl-line2);
	}
}

.name {
	// 英語の Following などが 1 文字だけ折れないよう、隣とのすき間（8px）に少しはみ出してよい
	max-width: calc(100% + 6px);
	margin-inline: -3px;
	overflow-wrap: anywhere;
	color: var(--hl-sub);
	font-size: 11.5px;
	line-height: 1.35;
	font-weight: 600;
	text-align: center;
	text-wrap: balance;
}

.option[aria-checked="true"] {
	> .art {
		background: var(--hl-accent-soft);
		box-shadow: 0 0 0 2px var(--hl-accent);
		color: var(--hl-accent);

		> * {
			@include hub.pop;
		}
	}

	> .name {
		// 差し色のままだと読みにくいテーマがあるので、地の字の色を混ぜる
		color: color-mix(in oklab, var(--hl-accent) 70%, var(--hl-text));
		font-weight: 700;
	}
}
</style>
