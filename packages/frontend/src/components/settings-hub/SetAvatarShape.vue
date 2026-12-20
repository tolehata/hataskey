<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- アイコンの形をほかのサーバーにも反映するか。値は AvatarShape で、オンにしたときの形は今の「四角形のアイコン」 -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<button type="button" role="switch" class="_button" :class="$style.toggle" :aria-checked="shape.on" :aria-label="def.label" :disabled="def.enabled?.() === false" @click="toggle">
		<span :class="$style.icon"><i :class="icon" aria-hidden="true"></i></span>
		<span :class="$style.name">{{ label ?? def.label }}</span>
		<span :class="$style.switch"></span>
	</button>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { AvatarShape } from '@/settings/defs/look.js';
import type { SettingDef } from '@/settings/types.js';
import { prefer } from '@/preferences.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
}>();

const changer = inject(settingChangerKey)!;
const shape = computed<AvatarShape>(() => changer.valueOf(props.def));

function toggle(): void {
	void changer.change(props.def, { on: !shape.value.on, square: prefer.s.squareAvatars });
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;
}

.toggle {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 12px;
	width: 100%;
	min-height: 60px;
	padding: 8px 14px;
	border-radius: 18px;
	text-align: start;

	&[aria-checked="true"] > .icon {
		background: var(--hl-accent-soft);
		color: var(--hl-accent);
	}
}

.icon {
	@include hub.icon;

	color: var(--hl-muted);
	transition: background .28s, color .28s;
}

.name {
	@include hub.name;

	flex: 1;
	min-width: 0;
}

.switch {
	@include hub.switch;

	flex: none;
}
</style>
