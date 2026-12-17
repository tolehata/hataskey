<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section ref="rootEl" :class="$style.root">
	<!-- 見出しは、ほかの段と同じ見た目で親が描く -->
	<slot name="head" :title="head.title" :lead="head.lead" :optional="view !== 'waiting' && view !== 'linked'"></slot>

	<template v-if="view === 'linked' && account != null">
		<ConcrntVerifiedId :ccid="account.ccid" :name="account.name" :domain="account.domain"/>
		<div :class="$style.hint"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ copy.applyLinkedHint }}</span></div>
		<div><button type="button" class="_button concrnt-approval-link" @click="emit('unlink')">{{ copy.applyUnlink }}</button></div>
	</template>

	<div v-else-if="view === 'waiting' && approval.request.value != null" :class="[$style.box, $style.compact]">
		<ConcrntApproval :request="approval.request.value" :remaining="approval.remaining.value" :view="waitView" compact>
			<template #links><button type="button" class="_button concrnt-approval-link" @click="approval.stop()">{{ i18n.ts.cancel }}</button></template>
		</ConcrntApproval>
	</div>

	<template v-else-if="notice != null">
		<!-- 同じ理由が続いても読み上げられるように、失敗のたびに作り直す -->
		<div :key="failures" role="alert" :class="[$style.alert, { [$style.long]: problem === 'taken', [$style.longOnPhone]: problem === 'denied' }]"><i class="ti ti-alert-triangle" aria-hidden="true"></i><span><strong v-if="notice.title">{{ notice.title }}</strong>{{ notice.text }}</span></div>
		<div :class="$style.row"><MkButton primary rounded :wait="starting" @click="begin">{{ problem === 'taken' ? copy.applyAnotherAccount : copy.retry }}</MkButton></div>
	</template>

	<div v-else :class="$style.box">
		<span class="concrnt-round" aria-hidden="true"><i class="concrnt-logo"></i></span>
		<p>{{ copy.applyLinkBox }}</p>
		<MkButton primary rounded :wait="starting" @click="begin">{{ copy.applyLinkAction }}</MkButton>
	</div>
</section>
</template>

<script lang="ts">
/** 連携できなかった理由。ticket-expired と、送信で分かった taken は、申請の画面（親）が入れる */
export type ConcrntApplyProblem = 'denied' | 'taken' | 'request-expired' | 'start-failed' | 'ticket-expired';
</script>

<script lang="ts" setup>
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import MkButton from '@/components/MkButton.vue';
import ConcrntApproval from '@/components/concrnt/ConcrntApproval.vue';
import ConcrntVerifiedId from '@/components/concrnt/ConcrntVerifiedId.vue';
import { useConcrntApproval } from '@/utility/concrnt-signin/approval.js';
import { approvalView } from '@/utility/concrnt-signin/approval-view.js';
import { deviceKind } from '@/utility/device-kind.js';
import { isHataPwaStandalone } from '@/utility/hata-pwa-suggest.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { focusRegistrationElement } from '@/utility/registration-consent.js';
import { i18n } from '@/i18n.js';
import '@/components/concrnt/concrnt-icon.css';

// 旗鯖fork: 登録申請の、コンカレントのアカウントと連携する段（任意）。
// 段を離れるとこの部品ごと消えるので、承認待ちの取得と pollToken もそこで終わる。引換券は親だけが持つ。
const props = defineProps<{
	/** 確認済みのアカウント */
	account: Pick<Misskey.entities.ConcrntProof, 'ccid' | 'name' | 'domain'> | null;
}>();

const problem = defineModel<ConcrntApplyProblem | null>('problem', { required: true });

const emit = defineEmits<{
	(ev: 'verified', proof: Misskey.entities.ConcrntProof): void;
	(ev: 'unlink'): void;
	/** このサーバーでは使えなくなった */
	(ev: 'unavailable'): void;
}>();

const copy = i18n.ts._hata._concrnt._signin;
const rootEl = useTemplateRef<HTMLElement>('rootEl');
const waitView = approvalView({ purpose: 'apply', mobile: deviceKind !== 'desktop', standalone: isHataPwaStandalone(window) });

const approval = useConcrntApproval<Misskey.entities.SigninWithConcrntResult>({
	start: () => misskeyApi('signin-with-concrnt/start', { purpose: 'apply' }),
	poll: pollToken => misskeyApi('signin-with-concrnt/status', { pollToken }),
	onResult: res => {
		switch (res.status) {
			case 'verified': {
				const { proofToken, proofExpiresAt, ccid, name, domain } = res;
				emit('verified', { proofToken, proofExpiresAt, ccid, name, domain });
				break;
			}
			case 'denied':
			case 'taken':
				problem.value = res.status;
				break;
			// ほかの結果は、申請の承認待ちには来ない
			default: problem.value = 'start-failed';
		}
	},
	onError: err => {
		switch ((err as { id?: unknown } | null | undefined)?.id) {
			case '844e17d8-d336-4e51-b4c8-261573aec72c': // CONCRNT_REQUEST_EXPIRED
				problem.value = 'request-expired';
				break;
			case 'b15a57c7-50dd-474d-a475-1e964d32878b': // CONCRNT_SIGNIN_UNAVAILABLE
				emit('unavailable');
				break;
			// 回数の制限など。「時間をおいて、もう一度お試しください。」で終える
			default: problem.value = 'start-failed';
		}
	},
});

const starting = computed(() => approval.phase.value === 'starting');
const view = computed<'linked' | 'waiting' | 'problem' | 'start'>(() => {
	if (props.account != null) return 'linked';
	if (approval.phase.value === 'waiting') return 'waiting';
	return problem.value != null ? 'problem' : 'start';
});

const head = computed<{ title: string; lead: string | null }>(() => {
	switch (view.value) {
		case 'linked': return { title: copy.applyLinkedTitle, lead: copy.applyLinkedLead };
		case 'waiting': return { title: copy.waitTitle, lead: waitView === 'qr' ? copy.applyScanLead : null };
		default: return { title: copy.applyLinkTitle, lead: copy.applyLinkLead };
	}
});

const notice = computed<{ title?: string; text: string } | null>(() => {
	switch (problem.value) {
		case 'denied': return { title: copy.linkRefusedTitle, text: copy.applyRefusedLead };
		case 'taken': return { text: copy.applyTaken };
		case 'request-expired': return { title: copy.expiredTitle, text: copy.expiredLead };
		case 'ticket-expired': return { text: copy.applyTicketExpired };
		case 'start-failed': return { text: copy.startFailed };
		default: return null;
	}
});

/** 始められずに終わった回数。理由も画面も前と同じことがあるので、知らせとフォーカスはこれで動かす */
const failures = ref(0);

// 始め直す間は前の理由を残し、承認待ちになったら消す。API が答えずに終わったときは、ここで理由を入れる
watch(approval.phase, phase => {
	if (phase === 'waiting') problem.value = null;
	else if (phase === 'expired') problem.value = 'request-expired';
	else if (phase === 'start-failed') {
		problem.value = 'start-failed';
		failures.value++;
	}
}, { flush: 'sync' });

// 画面が替わると押したボタンが消え、始めている間はボタンが押せなくなってフォーカスが外れるので、見出しへ移す。段を開いたときは親が移す
watch([view, failures], async () => {
	await nextTick();
	focusRegistrationElement(rootEl.value?.querySelector<HTMLElement>('h2'), { scrollToTop: true });
}, { flush: 'post' });

function begin(): void {
	if (!starting.value) void approval.begin();
}
</script>

<style lang="scss" module>
.root {
	word-break: auto-phrase;
	line-break: strict;

	> h2 {
		text-wrap: balance;
	}

	p,
	.hint {
		text-wrap: pretty;
	}
}

.box {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12px;
	padding: 20px 16px;
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 14%, transparent);
	border-radius: 16px;
	text-align: center;

	> p {
		margin: 0;
		font-size: .9em;
		line-height: 1.7;
		opacity: .8;
	}
}

.compact {
	padding: 16px 14px;
}

.row {
	display: flex;
	justify-content: center;
}

.hint {
	display: flex;
	gap: 6px;
	font-size: .85em;
	line-height: 1.65;
	opacity: .8;

	> i {
		flex: none;
		margin-top: .25em;
	}
}

.alert {
	display: flex;
	gap: 8px;
	padding: 12px 14px;
	border-radius: 14px;
	background: color-mix(in srgb, var(--MI_THEME-warn) 13%, transparent);
	font-size: .88em;
	line-height: 1.65;
	/* 「もう一度」の途中で折り返さないようにそろえる */
	text-wrap: balance;

	> i {
		flex: none;
		margin-top: .25em;
		color: color-mix(in srgb, var(--MI_THEME-warn) 78%, #000);
	}

	strong {
		display: block;
	}

	/* 何行にもなる文は、行をそろえると幅が余りすぎる */
	&.long {
		text-wrap: pretty;
	}

	&.longOnPhone {
		@media (max-width: 500px) {
			text-wrap: pretty;
		}
	}
}
</style>
