<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 外部アカウントの、お気に入りの絵文字と絵文字のキャッシュ。以前の画面と同じ部品 -->
<template>
<MisskeyConnection section="data" @openAccount="openAccount"/>
</template>

<script lang="ts" setup>
import { inject } from 'vue';
import MisskeyConnection from '@/components/external-account/MisskeyConnection.vue';
import { openPanelKey } from '@/components/settings-hub/open-panel.js';
import { settingDefs } from '@/settings/catalog.js';

const openPanel = inject(openPanelKey, undefined);

/** 連携していないときの「アカウント設定へ」は、接続先と連携のパネルを開く */
function openAccount(): void {
	const def = settingDefs.get('extHost');
	if (def != null) openPanel?.(def);
}
</script>
