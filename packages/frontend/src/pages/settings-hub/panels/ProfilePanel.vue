<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 使用中のプロファイル。名前の変更・ファイルへの書き出し・クラウドからの復元・ファイルからの読み込み。置き換える操作は、確認してから -->
<template>
<div class="_gaps_m">
	<div :class="$style.name" data-profile-name>
		<i class="ti ti-device-mobile" aria-hidden="true"></i>
		<span>{{ name || `(${i18n.ts.noName})` }}</span>
	</div>
	<div class="_buttons">
		<MkButton inline @click="rename"><i class="ti ti-pencil" aria-hidden="true"></i> {{ i18n.ts.rename }}</MkButton>
		<MkButton inline @click="exportProfileFile"><i class="ti ti-download" aria-hidden="true"></i> {{ i18n.ts.export }}</MkButton>
		<MkButton v-if="prefer.r.devMode.value" inline @click="copyText"><i class="ti ti-clipboard" aria-hidden="true"></i> {{ copy.copyText }}</MkButton>
	</div>
	<div class="_buttons">
		<MkButton inline :disabled="busy" @click="run(restoreFromCloud)"><i class="ti ti-cloud-down" aria-hidden="true"></i> {{ i18n.ts._preferencesBackup.restoreFromBackup }}</MkButton>
		<MkButton inline :disabled="busy" @click="run(importProfileFile)"><i class="ti ti-upload" aria-hidden="true"></i> {{ i18n.ts.import }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { keepPanelTitle } from './panel-router.js';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { toPortableProfile } from '@/preferences/device-only.js';
import { askProfileName, exportProfileFile, importProfileFile, restoreFromCloud } from '@/settings/profile-actions.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';

keepPanelTitle();

const copy = i18n.ts._hata._settingsHub._data._profile;
// prefer.profile は Vue に追跡されないので、変えたらここで持ち直す
const name = ref(prefer.profile.name);
const busy = ref(false);

async function rename(): Promise<void> {
	if (await askProfileName()) name.value = prefer.profile.name;
}

/** 復元と読み込みは、確認と、サーバーへの問い合わせの間、重ねて押さない */
async function run(action: () => Promise<void>): Promise<void> {
	if (busy.value) return;
	busy.value = true;
	try {
		await action();
	} finally {
		busy.value = false;
	}
}

function copyText(): void {
	copyToClipboard(JSON.stringify(toPortableProfile(prefer.profile), null, '\t'));
}
</script>

<style lang="scss" module>
.name {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 12px 16px;
	border-radius: 12px;
	background: var(--MI_THEME-panel);
	font-weight: 700;

	> span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
}
</style>
