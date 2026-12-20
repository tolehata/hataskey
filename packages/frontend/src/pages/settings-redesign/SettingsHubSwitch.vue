<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の設定画面から、新しい設定画面（settings-hub）へ戻るボタン。gateway.vue が渡す関数があるときだけ出る -->
<template>
<button v-if="openSettingsHub != null" type="button" @click="open"><i class="ti ti-arrow-back-up" aria-hidden="true"></i>{{ i18n.ts._hata._settingsHub._frame.openNew }}</button>
</template>

<script lang="ts" setup>
import { inject } from 'vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 今の画面を離れてよいか。書きかけがあれば、ここで確かめる */
	confirm: () => Promise<boolean>;
}>();

const openSettingsHub = inject<(() => void) | null>('openSettingsHub', null);

async function open(): Promise<void> {
	if (await props.confirm()) openSettingsHub?.();
}
</script>
