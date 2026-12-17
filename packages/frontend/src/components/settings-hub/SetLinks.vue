<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 値を持たず、押すと次の操作を開く項目 -->
<template>
<div :class="$style.links" :style="{ '--k': columns(items.length) }">
	<div v-for="{ def, icon } in items" :key="def.key" :class="$style.item" :data-setting="def.key">
		<button type="button" class="_button" :class="$style.link" :disabled="def.enabled?.() === false" @click="def.run?.()">
			<span :class="$style.icon"><i :class="icon" aria-hidden="true"></i></span>
			<span :class="$style.name">{{ def.label }}</span>
			<i class="ti ti-chevron-right" :class="$style.arrow" aria-hidden="true"></i>
		</button>
		<SetPending :def="def"/>
	</div>
</div>
</template>

<script lang="ts" setup>
import SetPending from './SetPending.vue';
import type { SettingDef } from '@/settings/types.js';

defineProps<{
	/** 出す項目だけ */
	items: readonly { def: SettingDef; icon: string }[];
}>();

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

@include hub.phone {
	.links {
		grid-template-columns: minmax(0, 1fr);
	}
}
</style>
