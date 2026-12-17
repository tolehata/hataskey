<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="concrnt-approval" :data-compact="compact ? 'true' : undefined">
	<!-- 枠の大きさは、読み込む前も、読み込めなかったときも同じ -->
	<div v-if="view === 'qr'" class="concrnt-approval-qr" :data-failed="qrFailed ? 'true' : undefined">
		<img v-if="qrSrc != null" :src="qrSrc" :alt="copy.qrAlt">
		<p v-else-if="qrFailed" role="alert">{{ copy.qrFailed }}</p>
	</div>
	<template v-if="view !== 'app'">
		<p class="concrnt-approval-lead">{{ copy.emojiLead }}</p>
		<p class="concrnt-approval-emoji" role="img" :aria-label="emojiLabel">
			<span v-for="(e, i) in emojis" :key="i" aria-hidden="true">{{ e }}</span>
		</p>
	</template>
	<!-- concrnt-auth:// は OS が開く普通のリンクにする。クリックの処理もつけず、書き換えない。 -->
	<a v-if="view !== 'qr' || qrFailed" class="concrnt-approval-open" :href="openUri"><i class="ti ti-external-link" aria-hidden="true"></i>{{ copy.openApp }}</a>
	<!-- 残り時間は 1 秒ごとに変わるので aria-live には入れない -->
	<span v-if="showWait" class="concrnt-approval-wait">{{ copyX.waiting({ time }) }}</span>
	<p v-else-if="view === 'app-emoji'" class="concrnt-approval-note">{{ copy.appReturnNote }}</p>
	<div v-if="showOpenHere || $slots.links" class="concrnt-approval-links">
		<a v-if="showOpenHere" class="concrnt-approval-link" :href="request.fragmentUri">{{ copy.openHere }}</a>
		<!-- 隣に並べるリンク（ログインの窓の「アプリで承認できない場合」） -->
		<slot name="links"></slot>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, shallowRef, watch } from 'vue';
import { getEmojiName } from '@@/js/emojilist.js';
import type { ConcrntApprovalRequest } from '@/utility/concrnt-signin/approval.js';
import type { ApprovalView } from '@/utility/concrnt-signin/approval-view.js';
import { qrOptions } from '@/utility/qr-code.js';
import { i18n } from '@/i18n.js';
import type { qrcode as createQr } from 'etiket/qr';
import './concrnt-signin.css';

// 旗鯖fork: コンカレントのアプリでの承認待ち（QR・絵文字・残り時間・アプリを開く）。ログイン・申請・設定で使う。
const props = defineProps<{
	request: ConcrntApprovalRequest;
	/** 残り秒数 */
	remaining: number;
	view: ApprovalView;
	/** qr のとき、QR の下に「この端末のアプリで開く」を出す */
	allowFragment?: boolean;
	compact?: boolean;
}>();

const copy = i18n.ts._hata._concrnt._signin;
const copyX = i18n.tsx._hata._concrnt._signin;

// ZWJ や異体字セレクタ付きの絵文字（🐿️・☀️ など）も 1 個として分ける
const emojis = computed(() => {
	const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
	return [...seg.segment(props.request.displayCode)].map(s => s.segment).filter(s => s.trim() !== '');
});
const emojiLabel = computed(() => `${copy.emojiLabel}: ${emojis.value.map(e => getEmojiName(e)).join(', ')}`);

// QR を作る部品は大きく、この画面はログインの窓からだれもが最初に読み込むので、QR を出すときに読み込む
const qrcode = shallowRef<typeof createQr | null>(null);
const qrFailed = shallowRef(false);
watch(() => props.view === 'qr', async shown => {
	if (!shown || qrcode.value != null) return;
	qrFailed.value = false;
	try {
		qrcode.value = (await import('etiket/qr')).qrcode;
	} catch {
		qrFailed.value = true;
	}
}, { immediate: true });

// 白地に黒（暗いテーマでも読み取れるようにする）。QR に載せるのは postUri だけ。
const qrSrc = computed(() => qrcode.value == null ? null : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qrcode.value(props.request.postUri, {
	...qrOptions,
	// モックの qr.svg と同じ四角いマス。まわりの白（静かな帯）は 4 マス取る。
	margin: 4,
	dotType: 'square',
	corners: undefined,
	color: '#111',
	background: '#fff',
})));

// app と、QR を読み込めなかったときは fragment（開いたこの端末でそのまま戻る）、ほかは post
const openUri = computed(() => props.view !== 'app-emoji' ? (props.request.fragmentUri ?? props.request.postUri) : props.request.postUri);

const showOpenHere = computed(() => props.view === 'qr' && !qrFailed.value && props.allowFragment === true && props.request.fragmentUri != null);
const showWait = computed(() => props.view === 'qr' || (props.view === 'app-emoji' && props.compact === true));
const time = computed(() => `${Math.floor(props.remaining / 60)}:${String(props.remaining % 60).padStart(2, '0')}`);
</script>
