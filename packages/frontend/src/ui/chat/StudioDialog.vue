<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow ref="dialog" :width="540" :height="680" fitContent @close="dialog?.close()" @esc="dialog?.close()" @closed="emit('closed')">
	<template #header>{{ i18n.ts._hata._uiC.editStudio }}</template>
	<LayoutEditor v-if="$i?.policies.canUseUiC" :class="$style.body"/>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { useTemplateRef } from 'vue';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import LayoutEditor from './LayoutEditor.vue';

const dialog = useTemplateRef('dialog');
const emit = defineEmits<{ closed: [] }>();
</script>

<style lang="scss" module>
.body { padding: 16px clamp(14px, 4vw, 24px) 24px; }
</style>
