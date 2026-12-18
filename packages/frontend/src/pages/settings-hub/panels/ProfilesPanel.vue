<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- クラウドに保存した、設定のプロファイルの一覧。削除は確認してから -->
<template>
<div class="_gaps_s">
	<MkLoading v-if="backups == null && !failed"/>
	<MkResult v-else-if="failed" type="error" :text="i18n.ts._hata._settingsHub._panel.loadFailed"/>
	<div v-else-if="backups != null && backups.length === 0" class="_gaps_s">
		<MkResult type="empty" :text="empty.emptyProfilesTitle"/>
		<p :class="$style.empty">{{ empty.emptyProfilesText }}</p>
	</div>
	<div v-for="backup in backups ?? []" :key="backup.name" :class="$style.item" data-backup>
		<i class="ti ti-cloud" aria-hidden="true"></i>
		<span :class="$style.name">{{ backup.name }}</span>
		<MkButton danger iconOnly :disabled="busy" :aria-label="i18n.ts.delete" :title="i18n.ts.delete" @click="remove(backup.name)"><i class="ti ti-trash" aria-hidden="true"></i></MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import { keepPanelTitle } from './panel-router.js';
import MkButton from '@/components/MkButton.vue';
import MkResult from '@/components/global/MkResult.vue';
import { i18n } from '@/i18n.js';
import { listCloudBackups } from '@/preferences/utility.js';
import { removeCloudBackup } from '@/settings/profile-actions.js';

keepPanelTitle();

const empty = i18n.ts._hata._settingsRedesign.gateway;
const backups = ref<{ name: string }[] | null>(null);
const failed = ref(false);
const busy = ref(false);

async function load(): Promise<void> {
	try {
		backups.value = await listCloudBackups();
	} catch (err) {
		console.error(err);
		failed.value = true;
	}
}

async function remove(name: string): Promise<void> {
	if (busy.value) return;
	busy.value = true;
	try {
		if (await removeCloudBackup(name)) await load();
	} catch (err) {
		// 失敗は、消す処理（apiWithDialog）が知らせる
		console.error(err);
	} finally {
		busy.value = false;
	}
}

onMounted(load);
</script>

<style lang="scss" module>
.empty {
	margin: 0;
	opacity: .75;
	font-size: .9em;
	line-height: 1.6;
	text-align: center;
}

.item {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 8px 8px 16px;
	border-radius: 12px;
	background: var(--MI_THEME-panel);
}

.name {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
}
</style>
