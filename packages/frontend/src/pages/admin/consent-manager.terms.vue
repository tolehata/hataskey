<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section :class="$style.root" class="_gaps_m" :aria-labelledby="titleId" :aria-busy="loading || saving">
	<header :class="$style.header">
		<h2 :id="titleId">{{ copy[kind] }}</h2>
		<span v-if="current" :class="$style.revision">{{ i18n.tsx._hata._consentManager._terms.currentRevision({ n: String(current.revision) }) }}<template v-if="current.body == null"> · {{ copy.usingDefault }}</template></span>
	</header>

	<p v-if="!current && loading" role="status" :class="$style.message">{{ i18n.ts.loading }}</p>
	<div v-else-if="!current" class="_gaps_s">
		<p role="alert" :class="[$style.message, $style.error]">{{ copy.loadFailed }}</p>
		<div class="_buttonsCenter"><MkButton @click="load(true)">{{ i18n.ts.retry }}</MkButton></div>
	</div>
	<template v-else>
		<MkTextarea v-model="draft" tall :disabled="saving">
			<template #label>{{ copy.body }}</template>
			<template #caption>{{ copy.bodyCaption }}<br><span :class="[$style.count, { [$style.error]: length > HATA_TERMS_MAX_LENGTH }]">{{ length }} / {{ HATA_TERMS_MAX_LENGTH }}</span></template>
		</MkTextarea>
		<MkSwitch v-model="reconsent" :disabled="saving">
			<template #label>{{ copy.reconsent }}</template>
			<template #caption>{{ effect }}</template>
		</MkSwitch>
		<div v-if="error" class="_gaps_s">
			<p role="alert" :class="[$style.message, $style.error]">{{ error }}</p>
			<div v-if="conflicted" class="_buttonsCenter"><MkButton :wait="loading" @click="loadLatest">{{ copy.loadLatest }}</MkButton></div>
		</div>
		<p v-if="notice" role="status" :class="$style.message">{{ notice }}</p>
		<div class="_buttonsCenter">
			<MkButton primary :wait="saving" :disabled="!canSave" @click="save">{{ i18n.ts.save }}</MkButton>
			<MkButton v-if="current.body != null" :disabled="saving || conflicted" @click="reset">{{ copy.resetToDefault }}</MkButton>
		</div>

		<div>
			<h3 :class="$style.historyTitle">{{ copy.history }}</h3>
			<p v-if="current.history.length === 0" :class="[$style.message, $style.muted]">{{ copy.noHistory }}</p>
			<details v-for="(item, i) in current.history" :key="item.revision" :open="i === 0 && showLatest" :class="$style.item">
				<summary>
					<strong>{{ i18n.tsx._hata._consentManager._terms.revision({ n: String(item.revision) }) }}</strong>
					<time :datetime="item.createdAt">{{ formatDate(item.createdAt) }}</time>
					<span v-if="item.editor">@{{ item.editor.username }}</span>
					<span v-if="item.body == null">{{ copy.defaultText }}</span>
					<span v-if="item.reconsent" :class="$style.reconsent">{{ copy.reconsentRequested }}</span>
				</summary>
				<HataTermsBody :kind="kind" :body="item.body"/>
			</details>
		</div>
	</template>
</section>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import type * as Misskey from 'misskey-js';
import type { HataTermsKind } from '@/utility/hata-terms.js';
import HataTermsBody from '@/components/HataTermsBody.vue';
import MkButton from '@/components/MkButton.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { defaultTermsText, HATA_TERMS_MAX_LENGTH } from '@/utility/hata-terms.js';
import { versatileLang } from '@/utility/intl-const.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const props = defineProps<{
	kind: HataTermsKind;
}>();

const copy = i18n.ts._hata._consentManager._terms;
const titleId = useId();
const defaultText = defaultTermsText(props.kind);
const effect = props.kind === 'noteCharm' ? copy.reconsentNoteCharm : copy.reconsentTowerMaterial;

const current = ref<Misskey.entities.AdminHataTermsShowResponse | null>(null);
const draft = ref('');
const reconsent = ref(false);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const notice = ref('');
const conflicted = ref(false);
const showLatest = ref(false);
let disposed = false;

// サーバーと同じく、絵文字なども 1 字と数える
const length = computed(() => Array.from(draft.value).length);
const dirty = computed(() => current.value != null && draft.value !== (current.value.body ?? defaultText));
const canSave = computed(() => !saving.value && !conflicted.value && (dirty.value || reconsent.value) && draft.value.trim() !== '' && length.value <= HATA_TERMS_MAX_LENGTH);

function formatDate(iso: string): string {
	return new Intl.DateTimeFormat(versatileLang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

async function load(replaceDraft: boolean): Promise<boolean> {
	loading.value = true;
	try {
		const latest = await misskeyApi('admin/hata/terms/show', { kind: props.kind });
		if (disposed) return false;
		current.value = latest;
		if (replaceDraft) draft.value = latest.body ?? defaultText;
		return true;
	} catch {
		return false;
	} finally {
		loading.value = false;
	}
}

/** 書いた文章は残したまま、ほかの管理者が保存した版を履歴に開いて見せる */
async function loadLatest() {
	if (await load(false)) {
		conflicted.value = false;
		error.value = '';
		showLatest.value = true;
	} else if (!disposed) {
		error.value = copy.loadFailed;
	}
}

async function submit(body: string | null) {
	if (current.value == null || saving.value) return;
	saving.value = true;
	error.value = '';
	notice.value = '';
	showLatest.value = false;
	try {
		const asked = reconsent.value;
		const { revision, cleared } = await misskeyApi('admin/hata/terms/update', { kind: props.kind, body, expectedRevision: current.value.revision, reconsent: asked });
		if (disposed) return;
		current.value = { ...current.value, revision, body };
		draft.value = body ?? defaultText;
		reconsent.value = false;
		notice.value = asked ? i18n.tsx._hata._consentManager._terms.savedReconsent({ n: cleared.toLocaleString(versatileLang) }) : copy.saved;
		await load(false);
	} catch (err) {
		conflicted.value = typeof err === 'object' && err !== null && 'code' in err && err.code === 'CONFLICT';
		error.value = conflicted.value ? copy.conflict : copy.saveFailed;
	} finally {
		saving.value = false;
	}
}

async function save() {
	if (!canSave.value) return;
	if (reconsent.value && (await os.confirm({ type: 'warning', title: copy.reconsentConfirm, text: effect })).canceled) return;
	// 初期の文章のままなら null で送り、言語ごとの訳を保つ
	await submit(draft.value === defaultText ? null : draft.value);
}

async function reset() {
	if ((await os.confirm({ type: 'warning', title: copy.resetConfirm, text: reconsent.value ? effect : undefined })).canceled) return;
	await submit(null);
}

onMounted(() => { void load(true); });
onBeforeUnmount(() => { disposed = true; });
</script>

<style lang="scss" module>
.root { padding: 20px; border: 1px solid var(--MI_THEME-divider); border-radius: 12px; background: var(--MI_THEME-panel); }
.header { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 4px 16px; }
.header h2 { margin: 0; font-size: 1.1em; }
.revision, .muted { color: var(--MI_THEME-fgTransparentWeak); font-size: .85em; }
.message { margin: 0; line-height: 1.6; }
.count { font-variant-numeric: tabular-nums; }
.error { color: var(--MI_THEME-error); }
.historyTitle { margin: 0 0 8px; font-size: 1em; }
.item { border-top: 1px solid var(--MI_THEME-divider); font-size: .9em; line-height: 1.6; }
.item summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; padding: 10px 0; cursor: pointer; }
.item summary::before { content: '\25B8'; }
.item[open] summary::before { content: '\25BE'; }
.item summary:focus-visible { outline: 2px solid var(--MI_THEME-focus); outline-offset: 2px; }
.item p, .item ul { margin: 0 0 14px; }
.item ul { padding-inline-start: 20px; }
.reconsent { color: var(--MI_THEME-warn); }
</style>
