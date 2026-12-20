<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/hata-custom.vue）の一部で、それだけを読み込めないので写した -->
<template>
<div class="_gaps_m">
	<div v-if="added" class="_panel" :class="$style.current">
		<span :class="$style.caption">{{ copy.currentCustomFont }}</span>
		<b>{{ uploaded.name }}</b>
	</div>
	<MkResult v-else type="empty"/>
	<div class="_buttonsCenter">
		<MkButton primary rounded :disabled="uploading" data-font-upload @click="upload">
			<template v-if="uploading"><i class="ti ti-loader-2"></i> {{ copy.uploadingFont }}<template v-if="progress != null"> {{ progress }}%</template></template>
			<template v-else><i class="ti ti-upload"></i> {{ copy.uploadFont }}</template>
		</MkButton>
		<MkButton rounded :disabled="uploading" data-font-drive @click="chooseFromDrive"><i class="ti ti-cloud"></i> {{ copy.selectFromDrive }}</MkButton>
		<MkButton v-if="added" rounded danger :disabled="uploading" data-font-reset @click="reset"><i class="ti ti-refresh"></i> {{ copy.resetDefault }}</MkButton>
	</div>
	<div :class="$style.caption">{{ copy.customFontDescription }}</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, ref } from 'vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { chooseDriveFile, uploadFile } from '@/utility/drive.js';
import { isDirectUploadCustomFontFile, isSupportedCustomFontFile } from '@/utility/hata-font-file.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const copy = i18n.ts._hata._customSettings._font;
const changer = inject(settingChangerKey)!;
const fontDef = settingDefs.get('font')!;
const uploadDef = settingDefs.get('fontUpload')!;
const uploaded = computed<{ url: string; name: string }>(() => changer.valueOf(uploadDef));
const added = computed(() => uploaded.value.url !== '');
const uploading = ref(false);
const progress = ref<number | null>(null);

async function ensureConsent(): Promise<boolean> {
	if (prefer.s['hataFont.customFontConsent']) return true;
	const { canceled } = await os.confirm({
		type: 'warning',
		title: copy.disclaimerTitle,
		text: [copy.disclaimerIntro, '', copy.disclaimerLicense, copy.disclaimerLiability, copy.disclaimerQuality, '', copy.disclaimerConfirm].join('\n'),
	});
	if (canceled) return false;
	prefer.commit('hataFont.customFontConsent', true);
	prefer.commit('hataConsent.customFont', true);
	prefer.commit('hataConsent.customFontDate', new Date().toISOString());
	// サーバーに同意を記録
	misskeyApi('hata/consent/update', { type: 'customFont', agree: true }).catch(console.error);
	return true;
}

function showUnsupported(text: string): void {
	void os.alert({ type: 'error', title: copy.unsupportedFontTitle, text });
}

async function use(file: { name: string; type: string; url: string }): Promise<void> {
	if (!isSupportedCustomFontFile(file)) {
		showUnsupported(copy.unsupportedDriveFontText);
		return;
	}
	// 先に物を保存する。「フォント」の「カスタムフォント」は、物が無いと選べない
	await changer.change(uploadDef, { url: file.url, name: file.name.replace(/\.(ttf|otf|woff2)$/i, '') });
	if (uploaded.value.url === file.url) await changer.change(fontDef, 'custom');
}

async function upload(): Promise<void> {
	if (uploading.value || !await ensureConsent()) return;
	const [file] = await os.chooseFileFromPc({ multiple: false, accept: '.ttf,.otf,font/ttf,font/otf' });
	if (file == null) return;
	if (!isDirectUploadCustomFontFile(file)) {
		showUnsupported(copy.unsupportedUploadFontText);
		return;
	}
	uploading.value = true;
	progress.value = 0;
	try {
		const { filePromise } = uploadFile(file, {
			name: file.name,
			onProgress: ({ total, loaded }) => {
				progress.value = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
			},
		});
		await use(await filePromise);
	} catch (err) {
		// 容量・形式・通信の案内は、uploadFile が出す
		console.error(err);
	} finally {
		uploading.value = false;
		progress.value = null;
	}
}

async function chooseFromDrive(): Promise<void> {
	if (!await ensureConsent()) return;
	const [file] = await chooseDriveFile({ multiple: false }).catch(() => []);
	if (file != null) await use(file);
}

function reset(): void {
	void changer.resetAll([fontDef, uploadDef]);
}
</script>

<style lang="scss" module>
.current {
	display: grid;
	gap: 4px;
	padding: 16px;
	overflow-wrap: anywhere;
}

.caption {
	color: var(--MI_THEME-fgMuted);
	font-size: .9em;
}
</style>
