<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow ref="dialog" :width="440" :height="680" fitContent @close="dialog?.close()" @esc="dialog?.close()" @closed="emit('closed')">
	<template #header>{{ copy.add }}</template>
	<div :class="$style.root">
		<MkLoading v-if="step === 'loading'"/>

		<div v-else-if="step === 'failed'" :class="$style.center" role="alert">
			<span>{{ copy.termsFailed }}</span>
			<MkButton rounded @click="loadTerms">{{ i18n.ts.retry }}</MkButton>
		</div>

		<template v-else-if="step === 'terms'">
			<h3 :class="$style.heading">{{ copy.termsTitle }}</h3>
			<p :class="$style.text">{{ copy.termsLead }}</p>
			<HataTermsBody v-if="terms != null" kind="towerMaterial" :body="terms.body"/>
			<p v-if="error != null" role="alert" :class="$style.error">{{ error }}</p>
			<MkButton primary rounded full :disabled="busy" @click="agree">{{ copy.agree }}</MkButton>
		</template>

		<template v-else>
			<div v-if="preview != null" :class="$style.preview">
				<img :src="preview.dataUrl" :alt="copy.preview">
				<span role="status">{{ kindText }}</span>
			</div>
			<div v-else-if="processing" :class="$style.center" role="status"><MkLoading/><span>{{ copy.processing }}</span></div>
			<p v-if="error != null" role="alert" :class="$style.error">{{ error }}</p>
			<MkButton rounded full :primary="file == null" :disabled="busy" @click="choose"><i class="ti ti-photo" aria-hidden="true"></i> {{ file == null ? copy.choose : copy.change }}</MkButton>
			<p :class="$style.text">{{ copy.requirements }}</p>
			<template v-if="preview != null">
				<MkInput v-model="title" :max="TITLE_MAX" @enter="submit"><template #label>{{ copy.name }}</template></MkInput>
				<p :class="$style.text">{{ copy.submitNote }}</p>
				<MkButton primary rounded full :disabled="busy || !titleOk" @click="submit"><i class="ti ti-plus" aria-hidden="true"></i> {{ copy.submit }}</MkButton>
			</template>
		</template>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, shallowRef, useTemplateRef } from 'vue';
import type * as Misskey from 'misskey-js';
import HataTermsBody from '@/components/HataTermsBody.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { i18n } from '@/i18n.js';
import { chooseDriveFile } from '@/utility/drive.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const TITLE_MAX = 30;

const emit = defineEmits<{
	(ev: 'done'): void;
	(ev: 'closed'): void;
}>();

const copy = i18n.ts._hata._games._tower._materials;
const dialog = useTemplateRef('dialog');

const step = ref<'loading' | 'failed' | 'terms' | 'image'>('loading');
// 管理者が編集できるので、同意するときは画面に出している版を一緒に送る
const terms = shallowRef<Misskey.entities.HataTermsShowResponse | null>(null);
const file = shallowRef<Misskey.entities.DriveFile | null>(null);
const preview = shallowRef<Misskey.entities.HataTowerMaterialsPreviewResponse | null>(null);
const processing = ref(false);
const title = ref('');
const error = ref<string | null>(null);
/** 同意か追加を送っている間 */
const busy = ref(false);

const titleOk = computed(() => title.value.trim().length > 0 && title.value.trim().length <= TITLE_MAX);
const kindText = computed(() => {
	switch (preview.value?.kind) {
		case 'cutout': return copy.kindCutout;
		case 'background': return copy.kindBackground;
		default: return copy.kindCard;
	}
});

let attempt = 0;
onBeforeUnmount(() => { attempt = -1; });

const codeOf = (err: unknown) => (err as { code?: string } | null)?.code;

function errorText(code: string | undefined) {
	switch (code) {
		case 'INVALID_FILE': return copy.invalidFile;
		case 'TOO_SMALL': return copy.tooSmall;
		case 'LIMIT_EXCEEDED': return copy.limitReached;
		case 'RATE_LIMIT_EXCEEDED': return copy.tooMany;
		default: return copy.failed;
	}
}

async function loadTerms() {
	step.value = 'loading';
	try {
		const [consent, latest] = await Promise.all([
			misskeyApi('hata/consent/get', { type: 'towerMaterial' }),
			misskeyApi('hata/terms/show', { kind: 'towerMaterial' }),
		]);
		terms.value = latest;
		step.value = consent.agreed ? 'image' : 'terms';
	} catch {
		step.value = 'failed';
	}
}

async function agree() {
	if (busy.value || terms.value == null) return;
	busy.value = true;
	error.value = null;
	try {
		await misskeyApi('hata/consent/update', { type: 'towerMaterial', agree: true, version: String(terms.value.revision) });
		step.value = 'image';
	} catch (err) {
		if (codeOf(err) === 'TERMS_CHANGED') {
			await loadTerms();
			error.value = i18n.ts._hataTerms.changed;
		} else {
			error.value = copy.agreeFailed;
		}
	} finally {
		busy.value = false;
	}
}

/** 処理を断られた。同意が取り消されていたら、規約からやり直す */
async function refuse(err: unknown) {
	const code = codeOf(err);
	if (code === 'CONSENT_REQUIRED') await loadTerms();
	else error.value = errorText(code);
}

async function choose() {
	const chosen = (await chooseDriveFile({ multiple: false })).at(0);
	if (chosen == null || attempt < 0) return;
	const current = ++attempt;
	file.value = chosen;
	preview.value = null;
	error.value = null;
	processing.value = true;
	title.value = chosen.name.replace(/\.[^.]*$/, '').slice(0, TITLE_MAX);
	try {
		const result = await misskeyApi('hata/tower/materials/preview', { fileId: chosen.id });
		if (current === attempt) preview.value = result;
	} catch (err) {
		if (current !== attempt) return;
		file.value = null;
		await refuse(err);
	} finally {
		if (current === attempt) processing.value = false;
	}
}

async function submit() {
	if (busy.value || file.value == null || preview.value == null || !titleOk.value) return;
	busy.value = true;
	error.value = null;
	try {
		await misskeyApi('hata/tower/materials/create', { fileId: file.value.id, title: title.value.trim() });
		emit('done');
		dialog.value?.close();
	} catch (err) {
		await refuse(err);
	} finally {
		busy.value = false;
	}
}

loadTerms();
</script>

<style module>
.root {
	display: grid;
	gap: 16px;
	padding: 20px 24px 24px;
	word-break: auto-phrase;
	line-break: strict;
}

.center {
	display: grid;
	justify-items: center;
	gap: 12px;
	text-align: center;
}

.heading {
	margin: 0;
	font-size: 1.1em;
}

.text {
	margin: 0;
	line-height: 1.6;
	text-wrap: pretty;
}

.error {
	margin: 0;
	color: var(--MI_THEME-error);
	text-wrap: pretty;
}

.preview {
	display: grid;
	justify-items: center;
	gap: 10px;
	text-align: center;

	img {
		width: 100%;
		height: 200px;
		padding: 16px;
		border-radius: 14px;
		box-sizing: border-box;
		object-fit: contain;
		background: #bfe0ee;
	}
}
</style>
