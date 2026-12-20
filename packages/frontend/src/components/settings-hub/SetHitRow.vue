<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
項目の 1 行。名前・場所・今の値を出し、押すとその項目へ移る。スイッチはその場で切り替えられる。
検索の結果と、最近使用した設定で使う。chip はスマホの形で、横に流す小さな札にする（スイッチと場所は出さない）
-->
<template>
<li :class="[$style.row, { [$style.chip]: chip }]" :style="{ '--st-hue': hit.category.hue }" :data-hit="hit.def.key">
	<button type="button" class="_button" :class="$style.link" data-hit-stop @click="emit('select', hit.def)">
		<span :class="$style.icon"><i :class="hit.page.icon" aria-hidden="true"></i></span>
		<span :class="$style.text">
			<span :id="`${id}-name`" :class="$style.name">{{ hit.def.label }}</span>
			<span :id="`${id}-place`" :class="$style.place">{{ hit.category.label }} › <HubBrandText :text="hit.page.label"/>{{ hit.ui == null ? '' : ` › ${uiName(hit.ui)}` }}</span>
		</span>
		<span v-if="valueName != null" :class="$style.value">{{ valueName }}</span>
	</button>
	<button
		v-if="hit.def.kind === 'switch'"
		type="button"
		role="switch"
		class="_button"
		:class="$style.toggle"
		:aria-checked="changer.valueOf(hit.def) === true"
		:aria-labelledby="`${id}-name ${id}-place`"
		:disabled="!canChangeSetting(hit.def)"
		@click="changer.change(hit.def, changer.valueOf(hit.def) !== true)"
	><span :class="$style.switch"></span></button>
</li>
</template>

<script lang="ts" setup>
import { computed, inject, useId } from 'vue';
import type { SettingHit } from '@/settings/search.js';
import type { SettingDef } from '@/settings/types.js';
import { canChangeSetting, uiName } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import HubBrandText from './HubBrandText.vue';

const props = defineProps<{
	hit: SettingHit;
	/** スマホの形で、横に流す小さな札にする */
	chip?: boolean;
}>();

const emit = defineEmits<{
	/** 項目へ移る */
	select: [def: SettingDef];
}>();

const changer = inject(settingChangerKey)!;
const id = useId();

/** 選択肢から選ぶ項目の、今の値の名前 */
const valueName = computed(() => props.hit.def.options?.find(option => option.value === changer.valueOf(props.hit.def))?.label);
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.row {
	@include hub.category;

	position: relative;
	display: flex;
	align-items: center;
	border-radius: 14px;

	& + &::before {
		content: '';
		position: absolute;
		top: 0;
		right: 8px;
		left: 8px;
		height: 1px;
		background: var(--hl-line);
	}
}

.link {
	@include hub.control;

	flex: 1;
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
	min-height: 60px;
	padding: 8px;
	border-radius: 14px;
	text-align: start;
	transition: background .18s;

	&:focus-visible {
		outline-offset: -3px;
	}
}

@include hub.hover {
	.link:hover {
		background: var(--hl-panel2);
	}
}

.icon {
	@include hub.icon;

	width: 32px;
	height: 32px;
	border-radius: 10px;
	background: var(--st-soft);
	color: var(--st-color);
	font-size: 19px;
}

.text {
	flex: 1;
	display: grid;
	gap: 1px;
	min-width: 0;
}

.name {
	font-size: 13.5px;
	font-weight: 700;
	line-height: 1.4;
	overflow-wrap: anywhere;
}

.place {
	color: var(--hl-muted);
	font-size: 11.5px;
	line-height: 1.45;
}

.value {
	flex: none;
	max-width: 40%;
	color: var(--hl-sub);
	font-size: 12.5px;
	font-weight: 700;
	text-align: end;
	text-wrap: balance;
}

.toggle {
	@include hub.control;

	flex: none;
	display: grid;
	place-items: center;
	width: 56px;
	height: 44px;
	border-radius: 14px;

	&:focus-visible {
		outline-offset: -3px;
	}
}

.switch {
	@include hub.switch;
}

@include hub.phone {
	.chip {
		flex: none;
		border-radius: 16px;
		background: var(--hl-panel);

		& + &::before {
			display: none;
		}

		.link {
			display: grid;
			grid-template-columns: auto auto;
			gap: 0 9px;
			min-height: 54px;
			padding: 0 14px 0 8px;
			border-radius: 16px;
		}

		.icon {
			grid-row: 1 / 3;
			width: 34px;
			height: 34px;
		}

		.text {
			display: contents;
		}

		.name {
			align-self: end;
			max-width: 150px;
			overflow: hidden;
			font-size: 12.5px;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.place,
		.toggle {
			display: none;
		}

		.value {
			align-self: start;
			max-width: 150px;
			font-size: 11.5px;
			text-align: start;
			white-space: nowrap;
		}

		// 値の名前が無い項目は、名前を真ん中に置く
		.link:not(:has(.value)) .name {
			grid-row: 1 / 3;
			align-self: center;
		}
	}
}
</style>
