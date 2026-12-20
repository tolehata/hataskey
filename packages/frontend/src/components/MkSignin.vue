<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.signinRoot">
	<Transition
		mode="out-in"
		:enterActiveClass="$style.transition_enterActive"
		:leaveActiveClass="$style.transition_leaveActive"
		:enterFromClass="$style.transition_enterFrom"
		:leaveToClass="$style.transition_leaveTo"

		:inert="waiting"
	>
		<!-- 1. 外部サーバーへの転送・username入力・パスキー -->
		<XInput
			v-if="page === 'input'"
			key="input"
			:message="message"
			:openOnRemote="openOnRemote"
			:initialUsername="initialUsername"
			:linkProof="linkProof"

			@usernameSubmitted="onUsernameSubmitted"
			@passkeyClick="onPasskeyLogin"
			@concrntClick="startConcrnt"
		/>

		<!-- 2. パスワード入力 -->
		<XPassword
			v-else-if="page === 'password'"
			key="password"
			ref="passwordPageEl"

			:user="userInfo!"
			:needCaptcha="needCaptcha"

			@passwordSubmitted="onPasswordSubmitted"
			@back="page = 'input'"
		/>

		<!-- 3. ワンタイムパスワード -->
		<XTotp
			v-else-if="page === 'totp'"
			key="totp"

			:verifiedBy="concrntSecondFactor != null ? 'concrnt' : undefined"

			@totpSubmitted="onTotpSubmitted"
		/>

		<!-- 4. パスキー -->
		<XPasskey
			v-else-if="page === 'passkey'"
			key="passkey"

			:credentialRequest="credentialRequest!"
			:isPerformingPasswordlessLogin="doingPasskeyFromInputPage"
			:verifiedBy="concrntSecondFactor != null ? 'concrnt' : undefined"
			:renewRequest="concrntSecondFactor != null ? renewConcrntPasskey : undefined"

			@done="onPasskeyDone"
			@useTotp="onUseTotp"
		/>

		<!-- 5. 旗鯖fork: コンカレントでログイン -->
		<XConcrnt
			v-else-if="page === 'concrnt' && concrntView != null"
			key="concrnt"

			:view="concrntView"

			@back="onConcrntBack"
			@retry="startConcrnt"
			@usePassword="backToInput"
			@haveAccount="onConcrntHaveAccount"
			@register="onConcrntRegister"
			@otherDevice="concrntApprovalView = 'qr'"
			@trouble="concrntTrouble = true"
		/>
	</Transition>
	<div v-if="waiting" :class="$style.waitingRoot">
		<MkLoading/>
	</div>
</div>
</template>

<script lang="ts">
// 旗鯖fork: 窓の高さの上限を替える画面（コンカレントの QR と未連携・未連携から続けるログイン）
export type SigninSize = 'default' | 'tall' | 'link';
// 旗鯖fork: 着地のページ（/signin/concrnt）で出た結果のうち、この部品が続きを受け持つもの
export type ConcrntResume = Extract<Misskey.entities.SigninWithConcrntResult, { status: 'second-factor' | 'unlinked' | 'application-pending' | 'denied' }>;
</script>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue';
import * as Misskey from 'cherrypick-js';
import { supported as webAuthnSupported, parseRequestOptionsFromJSON } from '@github/webauthn-json/browser-ponyfill';
import type { AuthenticationPublicKeyCredential } from '@github/webauthn-json/browser-ponyfill';
import type { OpenOnRemoteOptions } from '@/utility/please-login.js';
import type { PwResponse } from '@/components/MkSignin.password.vue';
import type { ConcrntSigninView } from '@/components/MkSignin.concrnt.vue';
import type { ApprovalView } from '@/utility/concrnt-signin/approval-view.js';
import type { HandedProof } from '@/utility/concrnt-signin/handed-proof.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { showSuspendedDialog } from '@/utility/show-suspended-dialog.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { useScopedPopupTheme } from '@/utility/scoped-popup-theme.js';

import XInput from '@/components/MkSignin.input.vue';
import XPassword from '@/components/MkSignin.password.vue';
import XTotp from '@/components/MkSignin.totp.vue';
import XPasskey from '@/components/MkSignin.passkey.vue';
import XConcrnt from '@/components/MkSignin.concrnt.vue';
import { login } from '@/accounts.js';
import { instance } from '@/instance.js';
import { deviceKind } from '@/utility/device-kind.js';
import { isHataPwaStandalone } from '@/utility/hata-pwa-suggest.js';
import { useConcrntApproval } from '@/utility/concrnt-signin/approval.js';
import { approvalView } from '@/utility/concrnt-signin/approval-view.js';
import { canUseHandedProof } from '@/utility/concrnt-signin/handed-proof.js';
import { forgetBrowserToken, rememberBrowserToken } from '@/utility/concrnt-signin/browser-token.js';
import { bindPendingLink, clearPendingLink, savePendingLink } from '@/utility/concrnt-signin/pending-link.js';

const popup = useScopedPopupTheme();

const emit = defineEmits<{
	(ev: 'login', v: Misskey.entities.SigninFlowResponse & { finished: true }): void;
	// 旗鯖fork: 未連携の画面から登録の窓を開いた
	(ev: 'signupOpened'): void;
	// 旗鯖fork: その登録の窓が閉じた。applied は、申請を受け付けたか
	(ev: 'signupClosed', applied: boolean): void;
	// 旗鯖fork: 「アカウントを追加」で未連携の画面から登録へ進む。登録の窓は、アカウントを加える側が開く
	(ev: 'signupToAdd', concrnt: HandedProof | undefined): void;
	(ev: 'sizeChange', v: SigninSize): void;
}>();

const props = withDefaults(defineProps<{
	autoSet?: boolean;
	message?: string,
	openOnRemote?: OpenOnRemoteOptions,
	initialUsername?: string;
	// 旗鯖fork: コンカレントのアプリから別のタブに戻ったとき、切り替えるか、加えるだけか
	concrntMode?: 'switch' | 'add';
	// 旗鯖fork: 着地のページで使うとき、この結果の続きから始める
	concrntResume?: ConcrntResume;
}>(), {
	autoSet: false,
	message: '',
	openOnRemote: undefined,
	initialUsername: undefined,
	concrntMode: 'switch',
	concrntResume: undefined,
});

const page = ref<'input' | 'password' | 'totp' | 'passkey' | 'concrnt'>('input');
const waiting = ref(false);

const passwordPageEl = useTemplateRef('passwordPageEl');
const needCaptcha = ref(false);

const userInfo = ref<null | Misskey.entities.UserDetailed>(null);
const password = ref('');

//#region Passkey Passwordless
const credentialRequest = shallowRef<CredentialRequestOptions | null>(null);
const passkeyContext = ref('');
const doingPasskeyFromInputPage = ref(false);

type BrowserCredentialRequest = Parameters<typeof parseRequestOptionsFromJSON>[0];

function parsePasskeyRequest(option: Misskey.entities.SigninWithPasskeyInitResponse['option']): CredentialRequestOptions {
	return parseRequestOptionsFromJSON({
		publicKey: option as unknown as BrowserCredentialRequest['publicKey'],
	});
}

function serializePasskeyCredential(credential: AuthenticationPublicKeyCredential): NonNullable<Misskey.entities.SigninFlowRequest['credential']> {
	// サーバー側とブラウザー側で WebAuthn JSON の型パッケージが異なるが、転送するJSON形状は同じ。
	return credential.toJSON() as unknown as NonNullable<Misskey.entities.SigninFlowRequest['credential']>;
}

function onPasskeyLogin(): void {
	if (webAuthnSupported()) {
		doingPasskeyFromInputPage.value = true;
		waiting.value = true;
		misskeyApi('signin-with-passkey', {})
			.then((response) => {
				const res = response as Misskey.entities.SigninWithPasskeyInitResponse;
				passkeyContext.value = res.context ?? '';
				credentialRequest.value = parsePasskeyRequest(res.option);

				page.value = 'passkey';
				waiting.value = false;
			})
			.catch(onSigninApiError);
	}
}

function onPasskeyDone(credential: AuthenticationPublicKeyCredential): void {
	waiting.value = true;

	// 旗鯖fork: コンカレントで確認したあとの二要素認証
	if (concrntSecondFactor.value != null) {
		submitConcrntSecondFactor(concrntSecondFactor.value, { credential: serializePasskeyCredential(credential) });
		return;
	}

	if (doingPasskeyFromInputPage.value) {
		const linking = linkProof.value != null;
		misskeyApi('signin-with-passkey', {
			credential: serializePasskeyCredential(credential),
			context: passkeyContext.value,
		}).then(async (response) => {
			const res = response as Misskey.entities.SigninWithPasskeyResponse;
			if (res.signinResponse == null) {
				onSigninApiError();
				return;
			}
			// 旗鯖fork: 未連携の画面から続けるログイン
			if (linking) {
				await continueToLink(res.signinResponse);
				return;
			}
			emit('login', res.signinResponse);
			onLoginSucceeded(res.signinResponse);
		}).catch(onSigninApiError);
	} else if (userInfo.value != null) {
		tryLogin({
			username: userInfo.value.username,
			password: password.value,
			credential: serializePasskeyCredential(credential),
		});
	}
}

function onUseTotp(): void {
	page.value = 'totp';
}
//#endregion

async function onUsernameSubmitted(username: string) {
	waiting.value = true;

	userInfo.value = await misskeyApi('users/show', {
		username,
	}).catch(() => null);

	await tryLogin({
		username,
	});
}

async function onPasswordSubmitted(pw: PwResponse) {
	waiting.value = true;
	password.value = pw.password;

	if (userInfo.value == null) {
		await os.alert({
			type: 'error',
			title: i18n.ts.noSuchUser,
			text: i18n.ts.signinFailed,
		}, popup);
		waiting.value = false;
		return;
	} else {
		await tryLogin({
			username: userInfo.value.username,
			password: pw.password,
			'hcaptcha-response': pw.captcha.hCaptchaResponse,
			'm-captcha-response': pw.captcha.mCaptchaResponse,
			'g-recaptcha-response': pw.captcha.reCaptchaResponse,
			'turnstile-response': pw.captcha.turnstileResponse,
			'testcaptcha-response': pw.captcha.testcaptchaResponse,
		});
	}
}

async function onTotpSubmitted(token: string) {
	waiting.value = true;

	// 旗鯖fork: コンカレントで確認したあとの二要素認証
	if (concrntSecondFactor.value != null) {
		await submitConcrntSecondFactor(concrntSecondFactor.value, { token });
		return;
	}

	if (userInfo.value == null) {
		await os.alert({
			type: 'error',
			title: i18n.ts.noSuchUser,
			text: i18n.ts.signinFailed,
		}, popup);
		waiting.value = false;
		return;
	} else {
		await tryLogin({
			username: userInfo.value.username,
			password: password.value,
			token,
		});
	}
}

async function tryLogin(req: Partial<Misskey.entities.SigninFlowRequest>): Promise<Misskey.entities.SigninFlowResponse> {
	const _req = {
		username: req.username ?? userInfo.value?.username,
		...req,
	};

	function assertIsSigninFlowRequest(x: Partial<Misskey.entities.SigninFlowRequest>): x is Misskey.entities.SigninFlowRequest {
		return x.username != null;
	}

	if (!assertIsSigninFlowRequest(_req)) {
		throw new Error('Invalid request');
	}

	const linking = linkProof.value != null;
	return await misskeyApi('signin-flow', _req).then(async (res) => {
		if (res.finished) {
			// 旗鯖fork: 未連携の画面から続けるログイン
			if (linking) {
				await continueToLink(res);
				return res;
			}
			emit('login', res);
			await onLoginSucceeded(res);
		} else {
			switch (res.next) {
				case 'captcha': {
					needCaptcha.value = true;
					page.value = 'password';
					break;
				}
				case 'password': {
					needCaptcha.value = false;
					page.value = 'password';
					break;
				}
				case 'totp': {
					page.value = 'totp';
					break;
				}
				case 'passkey': {
					if (webAuthnSupported()) {
						credentialRequest.value = parsePasskeyRequest(res.authRequest);
						page.value = 'passkey';
					} else {
						page.value = 'totp';
					}
					break;
				}
			}

			if (doingPasskeyFromInputPage.value === true) {
				doingPasskeyFromInputPage.value = false;
				page.value = 'input';
				password.value = '';
			}
			passwordPageEl.value?.resetCaptcha();
			nextTick(() => {
				waiting.value = false;
			});
		}
		return res;
	}).catch((err) => {
		onSigninApiError(err);
		return Promise.reject(err);
	});
}

async function onLoginSucceeded(res: Misskey.entities.SigninFlowResponse & { finished: true }) {
	if (props.autoSet) {
		await login(res.i);
	}
}

function onSigninApiError(err?: any): void {
	const id = err?.id ?? null;

	switch (id) {
		case '6cc579cc-885d-43d8-95c2-b8c7fc963280': {
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts.noSuchUser,
			}, popup);
			break;
		}
		case '932c904e-9460-45b7-9ce6-7ed33be7eb2c': {
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts.incorrectPassword,
			}, popup);
			break;
		}
		case 'e03a5f46-d309-4865-9b69-56282d94e1eb': {
			showSuspendedDialog(popup);
			break;
		}
		case '22d05606-fbcf-421a-a2db-b32610dcfd1b': {
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts.rateLimitExceeded,
			}, popup);
			break;
		}
		case 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f': {
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts.incorrectTotp,
			}, popup);
			break;
		}
		case '36b96a7d-b547-412d-aeed-2d611cdc8cdc': {
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts.unknownWebAuthnKey,
			}, popup);
			break;
		}
		case '93b86c4b-72f9-40eb-9815-798928603d1e': {
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts.passkeyVerificationFailed,
			}, popup);
			break;
		}
		case 'b18c89a7-5b5e-4cec-bb5b-0419f332d430': {
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts.passkeyVerificationFailed,
			}, popup);
			break;
		}
		case '2d84773e-f7b7-4d0b-8f72-bb69b584c912': {
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts.passkeyVerificationSucceededButPasswordlessLoginDisabled,
			}, popup);
			break;
		}
		default: {
			console.error(err);
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: JSON.stringify(err),
			}, popup);
		}
	}

	if (doingPasskeyFromInputPage.value === true) {
		doingPasskeyFromInputPage.value = false;
		page.value = 'input';
		password.value = '';
	}
	passwordPageEl.value?.resetCaptcha();
	nextTick(() => {
		waiting.value = false;
	});
}

//#region 旗鯖fork: コンカレントでログイン
// pollToken・引換券・browserToken は、ログにも画面の文にも出さない。窓を閉じる・戻ると捨てる。
const concrntApprovalView = ref<ApprovalView>('qr');
/** 「アプリで承認できない場合」を開いている。その間も承認は待つ */
const concrntTrouble = ref(false);
/** 承認待ち以外の画面 */
const concrntOutcome = shallowRef<ConcrntSigninView | null>(null);
/** 二要素認証の続きの引換券。あるときだけ、確認コードとパスキーを second-factor へ送る */
const concrntSecondFactor = ref<string | null>(null);
/** 未連携の画面から続けるログインで、連携する予定のアカウント */
const linkProof = shallowRef<Misskey.entities.ConcrntProof | null>(null);
let linkHandedOver = false;
let concrntCancelled = false;

const approval = useConcrntApproval<Misskey.entities.SigninWithConcrntResult>({
	start: async () => {
		const req = await misskeyApi('signin-with-concrnt/start', {
			purpose: 'signin',
			mode: props.concrntMode,
			returnTo: window.location.pathname + window.location.search + window.location.hash,
		});
		if (!concrntCancelled && req.fragmentUri != null && req.browserToken != null) rememberBrowserToken(req.fragmentUri, req.browserToken, req.exp);
		return req;
	},
	poll: pollToken => misskeyApi('signin-with-concrnt/status', { pollToken }),
	onResult: onConcrntResult,
	onError: onConcrntError,
});

const concrntView = computed<ConcrntSigninView | null>(() => {
	if (concrntTrouble.value) return { kind: 'trouble' };
	if (concrntOutcome.value != null) return concrntOutcome.value;
	if (approval.phase.value === 'expired' || approval.phase.value === 'start-failed') return { kind: approval.phase.value };
	if (approval.request.value == null) return null;
	return {
		kind: 'waiting',
		request: approval.request.value,
		remaining: approval.remaining.value,
		approval: concrntApprovalView.value,
		allowFragment: deviceKind === 'desktop',
	};
});

const signinSize = computed<SigninSize>(() => {
	if (linkProof.value != null) return 'link';
	const view = page.value === 'concrnt' ? concrntView.value : null;
	return view?.kind === 'unlinked' || (view?.kind === 'waiting' && view.approval === 'qr') ? 'tall' : 'default';
});
watch(signinSize, size => emit('sizeChange', size));

function stopConcrnt(): void {
	const uri = approval.request.value?.fragmentUri;
	if (uri != null) forgetBrowserToken(uri);
	approval.stop();
}

/** 承認待ちを止め、置いた値も消す。次の画面に移るまでは、今の画面を残す */
function freezeConcrnt(): void {
	concrntOutcome.value = concrntView.value;
	stopConcrnt();
}

/** ログインまで進まずに終わるとき、設定のタブへの引き継ぎを消す */
function dropPendingLink(): void {
	if (linkProof.value != null && !linkHandedOver) clearPendingLink();
}

function resetConcrnt(): void {
	stopConcrnt();
	concrntTrouble.value = false;
	concrntOutcome.value = null;
	concrntSecondFactor.value = null;
	dropPendingLink();
	linkProof.value = null;
}

function backToInput(): void {
	resetConcrnt();
	page.value = 'input';
	waiting.value = false;
}

async function startConcrnt(): Promise<void> {
	// 押せなくなる（inert）のは描き直してからなので、それまでに続けて押されても 2 つ目は始めない
	if (approval.phase.value === 'starting') return;
	waiting.value = true;
	// 始め直す間は、今の画面（期限切れなど）を残しておく
	const before = page.value === 'concrnt' ? concrntView.value : null;
	concrntTrouble.value = false;
	concrntOutcome.value = before;
	concrntApprovalView.value = approvalView({ purpose: 'signin', mobile: deviceKind !== 'desktop', standalone: isHataPwaStandalone(window) });
	stopConcrnt();
	await approval.begin();
	if (concrntCancelled) return;
	if (concrntOutcome.value === before) concrntOutcome.value = null;
	// すぐに結果が出たときは、onConcrntResult・onConcrntError が画面を決めている
	if (approval.phase.value === 'waiting' || approval.phase.value === 'start-failed') {
		page.value = 'concrnt';
		waiting.value = false;
	}
}

function showConcrnt(view: ConcrntSigninView): void {
	stopConcrnt();
	concrntSecondFactor.value = null;
	// 「アプリで承認できない場合」を読んでいる間の期限切れは、戻ったときに見せる
	if (view.kind !== 'expired') concrntTrouble.value = false;
	concrntOutcome.value = view;
	page.value = 'concrnt';
	waiting.value = false;
}

function onConcrntBack(): void {
	if (concrntTrouble.value) concrntTrouble.value = false;
	else backToInput();
}

function onConcrntResult(res: Exclude<Misskey.entities.SigninWithConcrntResult, { status: 'pending' }>): void {
	switch (res.status) {
		case 'signed-in': {
			waiting.value = true;
			freezeConcrnt();
			emit('login', res.signinResponse);
			onLoginSucceeded(res.signinResponse).catch(err => {
				backToInput();
				onSigninApiError(err);
			});
			break;
		}
		case 'second-factor': {
			resetConcrnt();
			concrntSecondFactor.value = res.proofToken;
			if (res.authRequest != null && webAuthnSupported()) {
				credentialRequest.value = parsePasskeyRequest(res.authRequest);
				page.value = 'passkey';
			} else {
				page.value = 'totp';
			}
			waiting.value = false;
			break;
		}
		case 'unlinked': {
			const { proofToken, proofExpiresAt, ccid, name, domain } = res;
			showConcrnt({
				kind: 'unlinked',
				proof: { proofToken, proofExpiresAt, ccid, name, domain, receivedAt: Date.now() },
				registration: instance.registrationClosed ? 'closed' : instance.disableRegistration ? 'application' : 'open',
			});
			break;
		}
		case 'application-pending': {
			showConcrnt({ kind: 'application-pending', name: res.name, domain: res.domain });
			break;
		}
		case 'denied': {
			showConcrnt({ kind: 'denied' });
			break;
		}
		// ほかの結果は、ログインの承認待ちには来ない
		default: showConcrnt({ kind: 'start-failed' });
	}
}

/** 始めるとき・待っている間の、API のエラー */
function onConcrntError(err: unknown): void {
	switch ((err as { id?: string } | null)?.id) {
		case 'e03a5f46-d309-4865-9b69-56282d94e1eb': { // 凍結
			backToInput();
			showSuspendedDialog(popup);
			break;
		}
		case '844e17d8-d336-4e51-b4c8-261573aec72c': { // CONCRNT_REQUEST_EXPIRED
			showConcrnt({ kind: 'expired' });
			break;
		}
		case 'b15a57c7-50dd-474d-a475-1e964d32878b': { // CONCRNT_SIGNIN_UNAVAILABLE
			showConcrnt({ kind: 'unavailable' });
			break;
		}
		// 回数の制限など。「時間をおいて、もう一度お試しください。」で終える
		default: showConcrnt({ kind: 'start-failed' });
	}
}

async function submitConcrntSecondFactor(proofToken: string, answer: Pick<Misskey.entities.SigninWithConcrntSecondFactorRequest, 'token' | 'credential'>): Promise<void> {
	try {
		const { signinResponse } = await misskeyApi('signin-with-concrnt/second-factor', { proofToken, ...answer });
		if (concrntCancelled) return;
		emit('login', signinResponse);
		await onLoginSucceeded(signinResponse);
	} catch (err) {
		if (!concrntCancelled) onConcrntSecondFactorError(err);
	}
}

function onConcrntSecondFactorError(err: unknown): void {
	switch ((err as { id?: string } | null)?.id) {
		case 'eb3ea5f0-0356-4771-824d-01361da2e05b': { // CONCRNT_PROOF_EXPIRED
			backToInput();
			os.alert({
				type: 'error',
				title: i18n.ts.loginFailed,
				text: i18n.ts._hata._concrnt._signin.applyTicketExpired,
			}, popup);
			break;
		}
		case 'e03a5f46-d309-4865-9b69-56282d94e1eb': // 凍結
		case 'b15a57c7-50dd-474d-a475-1e964d32878b': { // CONCRNT_SIGNIN_UNAVAILABLE
			onConcrntError(err);
			break;
		}
		// 確認コード・パスキーの誤りと回数の制限は、今のログインと同じ案内
		default: onSigninApiError(err);
	}
}

/** パスキーの再試行に使う新しい問い。もらえなければ、理由に合う画面を出して null */
async function renewConcrntPasskey(): Promise<CredentialRequestOptions | null> {
	const proofToken = concrntSecondFactor.value;
	if (proofToken == null) return null;
	try {
		const { authRequest } = await misskeyApi('signin-with-concrnt/second-factor-challenge', { proofToken });
		if (concrntCancelled || concrntSecondFactor.value !== proofToken) return null;
		if (authRequest != null) return parsePasskeyRequest(authRequest);
		// その間にパスキーを消していた
		page.value = 'totp';
	} catch (err) {
		if (!concrntCancelled) onConcrntSecondFactorError(err);
	}
	return null;
}

/**
 * 未連携の画面は「このアカウントと連携します」と案内するので、引換券が使えなくなったら残さず、ログイン画面に戻す。
 * 登録の窓を、申請せずに閉じたときに呼ぶ（「アカウントを追加」では、窓を開いた着地のページから）
 */
function leaveUnusableProof(): void {
	const view = concrntOutcome.value;
	if (concrntCancelled || view?.kind !== 'unlinked' || canUseHandedProof(view.proof)) return;
	backToInput();
}

/** 期限切れの案内を出している。もう一度押されても 2 つ目を出さない */
let expiryAlertOpen = false;

async function onConcrntHaveAccount(): Promise<void> {
	const view = concrntOutcome.value;
	if (view?.kind !== 'unlinked' || expiryAlertOpen) return;
	// 画面を開いたままの間に期限が過ぎた。進んでも連携できないので、知らせてから戻す
	if (!canUseHandedProof(view.proof)) {
		expiryAlertOpen = true;
		await os.alert({ type: 'warning', text: i18n.ts._hata._concrnt._signin.applyTicketExpired }, popup);
		expiryAlertOpen = false;
		leaveUnusableProof();
		return;
	}
	resetConcrnt();
	// 置けなくても進む。そのときは設定のタブで、もう一度「連携する」から行う
	savePendingLink(view.proof);
	linkProof.value = view.proof;
	page.value = 'input';
}

/** 連携するアカウントの設定を開く。「アカウントを追加」から来ても同じなので、login は知らせない */
async function continueToLink(res: Misskey.entities.SigninFlowResponse & { finished: true }): Promise<void> {
	// 応答を待つ間に窓を閉じていたら、ログインも移動もしない
	if (concrntCancelled) return;
	bindPendingLink(res.id);
	linkHandedOver = true;
	try {
		// 旗鯖fork(2026-12-20): 新しい設定画面の道筋にする
		await login(res.i, '/settings/account/security?open=concrntSignin');
	} catch (err) {
		linkHandedOver = false;
		throw err;
	}
}

/** 登録の窓を開いている。この窓が閉じる動きの間に、もう一度押されても 2 つ目を開かない */
let signupWindowOpen = false;

function onConcrntRegister(): void {
	const view = concrntOutcome.value;
	if (view?.kind !== 'unlinked' || view.registration === 'closed') return;
	const concrnt = view.registration === 'application' ? view.proof : undefined;
	// 「アカウントを追加」では今のアカウントから切り替えない（getAccountWithSigninDialog が加える）
	if (props.concrntMode === 'add') {
		emit('signupToAdd', concrnt);
		return;
	}
	if (signupWindowOpen) return;
	signupWindowOpen = true;
	let applied = false;
	const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkSignupBranchDialog.vue')), {
		autoSet: true,
		...(concrnt != null ? { concrnt } : {}),
	}, {
		applied: () => { applied = true; },
		closed: () => {
			dispose();
			// 申請に使った確認は使い終えているので、もう開かない
			signupWindowOpen = applied;
			if (!applied) leaveUnusableProof();
			emit('signupClosed', applied);
		},
	});
	emit('signupOpened');
}

/** 窓を閉じるとき。閉じる動きの間は、今の画面を残す */
function cancelConcrnt(): void {
	concrntCancelled = true;
	freezeConcrnt();
	dropPendingLink();
}

defineExpose({ cancelConcrnt, leaveUnusableProof });

if (props.concrntResume != null) onConcrntResult(props.concrntResume);

onBeforeUnmount(() => {
	concrntCancelled = true;
	resetConcrnt();
});
//#endregion

onBeforeUnmount(() => {
	password.value = '';
	needCaptcha.value = false;
	userInfo.value = null;
});
</script>

<style lang="scss" module>
.transition_enterActive,
.transition_leaveActive {
	transition: opacity 0.3s cubic-bezier(0,0,.35,1), transform 0.3s cubic-bezier(0,0,.35,1);
}
.transition_enterFrom {
	opacity: 0;
	transform: translateX(50px);
}
.transition_leaveTo {
	opacity: 0;
	transform: translateX(-50px);
}

.signinRoot {
	overflow-x: hidden;
	overflow-x: clip;

	position: relative;
}

.waitingRoot {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
	background-color: color-mix(in srgb, var(--MI_THEME-panel), transparent 50%);
	display: flex;
	justify-content: center;
	align-items: center;
	z-index: 1;
}
</style>
