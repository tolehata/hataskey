<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- オンとオフの札。small は、1 枚の中に並べる小さな丸いボタン -->
<template>
<div :class="small ? $style.buttons : [$style.tiles, items.length === 1 && $style.one, items.length === 2 && $style.pair]" :style="{ '--k': small ? items.length : columns(items.length) }">
	<SetRowTools v-for="{ def, icon, label } in items" :key="def.key" :def="def" :class="small ? $style.round : $style.tile">
		<button
			type="button"
			role="switch"
			class="_button"
			:class="$style.toggle"
			:aria-checked="isOn(def)"
			:aria-label="def.label"
			:disabled="def.enabled?.() === false"
			@click="toggle(def)"
		>
			<!-- 押したあとだけ、変わるたびに絵を弾ませる。開いたときは動かさない -->
			<span :class="$style.icon"><i :key="String(isOn(def))" :class="[icon, touched.has(def.key) && $style.pop]" aria-hidden="true"></i></span>
			<span :class="$style.name">{{ label ?? def.label }}</span>
			<span v-if="!small" :class="$style.switch"></span>
		</button>
	</SetRowTools>
</div>
</template>

<script lang="ts" setup>
import { inject, reactive } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { SettingDef } from '@/settings/types.js';
import { settingChangerKey } from '@/settings/change.js';

defineProps<{
	/** 出す項目だけ */
	items: readonly { def: SettingDef; icon: string; label?: string }[];
	small?: boolean;
}>();

const changer = inject(settingChangerKey)!;
const touched = reactive(new Set<string>());

/** 1 行の枚数 */
function columns(count: number): number {
	if (count < 6) return count;
	if (count === 6 || count === 9) return 3;
	return count < 9 ? 4 : 5;
}

function isOn(def: SettingDef): boolean {
	return def.store?.get() === true;
}

function toggle(def: SettingDef): Promise<void> {
	touched.add(def.key);
	return changer.change(def, !isOn(def));
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.tiles {
	display: grid;
	grid-template-columns: repeat(var(--k), minmax(0, 1fr));
	gap: 10px;
}

.tile {
	@include hub.card;
}

.toggle {
	@include hub.control;
}

.pop {
	@include hub.pop;
}

.tile .toggle {
	display: grid;
	grid-template: 'icon switch' auto 'name name' 1fr / 1fr auto;
	gap: 12px 6px;
	width: 100%;
	height: 100%;
	min-height: 104px;
	padding: 14px;
	border-radius: 18px;
	text-align: start;
	transition: scale .18s;

	&:active {
		scale: .97;
	}
}

.tile .icon {
	@include hub.icon;

	grid-area: icon;
	color: var(--hl-muted);
	transition: background .28s, color .28s;
}

.tile [aria-checked="true"] > .icon {
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
}

.tile .name {
	@include hub.name;

	grid-area: name;
	align-self: end;
	overflow-wrap: anywhere;
}

@include hub.hover {
	.tile .name {
		padding-right: 26px;
	}
}

.switch {
	grid-area: switch;
	position: relative;
	width: 40px;
	height: 24px;
	border-radius: 12px;
	background: var(--hl-line2);
	transition: background .25s;

	&::after {
		content: '';
		position: absolute;
		top: 3px;
		left: 3px;
		width: 18px;
		height: 18px;
		border-radius: 9px;
		background: #fff;
		box-shadow: 0 1px 2px rgba(0, 0, 0, .22);
		transition: transform .32s hub.$spring, width .18s;
	}
}

.toggle:active > .switch::after {
	width: 22px;
}

.toggle[aria-checked="true"] > .switch {
	background: var(--hl-accent);

	&::after {
		transform: translateX(16px);
	}
}

.toggle[aria-checked="true"]:active > .switch::after {
	transform: translateX(12px);
}

// 1 枚か 2 枚だけの行は、横に並べて低くする
@mixin flat {
	--set-tools-inset: auto 66px 19px auto;

	.toggle {
		grid-template: 'icon name switch' 1fr / auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		min-height: 64px;
	}

	.name {
		align-self: center;
	}

	@include hub.hover {
		.name {
			padding-right: 34px;
		}
	}
}

.one > .tile {
	@include flat;
}

@container st (width >= 500px) {
	.pair > .tile {
		@include flat;
	}
}

@include hub.phone {
	.tiles {
		grid-template-columns: 1fr 1fr;
	}

	// 奇数の最後は 1 行に広げる
	.tiles > :nth-child(odd):last-child {
		grid-column: 1 / -1;
	}
}

.buttons {
	@include hub.card;

	display: grid;
	grid-template-columns: repeat(var(--k), minmax(0, 1fr));
	padding: 16px 10px 12px;
}

.round {
	--set-tools-inset: -8px auto auto calc(50% + 14px);

	.toggle {
		display: grid;
		justify-items: center;
		align-content: start;
		gap: 8px;
		width: 100%;
		border-radius: 14px;
		color: var(--hl-muted);
		font-size: 11.5px;
		line-height: 1.4;
		font-weight: 700;
		text-align: center;

		&:active > .icon {
			scale: .88;
		}
	}

	.icon {
		display: grid;
		place-items: center;
		box-sizing: border-box;
		width: 48px;
		height: 48px;
		border: 1.5px dashed var(--hl-line2);
		border-radius: 50%;
		font-size: 23px;
		line-height: 1;
		transition: background .25s, color .25s, scale .3s hub.$spring;
	}

	.name {
		max-width: 100%;
		overflow-wrap: anywhere;
		text-wrap: balance;
	}

	[aria-checked="true"] {
		color: var(--hl-text);

		> .icon {
			border: 0;
			background: var(--hl-accent-soft);
			color: var(--hl-accent);
		}
	}
}

@include hub.phone {
	.buttons {
		grid-template-columns: repeat(4, minmax(0, 1fr));
		row-gap: 14px;
	}
}
</style>
