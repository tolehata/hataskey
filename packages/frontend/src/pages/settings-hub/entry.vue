<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 新しい設定画面の入口。まだ移していない設定の URL では、以前の画面（previous）を出す -->
<template>
<slot v-if="previous" name="previous"></slot>
<SettingsHub v-else @openPrevious="emit('openPrevious')"/>
</template>

<script lang="ts" setup>
import { provide, ref } from 'vue';
import { HUB_HOME, isHubPath, isPreviousSettingsPath } from './hub-route.js';
import SettingsHub from './index.vue';
import { useRouter } from '@/router.js';

const emit = defineEmits<{
	openPrevious: [];
}>();

defineSlots<{
	previous(): unknown;
}>();

const router = useRouter();
const previous = ref(isPreviousSettingsPath(router.getCurrentFullPath()));

// 設定の外へ移ったときは変えない。隠れている画面（KeepAlive）が描き直される
router.useListener('change', ({ fullPath }) => {
	if (isHubPath(fullPath)) previous.value = isPreviousSettingsPath(fullPath);
});

// 以前の画面の切り替えるボタンは、新しい画面のホームへ移る
provide('openSettingsHub', () => router.pushByPath(HUB_HOME, 'forcePage'));
</script>
