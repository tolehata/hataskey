<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 新しい設定画面の入口。以前の設定の URL は新しい場所に置き換え、読み替えられない URL では以前の画面（previous）を出す -->
<template>
<slot v-if="previous" name="previous"></slot>
<SettingsHub v-else @openPrevious="emit('openPrevious')"/>
</template>

<script lang="ts" setup>
import { provide, ref } from 'vue';
import { HUB_HOME, isHubPath, isPreviousSettingsPath } from './hub-route.js';
import SettingsHub from './index.vue';
import { useRouter } from '@/router.js';
import { legacyHubPath } from '@/settings/legacy-paths.js';
import { usesNewSettings } from '@/utility/open-app-settings.js';

const emit = defineEmits<{
	openPrevious: [];
}>();

defineSlots<{
	previous(): unknown;
}>();

const router = useRouter();

/** 以前の設定の道筋なら新しい場所に置き換える（履歴に残さない）。以前の設定画面を選んだ端末では、以前の画面がそのまま開く */
function moveFromLegacy(fullPath: string): boolean {
	const next = usesNewSettings() ? legacyHubPath(fullPath) : null;
	if (next == null || next === fullPath) return false;
	router.replaceByPath(next);
	return true;
}

const previous = ref(false);
if (!moveFromLegacy(router.getCurrentFullPath())) previous.value = isPreviousSettingsPath(router.getCurrentFullPath());

// 設定の外へ移ったときは変えない。隠れている画面（KeepAlive）が描き直される
router.useListener('change', ({ fullPath }) => {
	if (!isHubPath(fullPath) || moveFromLegacy(fullPath)) return;
	previous.value = isPreviousSettingsPath(fullPath);
});

// 以前の画面の切り替えるボタンは、新しい画面のホームへ移る
provide('openSettingsHub', () => router.pushByPath(HUB_HOME, 'forcePage'));
</script>
