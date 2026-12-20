<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 値を持たず、押すと次の操作を開く項目 -->
<template>
<div :class="$style.links" :style="{ '--k': columns(items.length), '--k-narrow': Math.min(columns(items.length), 2) }">
	<div v-for="{ def, icon, label, danger, value } in items" :key="def.key" :class="$style.item" :data-setting="def.key" :data-danger="danger ? '' : undefined">
		<button
			type="button"
			class="_button"
			:class="$style.link"
			:aria-label="label == null ? undefined : [def.label, value?.()].filter(Boolean).join(': ')"
			:aria-describedby="reasonOf(def) != null ? `${id}-${def.key}` : undefined"
			:disabled="def.enabled?.() === false"
			@click="ev => def.kind === 'nav' ? openPanel?.(def) : def.run?.({ anchor: ev.currentTarget as HTMLElement, router, changer })"
		>
			<span :class="$style.icon"><i :class="icon" aria-hidden="true"></i></span>
			<span :class="$style.name">{{ label ?? def.label }}<span v-if="value != null" :class="$style.value">{{ value() }}</span><small v-if="reasonOf(def) != null" :id="`${id}-${def.key}`" :class="$style.lock" data-set-lock>{{ reasonOf(def) }}</small></span>
			<i class="ti ti-chevron-right" :class="$style.arrow" aria-hidden="true"></i>
		</button>
		<SetPending :def="def"/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { inject, useId } from 'vue';
import SetPending from './SetPending.vue';
import { openPanelKey } from './open-panel.js';
import type { SettingDef } from '@/settings/types.js';
import { DI } from '@/di.js';
import { settingChangerKey } from '@/settings/change.js';

defineProps<{
	/** 出す項目だけ */
	items: readonly { def: SettingDef; icon: string; label?: string; danger?: boolean; value?: () => string }[];
}>();

const changer = inject(settingChangerKey, undefined);
const openPanel = inject(openPanelKey, undefined);
const router = inject(DI.router, null);
const id = useId();

/** 押せない理由。押せる行には出さない */
function reasonOf(def: SettingDef): string | null {
	return def.enabled?.() === false ? def.reason?.() ?? null : null;
}

/** 1 行の枚数 */
function columns(count: number): number {
	if (count < 4) return count;
	return count === 4 ? 2 : 3;
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.links {
	display: grid;
	grid-template-columns: repeat(var(--k), minmax(0, 1fr));
	gap: 10px;
}

.item {
	@include hub.card;

	position: relative;
}

.link {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 12px;
	width: 100%;
	min-height: 62px;
	padding: 10px 14px;
	border-radius: 18px;
	text-align: start;
	transition: scale .18s;

	&:active {
		scale: .97;
	}
}

.icon {
	@include hub.icon;

	color: var(--hl-sub);
}

.name {
	@include hub.name;

	flex: 1;
	min-width: 0;
}

.value {
	display: block;
	color: var(--hl-muted);
	font-size: 12.5px;
	font-weight: 500;
	overflow-wrap: anywhere;
	word-break: normal;

	&:empty {
		display: none;
	}
}

.lock {
	@include hub.lock;

	margin-top: 4px;
	text-wrap: pretty;
}

.item[data-danger] :is(.icon, .name) {
	color: var(--st-error);
}

.arrow {
	color: var(--hl-muted);
	font-size: 17px;
	transition: translate .2s hub.$ease;
}

@include hub.hover {
	.link:hover > .arrow {
		translate: 3px 0;
	}
}

// 枠が細いときは 1 行を 2 つまでにして、名前と押せない理由が細く折れないようにする
@include hub.narrow {
	.links {
		grid-template-columns: repeat(var(--k-narrow), minmax(0, 1fr));
	}
}

@include hub.phone {
	.links {
		grid-template-columns: minmax(0, 1fr);
	}
}
</style>
