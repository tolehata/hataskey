<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 反映を待っている項目に付ける点。場所は、使う側が --set-pending-inset で決める -->
<template>
<span v-if="staged.has(def.key)" :class="$style.root" role="img" :aria-label="i18n.ts._hata._settingsHub._save.pending" data-pending></span>
</template>

<script lang="ts" setup>
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { staged } from '@/settings/staged.js';

defineProps<{
	def: SettingDef;
}>();
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.pop;

	position: absolute;
	inset: var(--set-pending-inset, 7px auto auto 7px);
	width: 9px;
	height: 9px;
	border: 2px solid var(--hl-panel);
	border-radius: 50%;
	background: var(--hl-accent);
	pointer-events: none;
}
</style>
