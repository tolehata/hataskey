<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root" data-cy-signin-page-concrnt>
	<span v-if="icon != null" :class="[$style.round, { [$style.warn]: view.kind === 'denied' }]" aria-hidden="true"><i :class="icon"></i></span>
	<!-- 画面が替わったら、ここへフォーカスを移して読み上げる -->
	<h2 v-if="title != null" ref="headEl" :class="$style.title" tabindex="-1">{{ title }}</h2>
	<p v-else ref="headEl" :class="[$style.lead, $style.alone]" tabindex="-1">{{ view.kind === 'landing-expired' ? copy.landingExpired : copy.startFailed }}</p>

	<template v-if="view.kind === 'waiting'">
		<p v-if="view.approval === 'app'" :class="$style.lead">{{ copy.waitLead }}</p>
		<ConcrntApproval :request="view.request" :remaining="view.remaining" :view="view.approval" :allowFragment="view.allowFragment">
			<template v-if="view.approval === 'qr'" #links>
				<button type="button" class="_button concrnt-approval-link" @click="emit('trouble')">{{ copy.trouble }}</button>
			</template>
		</ConcrntApproval>
		<div v-if="view.approval === 'app'" :class="$style.links">
			<button type="button" class="_button concrnt-approval-link" @click="emit('otherDevice')">{{ copy.otherDevice }}</button>
			<button type="button" class="_button concrnt-approval-link" @click="emit('trouble')">{{ copy.trouble }}</button>
		</div>
	</template>

	<template v-else-if="view.kind === 'expired' || view.kind === 'denied' || view.kind === 'start-failed'">
		<p v-if="view.kind !== 'start-failed'" :class="$style.lead">{{ view.kind === 'expired' ? copy.expiredLead : copy.refusedLead }}</p>
		<MkButton type="button" primary rounded @click="emit('retry')"><i class="ti ti-refresh"></i> {{ copy.retry }}</MkButton>
	</template>

	<template v-else-if="view.kind === 'trouble'">
		<ul :class="$style.list">
			<li>{{ copy.troubleItem1 }}</li>
			<li>{{ copy.troubleItem2 }}</li>
			<li>{{ copy.troubleItem3 }}</li>
		</ul>
		<MkButton type="button" primary rounded @click="emit('usePassword')">{{ copy.passwordLogin }} <i class="ti ti-arrow-right"></i></MkButton>
		<button type="button" class="_button concrnt-approval-link" @click="forgotPassword">{{ copy.forgotPassword }}</button>
	</template>

	<template v-else-if="view.kind === 'unlinked'">
		<ConcrntVerifiedId :ccid="view.proof.ccid" :name="view.proof.name" :domain="view.proof.domain"/>
		<div :class="$style.choices">
			<button type="button" class="_button" :class="$style.choice" @click="emit('haveAccount')">
				<i class="ti ti-login-2" aria-hidden="true"></i>
				<span><strong>{{ copy.haveAccount }}</strong><small>{{ copy.haveAccountSub }}</small></span>
				<i class="ti ti-arrow-right" aria-hidden="true"></i>
			</button>
			<button v-if="view.registration !== 'closed'" type="button" class="_button" :class="$style.choice" @click="emit('register')">
				<i :class="view.registration === 'application' ? 'ti ti-pencil' : 'ti ti-user-plus'" aria-hidden="true"></i>
				<span v-if="view.registration === 'application'"><strong>{{ copy.applyChoice }}</strong><small>{{ copy.applyChoiceSub }}</small></span>
				<span v-else><strong>{{ copy.registerChoice }}</strong><small>{{ copy.registerChoiceSub }}</small></span>
				<i class="ti ti-arrow-right" aria-hidden="true"></i>
			</button>
		</div>
		<p v-if="view.registration === 'closed'" :class="$style.small">{{ copy.closedNote }}</p>
	</template>

	<template v-else-if="view.kind === 'elsewhere'">
		<!-- ログイン先の Hataskey のアカウント。コンカレントの ID ではないので「確認済み」は付けない -->
		<ConcrntVerifiedId :name="view.user.name ?? view.user.username" :domain="`@${view.user.username}`"/>
		<p :class="$style.lead">{{ copy.elsewhereLead }}</p>
		<MkButton type="button" primary rounded @click="emit('decline')">{{ copy.noLogin }}</MkButton>
		<MkButton type="button" rounded @click="emit('confirm')">{{ copy.loginAction }}</MkButton>
	</template>

	<template v-else-if="view.kind === 'elsewhere-unlinked'">
		<p :class="$style.lead">{{ copy.elsewhereUnlinkedLead }}</p>
		<MkButton type="button" primary rounded @click="emit('retry')">{{ copy.openSignin }} <i class="ti ti-arrow-right"></i></MkButton>
		<p :class="$style.small">{{ copy.elsewhereUnlinkedNote }}</p>
	</template>

	<template v-else-if="view.kind === 'landing-expired'">
		<MkButton type="button" primary rounded @click="emit('retry')">{{ copy.openSignin }} <i class="ti ti-arrow-right"></i></MkButton>
	</template>

	<template v-else-if="view.kind === 'application-pending'">
		<ConcrntVerifiedId v-if="view.name != null || view.domain != null" :name="view.name ?? view.domain" :domain="view.name != null ? view.domain : null"/>
		<p :class="$style.lead">{{ copy.pendingLead }}</p>
	</template>

	<MkButton v-if="view.kind !== 'elsewhere' && view.kind !== 'elsewhere-unlinked' && view.kind !== 'landing-expired'" type="button" rounded @click="emit('back')"><i class="ti ti-arrow-left"></i> {{ i18n.ts.goBack }}</MkButton>
</div>
</template>

<script lang="ts">
import type * as Misskey from 'cherrypick-js';
import type { ConcrntApprovalRequest } from '@/utility/concrnt-signin/approval.js';
import type { ApprovalView } from '@/utility/concrnt-signin/approval-view.js';

export type ConcrntSigninView =
	| { kind: 'waiting'; request: ConcrntApprovalRequest; remaining: number; approval: ApprovalView; allowFragment: boolean }
	| { kind: 'expired' | 'denied' | 'trouble' | 'start-failed' }
	| { kind: 'unlinked'; proof: Misskey.entities.ConcrntProof; registration: 'application' | 'open' | 'closed' }
	| { kind: 'elsewhere'; user: { name: string | null; username: string } }
	/** landing-expired は、着地のページで期限切れ・使用済みだったとき */
	| { kind: 'elsewhere-unlinked' | 'landing-expired' }
	| { kind: 'application-pending'; name: string | null; domain: string | null };
</script>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, useTemplateRef, watch } from 'vue';
import { i18n } from '@/i18n.js';
import { useScopedPopupTheme } from '@/utility/scoped-popup-theme.js';
import MkButton from '@/components/MkButton.vue';
import ConcrntApproval from '@/components/concrnt/ConcrntApproval.vue';
import ConcrntVerifiedId from '@/components/concrnt/ConcrntVerifiedId.vue';
import '@/components/concrnt/concrnt-icon.css';

// 旗鯖fork: 「コンカレントでログイン」の画面。表示だけで、状態は持たない（ログインの窓と、アプリから戻る着地のページで使う）。
const props = defineProps<{
	view: ConcrntSigninView;
}>();

const emit = defineEmits<{
	(ev: 'back'): void;
	/** もう一度確認する。elsewhere-unlinked と landing-expired では「ログイン画面を開く」 */
	(ev: 'retry'): void;
	(ev: 'usePassword'): void;
	(ev: 'haveAccount'): void;
	(ev: 'register'): void;
	(ev: 'confirm'): void;
	(ev: 'decline'): void;
	/** 「別の端末で承認する」。同じ要求のまま QR に替える */
	(ev: 'otherDevice'): void;
	(ev: 'trouble'): void;
}>();

const popup = useScopedPopupTheme();
const copy = i18n.ts._hata._concrnt._signin;

const title = computed<string | null>(() => {
	switch (props.view.kind) {
		case 'waiting': return props.view.approval === 'qr' ? copy.qrTitle : copy.waitTitle;
		case 'expired': return copy.expiredTitle;
		case 'denied': return copy.refusedTitle;
		case 'trouble': return copy.trouble;
		case 'unlinked': return copy.unlinkedTitle;
		case 'elsewhere': return copy.elsewhereTitle;
		case 'elsewhere-unlinked': return copy.elsewhereUnlinkedTitle;
		case 'application-pending': return copy.pendingTitle;
		default: return null; // start-failed と landing-expired は 1 文だけなので見出しを付けない
	}
});

const icon = computed<string | null>(() => {
	switch (props.view.kind) {
		case 'waiting': return props.view.approval === 'qr' ? null : 'concrnt-logo';
		case 'landing-expired':
		case 'expired': return 'ti ti-clock';
		case 'denied': return 'ti ti-shield-x';
		case 'start-failed':
		case 'elsewhere-unlinked': return 'ti ti-alert-triangle';
		case 'application-pending': return 'ti ti-hourglass';
		default: return null;
	}
});

const headEl = useTemplateRef<HTMLElement>('headEl');

function focusHead(): void {
	headEl.value?.focus({ preventScroll: true });
}

onMounted(focusHead);
// 同じ種類の画面でも、新しく届いたら移す（もう一度確認して、また始められなかったときなど）。
// 承認待ちは 1 秒ごとに届くので、見出しが替わったときだけにし、残り時間が進むだけでは動かさない。
watch(() => props.view.kind === 'waiting' ? title.value : props.view, focusHead, { flush: 'post' });

function forgotPassword(): void {
	const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkForgotPassword.vue')), {}, {
		closed: () => dispose(),
	});
}
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 14px;
	min-height: 336px;
	text-align: center;
	word-break: auto-phrase;
	line-break: strict;

	> p {
		margin: 0;
	}
}

.round {
	display: grid;
	place-items: center;
	width: 64px;
	height: 64px;
	border-radius: 50%;
	font-size: 26px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);

	> :global(.concrnt-logo) {
		width: 34px;
		height: 34px;
	}

	&.warn {
		background: color-mix(in srgb, var(--MI_THEME-warn) 16%, transparent);
		color: color-mix(in srgb, var(--MI_THEME-warn) 78%, #000);
	}
}

.title {
	margin: 0;
	font-size: 1.1em;
	font-weight: bold;
	line-height: 1.5;
	text-wrap: balance;
}

.title,
.lead {
	outline: none;
}

.lead {
	font-size: .9em;
	line-height: 1.7;
	opacity: .8;
	text-wrap: pretty;
}

/* 見出しの代わりの 1 文。「もう一度」の途中で折り返さないようにそろえる */
.alone {
	text-wrap: balance;
}

.small {
	font-size: .8em;
	line-height: 1.65;
	opacity: .72;
	text-wrap: pretty;
}

.links {
	display: flex;
	flex-direction: column;
	align-items: center;
}

.list {
	margin: 0;
	padding: 12px 16px 12px 32px;
	border-radius: 14px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 5%, transparent);
	text-align: left;
	font-size: .85em;
	line-height: 1.75;

	> li + li {
		margin-top: 6px;
	}
}

.choices {
	display: flex;
	flex-direction: column;
	gap: 8px;
	width: 100%;
}

/* 登録の窓（MkSignupBranchDialog）の選択と同じ形 */
.choice {
	display: flex;
	align-items: center;
	gap: 13px;
	width: 100%;
	box-sizing: border-box;
	padding: 14px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 16px;
	background: var(--MI_THEME-panel);
	text-align: left;

	> i:first-child {
		flex: none;
		padding: 10px;
		border-radius: 12px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-size: 18px;
	}

	> span {
		flex: 1;
		min-width: 0;
	}

	strong,
	small {
		display: block;
		line-height: 1.6;
	}

	small {
		opacity: .7;
		font-size: .82em;
	}

	&:hover {
		border-color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-accent);
		outline-offset: 2px;
	}
}
</style>
