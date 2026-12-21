<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: 通常の設定 URL は常に新しい設定画面で開く -->
<template>
<SettingsHub/>
</template>

<script lang="ts" setup>
import { HUB_HOME, isHubPath, isPreviousSettingsPath } from './hub-route.js';
import SettingsHub from './index.vue';
import { useRouter } from '@/router.js';
import { legacyHubPath } from '@/settings/legacy-paths.js';

const router = useRouter();

function legacyTarget(fullPath: string): string | null {
	const next = legacyHubPath(fullPath) ?? (isPreviousSettingsPath(fullPath) ? HUB_HOME : null);
	return next === fullPath ? null : next;
}

const first = legacyTarget(router.getCurrentFullPath());
if (first != null) router.replaceByPath(first);

// 設定の外へ移ったときは変えない。隠れている画面（KeepAlive）が描き直される
router.useListener('change', ({ fullPath }) => {
	if (!isHubPath(fullPath)) return;
	const next = legacyTarget(fullPath);
	if (next == null) return;
	// 移っている途中（change の受け手の中）で置き換えると、移る前の履歴を書き換え、後の受け手には古い道筋が最後に届く。
	// 移り終えてから置き換える。その間にほかへ移っていれば、置き換えない
	queueMicrotask(() => {
		if (router.getCurrentFullPath() === fullPath) router.replaceByPath(next);
	});
});
</script>
