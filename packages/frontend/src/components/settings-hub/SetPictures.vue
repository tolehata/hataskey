<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 小さな絵から 1 つを選ぶ -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<h3 :class="$style.heading">{{ label ?? def.label }}<i v-if="def.caution != null" class="ti ti-alert-triangle" :class="$style.caution" aria-hidden="true" data-set-caution></i></h3>
	<div role="radiogroup" :aria-label="def.label" :class="[$style.options, options.length > 5 && $style.many]" :style="{ '--n': options.length }" @keydown="onKeydown">
		<button
			v-for="(option, i) in options"
			:key="i"
			type="button"
			role="radio"
			class="_button"
			:class="$style.option"
			:aria-checked="i === selected"
			:tabindex="i === tabStop ? 0 : -1"
			:disabled="disabled || locks[i] != null"
			@click="choose(i)"
		>
			<span :class="$style.art" aria-hidden="true"><SetArt v-if="art[String(option.value)]" :art="art[String(option.value)]"/></span>
			<span :class="$style.name"><span>{{ option.label }}</span><small v-if="locks[i] != null" :class="$style.lock" data-set-lock>{{ locks[i] }}</small></span>
		</button>
	</div>
	<small v-if="hint != null" :class="$style.hint" data-set-hint>{{ hint }}</small>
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
	/** 選択肢の下に添える一言 */
	hint?: string;
}>();

const { options, selected, locks, tabStop, disabled, choose, onKeydown } = useSettingRadio(() => props.def);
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

// 体・安全にかかわる注意がある項目の印。注意書きは行の下の枠に出す
.caution {
	margin-left: 5px;
	color: var(--st-warn);
	vertical-align: -1px;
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

@include hub.phone {
	.many {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		row-gap: 14px;
	}
}

.hint {
	display: block;
	margin-top: 10px;
	color: var(--hl-muted);
	font-size: 12px;
	line-height: 1.5;
	text-align: center;
	text-wrap: balance;
}

.option {
	@include hub.option;
}

.art {
	@include hub.art;

	height: 70px;
}

@include hub.hover {
	.option:hover > .art {
		box-shadow: 0 0 0 2px var(--hl-line2);
	}
}

.name {
	@include hub.option-name;
}

.lock {
	@include hub.lock;
}

.option[aria-checked="true"] {
	> .art {
		@include hub.art-on;
	}

	> .name {
		@include hub.option-name-on;
	}
}
</style>
