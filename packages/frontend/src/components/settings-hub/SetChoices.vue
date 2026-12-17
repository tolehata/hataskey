<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 同じ選択肢が並ぶ項目を、1 枚にまとめて見比べられるようにする -->
<template>
<div :class="$style.root">
	<SetChoice v-for="{ def, icon, label, map } in items" :key="def.key" :def="def" :icon="icon" :label="label" :options="options" :map="map"/>
</div>
</template>

<script lang="ts" setup>
import SetChoice from './SetChoice.vue';
import type { SettingChoice } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';

defineProps<{
	options: readonly SettingChoice[];
	/** 出す項目だけ */
	items: readonly { def: SettingDef; icon: string; label?: string; map?: Record<string, unknown> }[];
}>();
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	padding: 4px 14px;

	> * + * {
		border-top: 1px solid var(--hl-line2);
	}
}

// 1 つでも「…」があれば、選択肢の列がそろうように、すべての行で空ける。スマホの形では、「…」は名前の横に出る
@include hub.hover {
	@include hub.wide {
		.root:has([data-tools]) > * {
			padding-right: 38px;
		}
	}
}
</style>
