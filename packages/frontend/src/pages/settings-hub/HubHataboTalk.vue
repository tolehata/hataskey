<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	設定画面の欄から送った HATabo の会話。会話・同意・ロール・回数の上限・記録・動作モードは HATabo のページと同じ物を使う。
	変更は設定画面の変更の器で行い、ほかのサーバーに送る項目は「反映」の帯にためる。同意と動作モードの変更は HATabo のページで行う
-->
<template>
<div :class="$style.root" data-hatabo-talk>
	<p v-if="needConsent" :class="$style.notice" data-hatabo-consent>
		<span>{{ copy.consent }}</span>
		<button type="button" class="_button" :class="$style.open" @click="openPage">{{ copy.openHatabo }}<i class="ti ti-external-link" aria-hidden="true"></i></button>
	</p>
	<p v-else-if="error" role="alert" :class="$style.notice">{{ error }}</p>
	<HataboLog v-if="consent" compact motion :conversation="conversation" :input="input" :only="sentHere"/>
	<p v-if="consent && mode" :class="$style.mode" data-hatabo-mode>
		<span>{{ hatabo.mode }}</span><b>{{ mode === 'auto' ? hatabo.auto : hatabo.approval }}</b>
	</p>
</div>
</template>

<script lang="ts" setup>
import { inject, ref, watch } from 'vue';
import type { HataboInput } from '@/hatabo/HataboLog.vue';
import type { Resolver, SettingHost } from '@/hatabo/types.js';
import HataboLog from '@/hatabo/HataboLog.vue';
import { useConversation } from '@/hatabo/conversation.js';
import { rememberSent, sentHere } from './hatabo-visit.js';
import { settingChangerKey } from '@/settings/change.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

const props = defineProps<{
	/** 送る依頼。新しい物が来るたびに送る */
	request: { text: string } | null;
	/** 設定画面の欄 */
	field: HataboInput;
}>();

const emit = defineEmits<{
	/** 依頼を受け付けたか */
	done: [accepted: boolean];
}>();

const copy = i18n.ts._hata._settingsHub._search;
const hatabo = i18n.ts._hata._hatabo;
const changer = inject(settingChangerKey, null);
// 設定画面の中なら、変更は画面と同じ器で行い、ほかのサーバーに送る項目は帯にためる
const host: SettingHost = changer != null ? { changer, staged: true } : {};
const resolver: Resolver = async (d, ctx) => (await import('@/hatabo/resolve.js')).resolveRequest(d, { ...ctx, settingHost: host });
const conversation = useConversation(resolver, () => {});
const { consent, mode, error } = conversation;
// この会話はこの欄だけの物なので、動き出した依頼はみな、この欄から始めた物。
// 欄から送った物だけでなく、会話の中で候補を選ぶ・提案を押す・止めたあとに送り直す依頼も覚えて出す
watch(conversation.active, line => rememberSent(line ?? undefined), { flush: 'sync' });
const needConsent = ref(false);
const input: HataboInput = {
	focus: () => props.field.focus(),
	stop: () => conversation.stop(),
	fill: (message, edit) => props.field.fill(message, edit),
	canLeaveInput: () => props.field.canLeaveInput(),
};

let loading: Promise<void> | null = null;

/** 同意・動作モード・履歴を読む。重ねて呼んでも 1 回にする */
function load(): Promise<void> {
	return loading ??= conversation.initialize().finally(() => { loading = null; });
}

async function take(text: string): Promise<void> {
	// 同意していなければ読み直す（HATabo のページで同意してから、もう一度送ったとき）
	if (!consent.value || mode.value == null) await load();
	if (!consent.value) {
		needConsent.value = error.value === '';
		emit('done', false);
		return;
	}
	needConsent.value = false;
	// 承認の形では、send は利用者が承認するまで終わらない。受け付けた時点で欄を空け、会話（承認のカード）を見せる
	let accepted = false;
	const sent = await conversation.send(text, { accepted: () => {
		accepted = true;
		emit('done', true);
	} });
	if (!accepted) emit('done', !!sent);
}

watch(() => props.request, request => {
	if (request != null) void take(request.text);
	else void load();
}, { immediate: true });

function openPage(): void {
	os.pageWindow('/hatabo');
}
</script>

<style lang="scss" module>
.root {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 8px;
	min-width: 0;
	// 欄の顔の右から始める（モックの形）
	margin-left: calc(var(--hf, 0px) + 12px);
}

.notice {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	margin: 0;
	padding: 12px 14px;
	border: 1px solid var(--hl-line2);
	border-radius: 16px;
	color: var(--hl-text);
	font-size: 13.5px;
	line-height: 1.6;
	word-break: auto-phrase;
	line-break: strict;
	text-wrap: pretty;
}

.open {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-height: 36px;
	padding: 0 14px;
	border: 1px solid var(--hl-line2);
	border-radius: 18px;
	font-size: 13px;

	&:hover {
		background: var(--hl-panel2);
	}
}

.mode {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: 6px;
	margin: 0;
	padding: 0 4px;
	color: var(--hl-sub);
	font-size: 12.5px;

	> b {
		color: var(--hl-text);
		font-weight: 600;
	}
}
</style>
