<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 1 行の選択。右のボタンに今の値を出し、メニューから選ぶ -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<i :class="[$style.icon, icon]" aria-hidden="true"></i>
	<span :class="$style.name">{{ label ?? def.label }}</span>
	<button
		ref="buttonEl"
		type="button"
		class="_button"
		:class="$style.select"
		aria-haspopup="menu"
		:aria-expanded="opened"
		:aria-label="`${def.label}: ${current}`"
		:disabled="def.enabled?.() === false"
		@click="open"
	>
		<span>{{ current }}</span>
		<i :class="opened ? 'ti ti-chevron-up' : 'ti ti-selector'" aria-hidden="true"></i>
	</button>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, ref, useTemplateRef } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { MenuItem } from '@/types/menu.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
}>();

const changer = inject(settingChangerKey)!;
const buttonEl = useTemplateRef('buttonEl');
const opened = ref(false);
const options = computed(() => props.def.options ?? []);
/** 今の値の名前。選択肢に無い値も、そのまま見せる */
const current = computed(() => {
	const value = changer.valueOf(props.def);
	return options.value.find(option => option.value === value)?.label ?? (value == null || value === '' ? i18n.ts.notSet : String(value));
});

async function open(): Promise<void> {
	const value = changer.valueOf(props.def);
	opened.value = true;
	try {
		// radioOption は、選んでもメニューが閉じない
		await os.popupMenu(options.value.flatMap((option, i): MenuItem[] => {
			const lock = props.def.locked?.(option.value);
			const item: MenuItem = lock != null ? { type: 'label', text: `${option.label}: ${lock}` } : {
				text: option.label,
				active: option.value === value,
				action: () => { void changer.change(props.def, option.value); },
			};
			// 同じ group の初めの選択肢の前に、見出しを出す
			return option.group != null && option.group !== options.value[i - 1]?.group ? [{ type: 'label', text: option.group }, item] : [item];
		}), buttonEl.value);
	} finally {
		opened.value = false;
	}
}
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

.icon {
	flex: none;
	color: var(--hl-muted);
	font-size: 20px;
	line-height: 1;
}

.name {
	flex: 1;
	min-width: 0;
	font-size: 13.5px;
	font-weight: 700;
	text-wrap: balance;
}

.select {
	@include hub.control;

	flex: 0 1 auto;
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	max-width: 220px;
	min-height: 40px;
	padding: 4px 12px 4px 16px;
	border-radius: 20px;
	background: var(--hl-panel2);
	font-size: 13px;
	font-weight: 700;
	text-align: start;

	> i {
		flex: none;
		color: var(--hl-muted);
		font-size: 16px;
	}
}

@include hub.hover {
	.root[data-tools] {
		padding-right: 52px;
	}
}

@include hub.phone {
	.select {
		max-width: 170px;
	}
}
</style>
