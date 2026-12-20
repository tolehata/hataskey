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

/** 以前の設定の道筋なら、置き換える新しい場所。以前の設定画面を選んだ端末では、以前の画面がそのまま開く（null） */
function legacyTarget(fullPath: string): string | null {
	const next = usesNewSettings() ? legacyHubPath(fullPath) : null;
	return next == null || next === fullPath ? null : next;
}

const previous = ref(false);
const first = legacyTarget(router.getCurrentFullPath());
// 開いたときは、まだ移っている途中ではないので、すぐに置き換える（履歴に残さない）
if (first != null) router.replaceByPath(first);
else previous.value = isPreviousSettingsPath(router.getCurrentFullPath());

// 設定の外へ移ったときは変えない。隠れている画面（KeepAlive）が描き直される
router.useListener('change', ({ fullPath }) => {
	if (!isHubPath(fullPath)) return;
	const next = legacyTarget(fullPath);
	if (next == null) {
		previous.value = isPreviousSettingsPath(fullPath);
		return;
	}
	// 移っている途中（change の受け手の中）で置き換えると、移る前の履歴を書き換え、後の受け手には古い道筋が最後に届く。
	// 移り終えてから置き換える。その間にほかへ移っていれば、置き換えない
	queueMicrotask(() => {
		if (router.getCurrentFullPath() === fullPath) router.replaceByPath(next);
	});
});

// 以前の画面の切り替えるボタンは、新しい画面のホームへ移る
provide('openSettingsHub', () => router.pushByPath(HUB_HOME, 'forcePage'));
</script>
