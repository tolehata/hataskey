<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithAnimBg>
	<div v-if="screen != null" :class="$style.container">
		<!-- ログインの窓（MkSigninDialog）と同じ形 -->
		<div :class="$style.card">
			<div :class="$style.header">
				<span :class="$style.headerText"><i class="ti ti-login-2" aria-hidden="true"></i> {{ i18n.ts.login }}</span>
				<button type="button" class="_button" :class="$style.closeButton" :aria-label="i18n.ts.close" :title="i18n.ts.close" :disabled="loggingIn" @click="leave('/')"><i class="ti ti-x" aria-hidden="true"></i></button>
			</div>
			<div :class="$style.content">
				<div v-if="screen.kind === 'loading'" :class="$style.loading"><MkLoading/></div>
				<MkSignin v-else-if="screen.kind === 'signin'" ref="signin" :concrntMode="mode" :concrntResume="screen.resume" @login="finish" @signupToAdd="signupToAdd" @signupClosed="onSignupClosed"/>
				<!-- ここに出すのは、確かめられない・期限切れ・失敗・利用できない画面だけ。ほかの画面は MkSignin が出す -->
				<XConcrnt v-else :view="screen.view" @back="leave('/')" @decline="leave('/')" @confirm="confirm" @retry="onRetry"/>
			</div>
		</div>
	</div>
</PageWithAnimBg>
</template>

<script lang="ts" setup>
import { ref, shallowRef, useTemplateRef, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { ConcrntSigninView } from '@/components/MkSignin.concrnt.vue';
import type { ConcrntResume } from '@/components/MkSignin.vue';
import type { HandedProof } from '@/utility/concrnt-signin/handed-proof.js';
import MkSignin from '@/components/MkSignin.vue';
import XConcrnt from '@/components/MkSignin.concrnt.vue';
import { addSignedInAccount, getAccountWithSignupDialog, login } from '@/accounts.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { showSuspendedDialog } from '@/utility/show-suspended-dialog.js';
import { takeBrowserToken } from '@/utility/concrnt-signin/browser-token.js';
import { takeConcrntLanding } from '@/utility/concrnt-signin/landing-hash.js';
import { safeReturnTo } from '@/utility/concrnt-signin/return-to.js';

// 旗鯖fork: コンカレントのアプリから戻る着地のページ（/signin/concrnt）。
// ID Token・引換券・browserToken は、ログにも URL にも画面の文にも出さない。
type Result = Misskey.entities.SigninWithConcrntResult;
type LoginResponse = Misskey.entities.SigninFlowResponse & { finished: true };
type Screen =
	| { kind: 'loading' }
	/** ログインの窓の中身。resume があれば、その続き（二要素認証・未連携・審査中・拒否）から始める */
	| { kind: 'signin'; resume?: ConcrntResume }
	| { kind: 'view'; view: ConcrntSigninView };

const screen = shallowRef<Screen | null>(null);
const signin = useTemplateRef('signin');
// MkSignin は、開いたときにだけ続きを読む。引換券をここに残さない（ここからは MkSignin が持ち、使い終えたら捨てる）
watch(signin, opened => {
	if (opened != null && screen.value?.kind === 'signin' && screen.value.resume != null) screen.value = { kind: 'signin' };
}, { flush: 'post' });
/** 始めたときの選び方が分かるまでは、ログイン中のアカウントを切り替えない */
const mode = ref<'switch' | 'add'>($i != null ? 'add' : 'switch');
let returnTo = '/';
/** elsewhere の引換券。「ログイン」を押したときだけ使う */
let elsewhereProof: string | null = null;
/** 通信の失敗などで、もう一度送る内容 */
let resend: (() => void) | null = null;
/** ページを離れる。このあとに届いた結果では、ログインも移動もしない */
let leaving = false;
/** 今のアカウントを切り替えている。途中でやめられないので、その間は閉じるボタンを止める */
const loggingIn = ref(false);

function leave(path: string): void {
	// 先に決めた移動先を、あとから変えない
	if (leaving) return;
	leaving = true;
	signin.value?.cancelConcrnt();
	// 「戻る」でこのページに戻らないようにする
	window.location.replace(path);
}

async function request(send: () => Promise<Result>): Promise<void> {
	screen.value = { kind: 'loading' };
	resend = null;
	try {
		const result = await send();
		if (!leaving) onResult(result);
	} catch (err) {
		if (!leaving) onError(err, send);
	}
}

function onResult(result: Result): void {
	if ('returnTo' in result) {
		returnTo = safeReturnTo(result.returnTo);
		if ($i != null) mode.value = result.mode;
	}
	switch (result.status) {
		case 'signed-in': {
			finish(result.signinResponse);
			break;
		}
		case 'second-factor':
		case 'unlinked':
		case 'application-pending':
		case 'denied': {
			screen.value = { kind: 'signin', resume: result };
			break;
		}
		// 開始したブラウザと確かめられない。だまされて他人のアカウントに入らないよう、本人が押すまで何もしない
		case 'elsewhere': {
			const { proofToken, user } = result;
			elsewhereProof = proofToken ?? null;
			screen.value = { kind: 'view', view: proofToken != null && user != null ? { kind: 'elsewhere', user } : { kind: 'elsewhere-unlinked' } };
			break;
		}
		// ほかの結果は、このページには来ない
		default: screen.value = { kind: 'view', view: { kind: 'landing-expired' } };
	}
}

function onError(err: unknown, send: () => Promise<Result>): void {
	const id = (err as { id?: unknown } | null | undefined)?.id;
	switch (id) {
		case 'e03a5f46-d309-4865-9b69-56282d94e1eb': { // 凍結
			screen.value = null;
			showSuspendedDialog().then(() => leave('/'));
			break;
		}
		case '22d05606-fbcf-421a-a2db-b32610dcfd1b': // 回数の制限（ログインの API）
		case 'd5826d14-3982-4d2e-8011-b9e9f02499ef': { // 回数の制限（ふつうの API）
			offerResend(send);
			break;
		}
		case 'b15a57c7-50dd-474d-a475-1e964d32878b': { // CONCRNT_SIGNIN_UNAVAILABLE
			screen.value = { kind: 'view', view: { kind: 'unavailable' } };
			break;
		}
		default: {
			// 通信の失敗は、サーバーが受け取っていなければ同じ内容で続けられる。
			// CONCRNT_REQUEST_EXPIRED・CONCRNT_PROOF_EXPIRED とほかの API のエラーは、送り直しても変わらないのでログイン画面へ案内する
			if (err instanceof Error && id == null) offerResend(send);
			else screen.value = { kind: 'view', view: { kind: 'landing-expired' } };
		}
	}
}

function offerResend(send: () => Promise<Result>): void {
	resend = () => { request(send); };
	screen.value = { kind: 'view', view: { kind: 'start-failed' } };
}

function onRetry(): void {
	if (resend != null) resend();
	else screen.value = { kind: 'signin' };
}

function confirm(): void {
	const proofToken = elsewhereProof;
	if (proofToken == null) return;
	elsewhereProof = null;
	request(() => misskeyApi('signin-with-concrnt/confirm', { proofToken }));
}

async function finish(res: LoginResponse): Promise<void> {
	if (leaving) return;
	screen.value = { kind: 'loading' };
	try {
		if (mode.value === 'add' && $i != null) {
			await addSignedInAccount(res);
			await leaveAfterAdded();
		} else {
			loggingIn.value = true;
			await login(res.i, returnTo);
		}
	} catch {
		loggingIn.value = false;
		if (leaving) return;
		screen.value = { kind: 'signin' };
		os.alert({ type: 'error', title: i18n.ts.loginFailed, text: i18n.ts.tryAgain });
	}
}

async function leaveAfterAdded(): Promise<void> {
	if (leaving) return;
	await os.alert({ type: 'success', text: i18n.ts._hata._concrnt._signin.accountAdded });
	leave(returnTo);
}

/** 「アカウントを追加」の登録の窓を開いている。もう一度押されても 2 つ目を開かない */
let signupWindowOpen = false;

async function signupToAdd(concrnt: HandedProof | undefined): Promise<void> {
	if (signupWindowOpen) return;
	signupWindowOpen = true;
	let applied = false;
	const account = await getAccountWithSignupDialog(concrnt, {
		applied: () => { applied = true; },
		closed: () => {
			// 申請に使った確認は使い終えているので、もう開かない
			signupWindowOpen = applied;
			if (!applied) signin.value?.leaveUnusableProof();
			onSignupClosed(applied);
		},
	});
	if (account != null) await leaveAfterAdded();
}

/**
 * 申請を受け付けたら、完了の画面を閉じたところで、始めたページへ戻す（ログインの窓から申請したときと同じ所に戻る）。
 * 未連携の画面を残すと、使い終えた確認でまた進めてしまう。申請せずに閉じたときは、確認がまだ使えれば、ほかの選び方ができるように残す
 */
function onSignupClosed(applied: boolean): void {
	if (applied) leave(returnTo);
}

const landing = takeConcrntLanding();
if (landing == null) {
	leave('/');
} else {
	const browserToken = landing.requestNonce != null ? takeBrowserToken(landing.requestNonce) : null;
	const body = { ...landing.params, ...(browserToken != null ? { browserToken } : {}) };
	request(() => misskeyApi('signin-with-concrnt/exchange', body));
}

definePage(() => ({
	title: i18n.ts.login,
	icon: 'ti ti-login-2',
}));
</script>

<style lang="scss" module>
.container {
	display: grid;
	place-content: center;
	grid-template-columns: minmax(0, 400px);
	min-height: 100svh;
	padding: 16px 16px calc(env(safe-area-inset-bottom, 0px) + 16px);
	box-sizing: border-box;
}

.card {
	position: relative;
	z-index: 10;
	min-height: 450px;
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
	box-shadow: 0 8px 16px rgba(0, 0, 0, 0.1);
	overflow: clip;
}

.header {
	display: flex;
	align-items: center;
	height: 50px;
	font-weight: bold;
	background: color(from var(--MI_THEME-bg) srgb r g b / 0.5);
}

.headerText {
	padding: 0 20px;
}

.closeButton {
	margin-left: auto;
	padding: 16px;
	font-size: 16px;
	line-height: 16px;
}

.content {
	padding: 32px;
}

.loading {
	display: grid;
	place-items: center;
	min-height: 336px;
}
</style>
