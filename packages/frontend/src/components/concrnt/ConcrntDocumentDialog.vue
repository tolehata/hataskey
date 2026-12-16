<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: コンカレの投稿の元の文書と署名の窓（設計書 6.5。カードの「…」→「詳細」）。
署名は service の getSignedDocument（@concrnt/client の ValidateSignature）で確かめる。元の JSON は字として出し、HTML として描かない。
同意が無い間は何も読まない。閉じるのは Hataskey の窓（MkModalWindow）の × と Esc・外。
-->

<template>
<MkModalWindow ref="windowEl" :width="640" :height="720" @click="close()" @close="close()" @esc="close()" @closed="emit('closed')">
	<template #header><i class="ti ti-file-text" aria-hidden="true"></i> {{ copy.title }}</template>
	<div :class="$style.root">
		<div v-if="!consented" :class="$style.state">
			<p>{{ timelineCopy.linkLead }}</p>
			<MkButton link to="/settings/external-account?service=concrnt" primary rounded>{{ timelineCopy.openSettings }}</MkButton>
		</div>
		<MkLoading v-else-if="loading"/>
		<p v-else-if="failed" :class="$style.state" role="alert">{{ copy.failed }}</p>
		<template v-else-if="result">
			<section :class="$style.section">
				<h3 :class="$style.heading">{{ copy.signature }}</h3>
				<dl :class="$style.fields">
					<dt>{{ copy.result }}</dt>
					<dd :class="$style[result.status]" data-signature-status>
						<i :class="statusIcon" aria-hidden="true"></i> {{ statusLabel }}
						<span v-if="result.uriMismatch" :class="$style.reason" data-uri-mismatch>{{ copy.uriMismatch }}</span>
					</dd>
					<dt>{{ copy.key }}</dt>
					<dd>
						<template v-if="result.signer === 'master'">{{ copy.master }}</template>
						<template v-else-if="result.signer === 'subkey'">
							{{ copy.subkey }}
							<span v-if="result.keyId" :class="$style.id">{{ result.keyId }}</span>
							<span v-if="result.valid" :class="$style.note">{{ copy.linked }}</span>
						</template>
						<template v-else>{{ copy.unknownKey }}</template>
					</dd>
					<dt>{{ copy.author }}</dt>
					<dd><span :class="$style.id">{{ result.author }}</span></dd>
					<dt>{{ copy.schema }}</dt>
					<dd><span :class="$style.id">{{ shortSchema }}</span></dd>
				</dl>
			</section>
			<section :class="$style.section">
				<h3 :class="$style.heading">{{ copy.raw }}</h3>
				<!-- よそから来た文書。補間の字だけで出す（v-html は使わない）。 -->
				<p v-if="truncated" :class="$style.truncated" data-truncated>{{ copy.truncated }}</p>
				<pre :class="$style.json" tabindex="0">{{ shownJson }}</pre>
			</section>
		</template>
	</div>
	<template #footer>
		<div :class="$style.actions">
			<MkButton rounded small :disabled="!result" data-copy-json @click="copyJson"><i class="ti ti-copy"></i> {{ copy.copyJson }}</MkButton>
			<MkButton rounded small data-copy-uri @click="copyUri"><i class="ti ti-link"></i> {{ copy.copyUri }}</MkButton>
			<MkButton rounded small data-open-concrnt @click="openInConcrnt"><i class="ti ti-external-link"></i> {{ copy.openInConcrnt }}</MkButton>
		</div>
	</template>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import type { ConcrntSignedDocument } from '@/utility/concrnt/types.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { hasConcrntConsent } from '@/utility/concrnt/consent.js';
import { runConcrntAction } from '@/utility/concrnt/runtime.js';
import { i18n } from '@/i18n.js';
const copy = i18n.ts._hata._concrnt._document;
const timelineCopy = i18n.ts._hata._concrnt._timeline;

const props = defineProps<{
	uri: string;
	/** 公式アプリの投稿の URL（ConcrntMessage.webUrl）。 */
	webUrl: string;
}>();
const emit = defineEmits<{ closed: [] }>();

const windowEl = useTemplateRef('windowEl');
const consented = hasConcrntConsent();
const result = ref<ConcrntSignedDocument | null>(null);
const loading = ref(consented);
const failed = ref(false);

const statusLabel = computed(() => result.value?.status === 'valid' ? copy.valid : result.value?.status === 'unverifiable' ? copy.unverifiable : copy.invalid);
const statusIcon = computed(() => result.value?.status === 'valid' ? 'ti ti-circle-check' : result.value?.status === 'unverifiable' ? 'ti ti-help-circle' : 'ti ti-alert-triangle');
/** 元の JSON は長くても描きすぎないよう、この字数で切って出す（コピーは全文）。 */
const JSON_DISPLAY_LIMIT = 200_000;
const truncated = computed(() => (result.value?.json.length ?? 0) > JSON_DISPLAY_LIMIT);
const shownJson = computed(() => result.value ? result.value.json.slice(0, JSON_DISPLAY_LIMIT) : '');
const shortSchema = computed(() => result.value?.schema.replace(/^https:\/\/schema\.concrnt\.(?:world|net)\//, '') ?? '');

function close(): void { windowEl.value?.close(); }

function copyJson(): void {
	if (!result.value) return;
	copyToClipboard(result.value.json);
	os.toast(copy.jsonCopied);
}

function copyUri(): void {
	copyToClipboard(props.uri);
	os.toast(copy.uriCopied);
}

function openInConcrnt(): void {
	window.open(props.webUrl, '_blank', 'noopener,noreferrer');
}

onMounted(async () => {
	if (!consented) return;
	try {
		result.value = await runConcrntAction(client => client.getSignedDocument(props.uri));
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
});
</script>

<style lang="scss" module>
.root {
	word-break: auto-phrase;
	line-break: strict;
}

.state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	margin: 0;
	padding: 32px 20px;
	text-align: center;
	text-wrap: pretty;
	opacity: .8;

	> p { margin: 0; }
}

.section {
	padding: 14px 18px;

	& + & { border-top: solid 0.5px var(--MI_THEME-divider); }
}

.heading {
	margin: 0 0 8px;
	font-size: .9em;
	font-weight: bold;
	opacity: .8;
}

.fields {
	display: grid;
	grid-template-columns: max-content 1fr;
	gap: 6px 16px;
	margin: 0;

	> dt { opacity: .75; }
	> dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
}

.valid { color: var(--MI_THEME-success); font-weight: bold; }
.invalid { color: var(--MI_THEME-error); font-weight: bold; }
.unverifiable { font-weight: bold; }

.reason {
	display: block;
	margin-top: 2px;
	font-weight: normal;
	color: var(--MI_THEME-fg);
	opacity: .8;
}

.truncated {
	margin: 0 0 8px;
	font-size: .85em;
	opacity: .75;
	text-wrap: pretty;
}

.id {
	font-family: var(--MI-monospace, monospace);
	font-size: .9em;
	overflow-wrap: anywhere;
}

.note {
	/* 「本人の鍵としてひも付け済み」をひとかたまりで折り返す（行より長いときだけ中で折り返す） */
	display: inline-block;
	max-width: 100%;
	margin-left: 4px;
	opacity: .75;
}

.json {
	box-sizing: border-box;
	max-height: 50vh;
	margin: 0;
	padding: 12px 14px;
	overflow: auto;
	border-radius: 10px;
	background: var(--MI_THEME-bg);
	font-family: var(--MI-monospace, monospace);
	font-size: .85em;
	line-height: 1.55;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	word-break: normal;
}

.actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: 8px;
	padding: 10px 14px;
}
</style>
