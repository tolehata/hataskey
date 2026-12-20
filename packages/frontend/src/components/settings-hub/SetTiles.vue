<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- オンとオフの札。small は、1 枚の中に並べる小さな丸いボタン -->
<template>
<div :class="small ? $style.buttons : [$style.tiles, items.length === 1 && $style.one, items.length === 2 && $style.pair]" :style="{ '--k': small ? items.length : columns(items.length), '--k-narrow': Math.min(columns(items.length), 3) }">
	<SetRowTools v-for="{ def, icon, label } in items" :key="def.key" :def="def" :class="small ? $style.round : $style.tile">
		<button
			type="button"
			role="switch"
			class="_button"
			:class="$style.toggle"
			:aria-checked="isOn(def)"
			:aria-label="def.label"
			:aria-describedby="reasonOf(def) != null ? `${id}-${def.key}` : undefined"
			:disabled="def.enabled?.() === false"
			@click="toggle(def)"
		>
			<!-- 押したあとだけ、変わるたびに絵を弾ませる。開いたときは動かさない -->
			<span :class="$style.icon"><i :key="String(isOn(def))" :class="[icon, touched.has(def.key) && $style.pop]" aria-hidden="true"></i></span>
			<span :class="$style.name"><span>{{ label ?? def.label }}<i v-if="def.caution != null" class="ti ti-alert-triangle" :class="$style.caution" aria-hidden="true" data-set-caution></i></span><small v-if="reasonOf(def) != null" :id="`${id}-${def.key}`" :class="$style.lock" data-set-lock>{{ reasonOf(def) }}</small></span>
			<span v-if="!small" :class="$style.switch"></span>
		</button>
	</SetRowTools>
</div>
</template>

<script lang="ts" setup>
import { inject, reactive, useId } from 'vue';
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
const id = useId();

/** 1 行の枚数 */
function columns(count: number): number {
	if (count < 6) return count;
	if (count === 6 || count === 9) return 3;
	return count < 9 ? 4 : 5;
}

/** 押せない理由。押せる札には出さない */
function reasonOf(def: SettingDef): string | null {
	return def.enabled?.() === false ? def.reason?.() ?? null : null;
}

function isOn(def: SettingDef): boolean {
	return changer.valueOf(def) === true;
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

.lock {
	@include hub.lock;

	margin-top: 4px;
	// 名前の overflow-wrap: anywhere を受け継がず、語の途中で折らない
	overflow-wrap: normal;
	text-wrap: pretty;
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

// 「？」は常に出るので、名前の右を空けておく。「…」もあれば、その左に並ぶ分も
.tile[data-help] .name {
	padding-right: 26px;
}

.tile[data-help][data-tools] .name {
	padding-right: 58px;
}

// 体・安全にかかわる注意がある札の印。注意書きは札の下の枠に出す
.caution {
	margin-left: 5px;
	color: var(--st-warn);
	font-size: .92em;
	vertical-align: -1px;
}

.switch {
	grid-area: switch;
	@include hub.switch;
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

	&[data-help] .name {
		padding-right: 34px;
	}

	&[data-help][data-tools] .name {
		padding-right: 66px;
	}
}

.one > .tile {
	@include flat;
}

@include hub.wide {
	.pair > .tile {
		@include flat;
	}
}

// 枠が細いときは 1 行を 3 枚までにして、名前と押せない理由が細く折れないようにする
@include hub.narrow {
	.tiles {
		grid-template-columns: repeat(var(--k-narrow), minmax(0, 1fr));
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
	--set-pending-inset: -2px calc(50% + 16px) auto auto;
	border-radius: 14px;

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
