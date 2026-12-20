<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 短い語から 1 つを選ぶ。多いときは、名前の下に折り返して並べる -->
<template>
<SetRowTools :def="def" :class="[$style.root, many && $style.many]">
	<span :class="$style.heading">{{ label ?? def.label }}</span>
	<div role="radiogroup" :aria-label="def.label" :class="$style.options" :style="{ '--n': options.length, '--i': selected }" @keydown="onKeydown">
		<span v-if="selected >= 0 && !many" :class="$style.knob"></span>
		<button
			v-for="(option, i) in options"
			:key="i"
			type="button"
			role="radio"
			class="_button"
			:class="$style.option"
			:style="{ fontFamily: fonts?.[option.value] }"
			:aria-checked="i === selected"
			:tabindex="i === tabStop ? 0 : -1"
			:disabled="disabled || locks[i] != null"
			@click="choose(i)"
		><span>{{ option.label }}</span><small v-if="locks[i] != null" :class="$style.lock" data-set-lock>{{ locks[i] }}</small></button>
	</div>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import SetRowTools from './SetRowTools.vue';
import { useSettingRadio } from './use-setting-radio.js';
import type { SettingDef } from '@/settings/types.js';

const props = defineProps<{
	def: SettingDef;
	label?: string;
	/** 名前を見せる書体。選択肢の値ごと */
	fonts?: Record<string, string>;
}>();

const { options, selected, locks, tabStop, disabled, choose, onKeydown } = useSettingRadio(() => props.def);
const many = computed(() => options.value.length > 5);
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: calc(50% - 13px) 14px auto auto;
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 60px;
	padding: 8px 14px;
}

.heading {
	flex: 1;
	min-width: 0;
	font-size: 13.5px;
	font-weight: 700;
}

.options {
	position: relative;
	flex: none;
	display: grid;
	box-sizing: border-box;
	grid-template-columns: repeat(var(--n), 1fr);
	padding: 3px;
	border-radius: 21px;
	background: var(--hl-panel2);
}

.knob {
	position: absolute;
	inset: 3px auto 3px 3px;
	width: calc((100% - 6px) / var(--n));
	border-radius: 18px;
	background: var(--hl-accent);
	transform: translateX(calc(var(--i) * 100%));
	transition: transform .38s hub.$ease;
}

.option {
	@include hub.control;

	position: relative;
	min-height: 36px;
	padding: 0 14px;
	border-radius: 18px;
	color: var(--hl-sub);
	font-size: 12.5px;
	font-weight: 700;
	text-align: center;
	text-wrap: balance;
	transition: color .2s;

	&[aria-checked="true"] {
		color: var(--hl-on-accent);

		.lock {
			color: inherit;
		}
	}
}

.lock {
	@include hub.lock;
}

@include hub.hover {
	.root {
		padding-right: 52px;
	}
}

// 名前の下に、選択肢を幅いっぱいに置く
@include hub.phone {
	.root {
		--set-tools-inset: 8px 14px auto auto;
		flex-wrap: wrap;
		gap: 8px;
		padding: 12px 14px;
	}

	.heading {
		flex: 1 0 60%;
	}

	.options {
		width: 100%;
	}

	.option {
		padding: 0 10px;
	}
}

.many {
	--set-tools-inset: 8px 14px auto auto;
	flex-wrap: wrap;
	gap: 8px;
	padding: 12px 14px;

	.heading {
		flex: 1 0 60%;
	}

	.options {
		width: 100%;
		grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
		gap: 6px;
		padding: 0;
		background: none;
	}

	.option {
		min-height: 44px;
		padding: 4px 10px;
		background: var(--hl-panel2);
		transition: background .2s, color .2s;

		&[aria-checked="true"] {
			background: var(--hl-accent);
		}
	}
}
</style>
